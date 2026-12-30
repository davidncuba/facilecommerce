# Fase 3c: Frete pelo Melhor Envio (plano de implementação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a "Entrega de teste [FICTÍCIO]" pela cotação real do Melhor Envio no carrinho e no checkout, com volumes pelas regras da Yespack, frete grátis configurável no admin e o frete completo gravado no pedido para o FacilWork comprar a etiqueta.

**Architecture:**
- Um provider de fulfillment `melhorenvio` no Medusa, com uma opção de entrega `price_type: "calculated"` por serviço do Melhor Envio. O preço vem do provider; o Medusa o aplica no carrinho, no recálculo e no pedido.
- Um handler do hook `setCalculatedShippingPricingContext` (nos dois workflows que o têm) monta o contexto da cotação (volumes, destino, subtotal, regra de frete grátis) lendo o carrinho, as especificações e o módulo de frete grátis. O provider não lê outros módulos.
- Uma cotação por carrinho (todos os serviços numa chamada), em cache de processo de 10 minutos, que serve o provider, o registro gravado no método de entrega e a rota da loja que devolve preço e prazo por opção.
- Na loja: campo de CEP no `/carrinho` e a etapa de entrega do checkout lendo a rota de frete.

**Tech Stack:** Medusa 2.25.5 (Jest), Next.js 16 (Vitest), pnpm, API v2 do Melhor Envio (sandbox).

**Spec:** `docs/superpowers/specs/2026-12-30-fase-3c-melhor-envio-design.md` (aprovado em 2026-12-30).

## Global Constraints

- **A loja só cota e registra.** Nenhum código compra etiqueta, emite nota ou chama endpoint do Melhor Envio além do cálculo (`POST /api/v2/me/shipment/calculate`).
- **Nunca preço inventado:** sem cotação válida, nenhuma opção é escolhível; frete grátis só com a regra valendo e só na opção mais barata **cotada com sucesso**.
- Volumes: peso de cada volume arredondado **para cima ao quilo inteiro** (800 g → 1 kg; 28 900 g → 29 kg); **máximo 30 kg por volume já arredondado**; o menor número de volumes possível com pesos o mais parecidos possível; modelos diferentes juntos; comprimento e largura = os maiores das folhas do volume; altura = soma das espessuras das unidades, arredondada para cima ao centímetro inteiro (mínimo 1).
- Dados por unidade: `length`/`width` da variante = folha aberta (cm); `height` = espessura de uma folha (cm); `weight` = peso por unidade (g); se `weight` vazio ou 0, peso = `length × width / 10000 × grammage_gsm` (g). `production_days` vazio conta como 0; a validação passa a aceitar 0.
- Prazo do pedido = maior `production_days` entre os itens; prazo da opção = produção + prazo da transportadora (dias úteis).
- Frete grátis: **uma regra por loja** (ligado, `min_subtotal` opcional em reais comparado com o subtotal dos itens já com desconto e sem frete, `starts_on`/`ends_on` opcionais em `America/Sao_Paulo` e inclusivos, `states` opcional com UFs; vazio = Brasil todo).
- Textos exatos da loja:
  - fora do ar: `Não conseguimos calcular o frete agora. Tente de novo em alguns minutos.` + botão `Tentar de novo`;
  - nenhum serviço atende: `Não encontramos opção de entrega para este pedido. Fale conosco para combinar o frete.` (sem botão);
  - item sem dados de envio: `Não conseguimos calcular o frete de um dos produtos. Fale conosco para combinar o frete.`;
  - opção grátis: rótulo `Frete grátis` e valor `R$ 0,00`;
  - prazo: `Chega em até N dias úteis`.
- Serviços iniciais (perfil da loja): Correios PAC (`1`), Correios SEDEX (`2`), Jadlog .Package (`3`), Jadlog .Com (`4`). Conferir os ids na documentação oficial antes de fixar.
- Variáveis novas (backend; nomes em `apps/backend/.env.template`, valores nunca no Git): `MELHORENVIO_TOKEN`, `MELHORENVIO_ENVIRONMENT` (`sandbox` | `production`), `MELHORENVIO_USER_AGENT`. Em homologação: SSM SecureString `/facilecommerce/yespack/MELHORENVIO_*`, gravados pelo responsável (o `deploy.sh` já lê o caminho inteiro).
- Bases da API: sandbox `https://sandbox.melhorenvio.com.br/api/v2`, produção `https://melhorenvio.com.br/api/v2`. Tempo limite de 8 s por chamada.
- Regras do repositório (`AGENTS.md`): nunca ler `.env*` (só `.env.template`/`.env.example`); não editar arquivos existentes de `packages/ui`; testes sem rede; typecheck do backend também sem `apps/backend/.medusa/types`; commits por caminho; nenhuma chamada real ao Melhor Envio em testes ou por subagente.

## Review Focus

1. **Carrinho muda depois da cotação** (quantidade, item removido, outro CEP): o preço aplicado no pedido tem de ser o da cotação nova, nunca o do cache antigo. Teste na Task 5.
2. **Cache sobrevive a uma troca de regra de frete grátis**: desligar a regra no admin tem efeito no próximo cálculo, não daqui a 10 minutos. Teste na Task 3 (a chave inclui a regra).
3. **Opção escolhida que deixa de ser cotável** (serviço some da resposta no recálculo): o carrinho não pode seguir com preço antigo; o checkout mostra as opções de novo. Teste na Task 5.
4. **CEP inválido ou sem UF no carrinho**: nada de cotação nem de frete grátis; mensagem de CEP do fluxo atual. Teste na Task 6.
5. **Duas abas cotando o mesmo carrinho ao mesmo tempo**: uma chamada ao Melhor Envio por chave (requisições simultâneas compartilham a mesma promessa). Teste na Task 3.

---

### Task 1: Volumes e peso por unidade (biblioteca pura)

**Files:**
- Create: `apps/backend/src/lib/shipping/volumes.ts`
- Test: `apps/backend/src/lib/shipping/__tests__/volumes.unit.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ShippingUnit = { variant_id: string; quantity: number; length_cm: number | null; width_cm: number | null; thickness_cm: number | null; weight_g: number | null; grammage_gsm: number | null; unit_price: number; production_days: number | null }
  export type Volume = { weight_kg: number; length_cm: number; width_cm: number; height_cm: number; insurance_value: number }
  export type VolumesResult = { ok: true; volumes: Volume[]; production_days: number } | { ok: false; missing_variant_ids: string[] }
  export function unitWeightGrams(u: ShippingUnit): number | null
  export function buildVolumes(units: ShippingUnit[]): VolumesResult
  export const MAX_VOLUME_KG = 30
  ```

- [ ] **Step 1: Testes que falham** (`volumes.unit.spec.ts`):
  - `unitWeightGrams` usa `weight_g` quando > 0; senão `30 × 20 / 10000 × 300 = 18` g; sem peso e sem gramatura → `null`.
  - 1 000 un. de 30 × 20, 0,04 cm, 18 g → 1 volume `{ weight_kg: 18, length_cm: 30, width_cm: 20, height_cm: 40 }`.
  - 800 g no total → `weight_kg: 1`; 28 900 g → `29`.
  - ~35 kg → 2 volumes, cada `weight_kg ≤ 30` e diferença entre eles ≤ 1 kg; ~65 kg → 3; exatamente 30 000 g → 1; 30 001 g → 2.
  - Dois modelos (30 × 20 e 15 × 12) no mesmo volume → `length_cm: 30, width_cm: 20`.
  - Soma de `insurance_value` dos volumes = soma de `unit_price × quantity` (com tolerância de centavo).
  - `production_days` = maior entre os itens; `null` conta 0.
  - Item sem folha (`length_cm` ou `width_cm` nulos) ou sem peso calculável → `{ ok: false, missing_variant_ids: [...] }`.
  - Uma unidade sozinha acima de 30 kg → `ok: false` com a variante.
- [ ] **Step 2:** `pnpm --filter @facilecommerce/backend test:unit -- volumes` → FAIL.
- [ ] **Step 3:** Implementar. Repartição: começar em `ceil(totalKg / 30)` volumes; distribuir unidades da mais pesada para a mais leve sempre no volume mais leve; se algum volume arredondado passar de 30, somar um volume e redistribuir.
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat(backend): volumes de envio pelas regras da Yespack`.

### Task 2: Regra de frete grátis (módulo, API e página do admin)

**Files:**
- Create: `apps/backend/src/modules/free-shipping/{index.ts,service.ts,models/free-shipping-rule.ts,migrations/*}`
- Create: `apps/backend/src/lib/shipping/free-shipping.ts`, `apps/backend/src/lib/shipping/regions-br.ts`
- Create: `apps/backend/src/workflows/free-shipping/save-free-shipping-rule.ts`
- Create: `apps/backend/src/api/admin/free-shipping/route.ts`; validador registrado em `apps/backend/src/api/middlewares.ts` (padrão do `wholesale`)
- Create: `apps/backend/src/admin/routes/frete-gratis/page.tsx` (rótulo de menu `Frete grátis`)
- Modify: `apps/backend/src/lib/config/modules.ts` (registrar o módulo em `customModules`)
- Test: `apps/backend/src/lib/shipping/__tests__/free-shipping.unit.spec.ts`, `apps/backend/integration-tests/http/free-shipping.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FreeShippingRule = { enabled: boolean; min_subtotal: number | null; starts_on: string | null; ends_on: string | null; states: string[] }  // datas "AAAA-MM-DD"
  export const FREE_SHIPPING_MODULE = "free_shipping"
  export function isFreeShippingActive(rule: FreeShippingRule | null, input: { subtotal: number; state: string | null; now: Date }): boolean
  export const BR_REGIONS: Record<"Norte" | "Nordeste" | "Centro-Oeste" | "Sudeste" | "Sul", string[]>
  // GET /admin/free-shipping -> { rule: FreeShippingRule }  (sem registro: enabled false e o resto vazio)
  // POST /admin/free-shipping body FreeShippingRule -> { rule }
  ```
  O serviço do módulo expõe `retrieveRule(): Promise<FreeShippingRule | null>` (um registro só por instalação).

- [ ] **Step 1: Testes que falham:**
  - unidade: desligada → false; ligada sem filtros → true; `min_subtotal: 300` com 299,99 → false e 300 → true; `starts_on`/`ends_on` inclusivos no fuso de São Paulo (23:30 de `ends_on` em São Paulo = 02:30 UTC do dia seguinte → true); `states: ["SP","RJ","MG","ES"]` com `PE` → false; `state: null` com estados preenchidos → false; `BR_REGIONS.Sudeste` = `["SP","RJ","MG","ES"]`.
  - http: GET sem registro devolve regra desligada; POST salva e GET devolve; POST com UF inválida (`"XX"`), `min_subtotal` negativo ou `ends_on` antes de `starts_on` → 400; sem autenticação → 401.
- [ ] **Step 2:** Rodar unit e http → FAIL.
- [ ] **Step 3:** Implementar o módulo (modelo com `enabled`, `min_subtotal` numérico nulo, `starts_on`/`ends_on` texto nulo, `states` JSON), o workflow que cria ou atualiza o único registro, a rota e a página (interruptor, valor mínimo, datas, atalhos por região que marcam as UFs, lista de UFs).
- [ ] **Step 4:** Rodar → PASS. Typecheck do backend (com e sem `.medusa/types`).
- [ ] **Step 5:** Commit `feat(backend): regra de frete grátis no admin`.

### Task 3: Cliente do Melhor Envio, variáveis e provider calculado

**Files:**
- Create: `apps/backend/src/lib/melhorenvio/{client.ts,types.ts,quote-cache.ts}`
- Create: `apps/backend/src/modules/melhorenvio-fulfillment/{index.ts,service.ts}`
- Modify: `apps/backend/src/lib/config/env.ts`, `apps/backend/src/lib/config/modules.ts`, `apps/backend/.env.template`, `apps/backend/integration-tests/test-env.js` (valores fictícios)
- Test: `apps/backend/src/lib/melhorenvio/__tests__/{client,quote-cache}.unit.spec.ts`, `apps/backend/src/modules/melhorenvio-fulfillment/__tests__/service.unit.spec.ts`, `apps/backend/src/lib/config/__tests__/{env,modules}.unit.spec.ts`

**Interfaces:**
- Consumes: `Volume` (Task 1).
- Produces:
  ```ts
  export type MelhorEnvioService = { id: number; name: string; carrier: string }
  export type QuoteRequest = { from_postal_code: string; to_postal_code: string; volumes: Volume[]; services: number[] }
  export type ServiceQuote = { service_id: number; name: string; carrier: string; price: number; delivery_days: number }
  export type QuoteResult = { ok: true; quotes: ServiceQuote[] } | { ok: false; reason: "unavailable" }
  export class MelhorEnvioClient { constructor(o: { token: string; environment: "sandbox" | "production"; userAgent: string; fetch?: typeof fetch; timeoutMs?: number }); calculate(r: QuoteRequest): Promise<QuoteResult> }
  // contexto que o hook (Task 5) põe em context.melhorenvio:
  export type FreightContext = { request: QuoteRequest | null; missing_variant_ids: string[]; production_days: number; free_shipping: boolean; cache_key: string }
  export type FreightQuote = { key: string; result: QuoteResult; production_days: number; free_shipping: boolean; cheapest_service_id: number | null }
  export function getOrQuote(key: string, run: () => Promise<FreightQuote>): Promise<FreightQuote>   // 10 min; chamadas simultâneas com a mesma chave compartilham a promessa
  export function latestQuoteForCart(cartId: string): FreightQuote | undefined
  export function chargedPrice(q: FreightQuote, serviceId: number): number | null   // 0 na mais barata com frete grátis; null se o serviço não foi cotado
  export const MELHORENVIO_PROVIDER_ID = "melhorenvio_melhorenvio"
  ```
  `AppEnv` ganha `melhorenvio: { token; environment; userAgent; services: MelhorEnvioService[] } | null`. `services` vem do perfil (Task 4).

- [ ] **Step 1: Testes que falham:**
  - cliente (fetch simulado): manda `Authorization: Bearer`, `Accept: application/json` e o `User-Agent`; usa a base do ambiente; um serviço com `error` na resposta fica fora de `quotes`; preço lido de `custom_price` (cai para `price`) e prazo de `custom_delivery_time` (cai para `delivery_time`); 5xx, tempo esgotado (8 s) ou JSON inválido → `{ ok: false, reason: "unavailable" }`; resposta só com erros → `{ ok: true, quotes: [] }`.
  - cache: mesma chave em 10 min não chama de novo; depois de 10 min chama; duas chamadas simultâneas → um `run`; `chargedPrice` dá 0 só para a mais barata quando `free_shipping` e o preço cheio nas outras.
  - provider: `canCalculate` true; `getFulfillmentOptions` lista os serviços; `calculatePrice` com `context.melhorenvio.missing_variant_ids` não vazio, `request: null`, cotação indisponível ou serviço não cotado lança `MedusaError` `NOT_ALLOWED` (o Medusa não mostra a opção); com cotação devolve `{ calculated_amount, is_calculated_price_tax_inclusive: true }`.
  - env: sem `MELHORENVIO_TOKEN` → `melhorenvio: null` fora de produção; com token e sem `MELHORENVIO_ENVIRONMENT` ou com valor fora de `sandbox|production` → erro; em produção sem token → erro (exceto `FACILE_BUILD=1`).
  - modules: com Melhor Envio configurado, registra `@medusajs/medusa/fulfillment` com os providers `manual` (`@medusajs/medusa/fulfillment-manual`) e `melhorenvio`; sem, não declara o módulo.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Corpo da cotação conforme a documentação oficial (`from.postal_code`, `to.postal_code`, `volumes[]` com `height/width/length/weight` e o valor declarado, `services` em lista separada por vírgula). O provider grava a cotação também por carrinho (`latestQuoteForCart`) a cada cálculo.
- [ ] **Step 4:** Rodar → PASS; typecheck nos dois modos.
- [ ] **Step 5:** Commit `feat(backend): provider de frete do Melhor Envio`.

### Task 4: Perfil, seed e saída da entrega de teste

**Files:**
- Modify: `apps/backend/src/lib/store-profile.ts` (schema), `stores/yespack/profile.json`
- Modify: `apps/backend/src/lib/seed/seed-store.ts`, `apps/backend/src/lib/seed/seed-demo-catalog.ts`
- Modify: testes que usam `testShipping`: `apps/backend/integration-tests/http/{seed-store,checkout-buyer,mercadopago-flags,mercadopago-reconcile}.spec.ts`, `apps/backend/src/lib/__tests__/store-profile.unit.spec.ts`
- Test: os mesmos, mais casos novos em `seed-store.spec.ts`

**Interfaces:**
- Consumes: `MELHORENVIO_PROVIDER_ID`, `MelhorEnvioService` (Task 3).
- Produces (perfil):
  ```json
  "stockLocation": { "name": "...", "address": { "address_1": "...", "city": "...", "province": "SP", "postal_code": "00000000", "country_code": "br" } },
  "shipping": { "melhorEnvio": { "services": [ { "id": 1, "name": "PAC", "carrier": "Correios" }, ... ] } }
  ```
  Sem `testShipping`. Opções criadas com `price_type: "calculated"`, `provider_id: MELHORENVIO_PROVIDER_ID`, `data: { service_id }`, nome `"<carrier> <name>"`, `type.code` = `me-<id>`.

- [ ] **Step 1: Testes que falham** (`seed-store.spec.ts`): o local tem o CEP do perfil; existe uma opção calculada por serviço do perfil; rodar o seed duas vezes não duplica e **atualiza** nome e dados de uma opção existente; um banco com a opção "Entrega de teste [FICTÍCIO]" fica sem ela; o fulfillment set é achado pelo vínculo com o local (não só pelo nome); local sem zona de atendimento dá erro com mensagem clara. O perfil com `testShipping` é recusado pelo schema.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Separar a criação de perfil de envio, fulfillment set e zona da antiga entrega de teste. Rótulos das opções vêm do perfil (resolve "Padrão"/"Entrega padrão" fixos). O seed de demonstração preenche nos produtos fictícios folha, espessura, gramatura e `production_days` coerentes (ex.: 8 × 8 × 3 cm montada → folha 20 × 20, 0,04 cm, 300 g/m²). CEP de origem do perfil: valor fictício até o responsável informar; marcado `[FICTÍCIO]` no comentário do perfil se for o caso.
- [ ] **Step 4:** Ajustar os testes que dependiam da entrega de teste para usar uma opção calculada com o provider simulado (o cliente do Melhor Envio injetável por opção do módulo em teste). Rodar unit, modules e http → PASS.
- [ ] **Step 5:** Commit `feat(backend): opções do Melhor Envio no seed, sem a entrega de teste`.

### Task 5: Contexto da cotação, registro no pedido e rota de frete da loja

**Files:**
- Create: `apps/backend/src/workflows/hooks/freight-context.ts` (handlers nos dois hooks `setCalculatedShippingPricingContext`: `calculateShippingOptionsPricesWorkflow` e `listShippingOptionsForCartWithPricingWorkflow`)
- Create: `apps/backend/src/lib/shipping/freight-context.ts` (montagem pura do `FreightContext` a partir do carrinho)
- Create: `apps/backend/src/api/store/carts/[id]/freight/route.ts`
- Modify: `apps/backend/src/modules/melhorenvio-fulfillment/service.ts` (`validateFulfillmentData`)
- Modify: `apps/backend/src/api/middlewares.ts` (limite por IP na rota nova e em `POST /store/shipping-options/:id/calculate`, no padrão da rota de CEP: 30 por 10 min)
- Modify: `apps/backend/src/modules/product-specs/validation.ts:62` (`production_days` aceita 0) e `docs/contratos/produto-especificacoes.md`
- Test: `apps/backend/src/lib/shipping/__tests__/freight-context.unit.spec.ts`, `apps/backend/integration-tests/http/freight.spec.ts`

**Interfaces:**
- Consumes: Tasks 1-4.
- Produces:
  ```ts
  export function buildFreightContext(input: { cart_id: string; to_postal_code: string | null; state: string | null; units: ShippingUnit[]; item_total: number; rule: FreightRule | null; from_postal_code: string; services: number[]; now: Date }): FreightContext
  // chave = hash de origem, destino, volumes, serviços e (frete grátis ativo ou não)
  // GET /store/carts/:id/freight -> {
  //   status: "ok" | "unavailable" | "no_service" | "missing_data" | "no_address",
  //   production_days: number,
  //   options: { shipping_option_id: string; name: string; carrier: string; amount: number; real_amount: number; free: boolean; carrier_days: number; total_days: number }[]
  // }
  // shipping_method.data.freight (gravado por validateFulfillmentData):
  export type FreightRecord = { service_id: number; name: string; carrier: string; real_price: number; charged_price: number; free_shipping: boolean; carrier_days: number; production_days: number; total_days: number; volumes: Volume[]; quoted_at: string }
  ```
  `FreightRule` = `FreeShippingRule` (Task 2). A rota roda `listShippingOptionsForCartWithPricingWorkflow` e completa cada opção com o que está na cotação do carrinho.

- [ ] **Step 1: Testes que falham:**
  - unidade: CEP nulo → `request: null`; item sem dados → `missing_variant_ids`; frete grátis só quando `isFreeShippingActive`; a chave muda com quantidade, CEP e regra.
  - http (cliente simulado): carrinho com CEP de SP cota e a rota devolve as quatro opções com `total_days = production + carrier`; com regra ativa para o Sudeste a mais barata vem `amount: 0, free: true, real_amount > 0` e para um CEP de PE nenhuma é grátis; Melhor Envio fora → `status: "unavailable"` e `options: []`; só erros → `no_service`; item sem folha → `missing_data`; carrinho sem CEP → `no_address`.
  - http, foco 1 e 3: adicionar o método de entrega, mudar a quantidade e completar → o valor do frete no pedido é o da cotação nova; um serviço que some no recálculo impede concluir com o preço antigo.
  - http: o pedido concluído tem `shipping_methods[0].data.freight` com os campos de `FreightRecord`, `charged_price` igual ao valor do método e `volumes` iguais aos de `buildVolumes`.
  - http: `production_days: 0` é aceito pela rota de especificações do admin.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. O handler lê o carrinho (itens com variante e especificação resolvida, `item_total`, `shipping_address.postal_code` e `province`), a regra pelo serviço do módulo de frete grátis e o CEP de origem do local. `validateFulfillmentData` monta o `FreightRecord` a partir de `latestQuoteForCart(context.id)`; sem cotação para o serviço, lança `NOT_ALLOWED`.
- [ ] **Step 4:** Rodar unit, modules e http → PASS; typecheck nos dois modos.
- [ ] **Step 5:** Commit `feat(backend): contexto da cotação, frete no pedido e rota de frete`.

### Task 6: Loja: CEP no carrinho e entrega no checkout

**Files:**
- Create: `apps/store-yespack/src/lib/data/freight.ts`
- Create: `apps/store-yespack/src/modules/yespack/cart/cart-freight.tsx`
- Modify: `apps/store-yespack/src/app/(loja)/carrinho/page.tsx`, `apps/store-yespack/src/modules/yespack/cart/cart-totals.tsx`
- Modify: `apps/store-yespack/src/modules/yespack/checkout/{shipping-section.tsx,checkout-state.ts,actions.ts,checkout-summary.tsx}`, `apps/store-yespack/src/app/(loja)/checkout/page.tsx`, `apps/store-yespack/src/lib/data/fulfillment.ts` (se ficar sem uso, remover)
- Modify: `apps/backend/src/lib/cep/lookup.ts` (404 da BrasilAPI não fica em cache de 24 h)
- Test: `apps/store-yespack/src/lib/data/__tests__/freight.test.ts`, `apps/store-yespack/src/modules/yespack/cart/__tests__/cart-freight.test.tsx`, testes existentes do checkout, `apps/backend/src/lib/cep/__tests__/lookup.unit.spec.ts`

**Interfaces:**
- Consumes: `GET /store/carts/:id/freight` (Task 5).
- Produces:
  ```ts
  export type FreightOption = { shippingOptionId: string; name: string; carrier: string; amount: number; realAmount: number; free: boolean; totalDays: number }
  export type FreightView = { status: "ok" | "unavailable" | "no_service" | "missing_data" | "no_address"; options: FreightOption[] }
  export async function retrieveFreight(cartId: string): Promise<FreightView>   // sem cache (no-store)
  export async function setCartPostalCodeAction(cep: string): Promise<{ ok: true } | { ok: false; message: string }>  // CEP, UF e país "br" no endereço de entrega
  ```

- [ ] **Step 1: Testes que falham:**
  - `cart-freight`: digitar um CEP válido chama `setCartPostalCodeAction` e lista as opções com `Chega em até N dias úteis`; opção grátis mostra `Frete grátis` e `R$ 0,00`; `unavailable` mostra o texto exato e `Tentar de novo` (que recarrega); `no_service` e `missing_data` mostram os textos exatos sem botão; CEP inválido mostra a mensagem atual de CEP e não chama o frete (foco 4).
  - checkout: a etapa de entrega usa `retrieveFreight`; preço e prazo por opção; uma única opção vem pré-selecionada; sem opções o botão de continuar fica desabilitado; o CEP informado no carrinho chega preenchido no endereço; o resumo não pisca "Frete a escolher" ao carregar.
  - backend: um 404 da BrasilAPI depois de falha do ViaCEP não fica guardado como CEP inexistente.
- [ ] **Step 2:** `pnpm --filter @facilecommerce/store-yespack test` e o unit do backend → FAIL.
- [ ] **Step 3:** Implementar, no padrão visual das telas da 3a (componentes de `packages/ui` sem editá-los). O total do carrinho continua sem o frete até haver um escolhido.
- [ ] **Step 4:** Rodar → PASS; typecheck e lint da loja.
- [ ] **Step 5:** Commit `feat(store): frete do Melhor Envio no carrinho e no checkout`.

### Task 7: Admin: quadro "Frete" no pedido e dados de envio no produto

**Files:**
- Create: `apps/backend/src/admin/widgets/order-freight-widget.tsx` (zona `order.details.side.after`)
- Modify: `apps/backend/src/admin/widgets/product-specs-widget.tsx`, `apps/backend/src/admin/components/spec-form.tsx`
- Modify: `apps/backend/src/api/admin/products/[id]/specs/route.ts` (devolver o peso calculado por variante)
- Test: `apps/backend/integration-tests/http/product-specs*.spec.ts` (peso calculado), teste do widget se o projeto já testa widgets

**Interfaces:**
- Consumes: `shipping_method.data.freight` (`FreightRecord`, Task 5); `unitWeightGrams` (Task 1).

- [ ] **Step 1: Testes que falham:** a rota de especificações do admin devolve `computed_weight_g` por variante (`null` sem dados; igual a `weight` quando preenchido).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. O quadro "Frete" mostra serviço e transportadora, preço cobrado e preço real (com a marca "Frete grátis"), prazos (produção, transportadora, total) e a tabela de volumes (peso, medidas, valor declarado). O widget do produto rotula `length`/`width` como "Folha aberta (cm)", `height` como "Espessura por unidade (cm)", `weight` como "Peso por unidade (g)" e mostra o peso calculado quando vazio.
- [ ] **Step 4:** Rodar → PASS; typecheck nos dois modos.
- [ ] **Step 5:** Commit `feat(backend): frete no pedido e dados de envio no admin`.

### Task 8: Documentação e suítes completas

**Files:**
- Modify: `docs/operacao/homologacao.md` (gravar `MELHORENVIO_*` no SSM com os comandos em bash do passo 5, e deploy depois), `docs/contratos/pedido-comprador.md` ou contrato novo `docs/contratos/frete.md` (o `FreightRecord`, para a Fase 4), `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (3c feita; itens herdados resolvidos riscados; etiqueta e NF-e no FacilWork na Fase 4; antes do lançamento: `MELHORENVIO_ENVIRONMENT=production`, dados reais de envio, CEP de origem real)
- Modify: `README.md` (variáveis novas, se o README lista as do backend)

- [ ] **Step 1:** Escrever a documentação.
- [ ] **Step 2:** Rodar todas as suítes: backend unit, modules e http; loja; ui; typecheck (backend também sem `.medusa/types`); lint.
- [ ] **Step 3:** Commit `docs: operação e contrato do frete do Melhor Envio`.

### Task 9: Aceite no sandbox (controlador com o responsável, sem subagente)

Depois do merge no `main` e do deploy de homologação:
1. O responsável grava `MELHORENVIO_TOKEN`, `MELHORENVIO_ENVIRONMENT=sandbox` e `MELHORENVIO_USER_AGENT` no SSM; o CEP de origem real (ou fictício) entra no perfil e o seed roda no deploy.
2. Os oito itens de aceite da spec, na loja em 390 px, com o cartão `APRO` no item 7.
3. Conferir no banco de homologação que a "Entrega de teste [FICTÍCIO]" sumiu.
