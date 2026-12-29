# Fase 3a — Checkout de visitante: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um visitante, no celular, conclui um pedido em `/checkout` com CPF ou CNPJ, endereço brasileiro preenchido pelo CEP, frete e pagamento de teste, e vê `/pedido/[id]/confirmado`; as telas do starter saem.

**Architecture:** O backend ganha a validação do comprador na conclusão do carrinho (hook já existente), a rota de plataforma `GET /store/cep/:cep` e, no seed, a entrega de teste. A loja ganha `modules/yespack/checkout` (ações de servidor sobre o fluxo padrão do carrinho do Medusa, mapeamento de endereço BR, validadores) e as rotas `(loja)/checkout` e `(loja)/pedido/[id]/confirmado`. Os dados do comprador vão em `cart.metadata.buyer` → `order.metadata.buyer`.

**Tech Stack:** Medusa 2.25.5 (workflows hooks, API routes, `@medusajs/test-utils`), Next.js 16 App Router (server actions), `packages/ui` (shadcn), Vitest, Jest.

**Spec:** `docs/superpowers/specs/2026-12-29-fase-3a-checkout-design.md`

## Global Constraints

- Herdadas da 2b/2c: pt-BR, região fixa no Brasil, **sem país na URL**, sem WhatsApp, páginas de conta escondidas; erros esperados com `console.warn(msg, error)`, os outros com `console.error`.
- Fluxo padrão do carrinho do Medusa (e-mail → endereços → método de entrega → sessão de pagamento → concluir). Nada de rota própria que conclui o pedido.
- Cada hook de workflow aceita um único handler: a validação do comprador entra em `apps/backend/src/workflows/hooks/validate-cart-quantity.ts`, no handler existente de `completeCartWorkflow.hooks.validate`.
- Multi-loja: nada da Yespack em código de plataforma. Textos e valores da entrega de teste vêm de `stores/yespack/profile.json`. A rota de CEP é de plataforma.
- Formato de `buyer` (exato): `{ "type": "pf" | "pj", "document": "<só dígitos>", "name": "...", "company_name"?: "...", "icms"?: "contribuinte" | "isento" | "nao_contribuinte", "state_registration"?: "..." }`. `company_name` e `icms` só em PJ; `state_registration` só em PJ contribuinte.
- Endereço no Medusa: `postal_code` (8 dígitos), `address_1` = rua, `address_2` = complemento, `city`, `province` = UF, `country_code` = `br`, `phone`, `first_name`/`last_name`, `company` = razão social (PJ), `metadata.number`, `metadata.neighborhood`, `metadata.ibge_code` (quando veio da consulta).
- Entrega de teste (exata): nome `Entrega de teste [FICTÍCIO]`, R$ 25,00, provider `manual_manual`, prazo de entrega 5 dias úteis. Pagamento `pp_system_default`, rótulo `Pagamento de teste`.
- CEP: ViaCEP, depois BrasilAPI; tempo-limite 3 s por serviço; cache 24 h. Testes **nunca** chamam os serviços reais (fetch simulado).
- Mensagens fixas:
  - `CEP não encontrado. Confira o número ou preencha o endereço.`
  - `Não foi possível concluir o pagamento. Tente de novo.` (`?error=payment_failed`)
  - `Não foi possível criar o pedido. Tente de novo.` (`?error=order_failed`)
  - `Você vai receber a confirmação por e-mail`
  - `Voltar ao carrinho`, `Finalizar pedido`
- `/checkout` e `/pedido/*`: `noindex` e bloqueados no `robots.txt`.
- Pedido confirmado mostra só os 3 últimos dígitos do documento.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Sem push. Stage só por caminho.
- Segurança e ambiente: não ler, `cat` nem imprimir `.env*`; não usar credenciais AWS do FacilWork; não mexer em containers `facilwork-*`; porta 8000 é de outro projeto; Redis 6380, loja 8100.
- Typecheck do backend também com `apps/backend/.medusa/types` movido para fora (e restaurado).

## Review Focus

1. **Duplo clique ou reenvio em "Finalizar pedido"** → um único pedido; o segundo envio leva à página do mesmo pedido, nunca a um erro genérico. (Task 5)
2. **Recarregar `/checkout` no meio** → as seções reabrem com o que já está no carrinho (e-mail, `buyer`, endereços, frete escolhido). (Task 5)
3. **Trocar de PF para PJ (ou o contrário)** → os campos do outro tipo saem do `buyer` salvo; nunca fica `company_name` num PF ou `icms` sem PJ. (Task 4)
4. **CEP digitado de novo depois de o cliente editar a rua** → a consulta só sobrescreve campos vazios ou que vieram da consulta anterior. (Task 5)
5. **Carrinho alterado em outra aba entre abrir o checkout e finalizar** → o total mostrado e cobrado é o do servidor; linha que ficou fora da regra é recusada com a mensagem do servidor, sem perder o formulário. (Task 5)

---

### Task 1: Validação do comprador no backend

**Files:**
- Create: `apps/backend/src/lib/checkout/br-documents.ts`, `apps/backend/src/lib/checkout/buyer.ts`
- Create: `apps/backend/src/lib/checkout/__tests__/br-documents.unit.spec.ts`, `apps/backend/src/lib/checkout/__tests__/buyer.unit.spec.ts`
- Modify: `apps/backend/src/workflows/hooks/validate-cart-quantity.ts` (handler de `completeCartWorkflow.hooks.validate`)
- Test: `apps/backend/integration-tests/http/checkout-buyer.spec.ts`

**Interfaces:**
- Produces: `isValidCpf(digits: string): boolean`, `isValidCnpj(digits: string): boolean`, `onlyDigits(value: string): string`; `type Buyer` (formato das Global Constraints); `buyerError(value: unknown): string | null` (null = válido; mensagem em português).

- [ ] **Step 1: Testes unitários.** `br-documents`: CPF `529.982.247-25` e `52998224725` válidos; `52998224724`, `11111111111`, `123` inválidos. CNPJ `11.222.333/0001-81` válido; `11222333000180`, `00000000000000` inválidos. `buyer`: PF válido → `null`; PF com 14 dígitos → erro; PJ sem `company_name` → erro; PJ sem `icms` → erro; PJ `contribuinte` sem `state_registration` → erro; `state_registration` com letra ou > 20 caracteres → erro; PJ `isento` e `nao_contribuinte` sem IE → `null`; PF com `company_name` → erro; `buyer` ausente → erro.
- [ ] **Step 2: Rodar e ver falhar.** `cd apps/backend && pnpm run test:unit -- src/lib/checkout` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar** os dois arquivos. `state_registration`: só dígitos e `.-/`, 1–20 caracteres.
- [ ] **Step 4: Hook.** No handler existente de `completeCartWorkflow.hooks.validate`, depois da validação de quantidade: `buyerError(cart.metadata?.buyer)` não nulo → `MedusaError` `INVALID_DATA` com a mensagem. Confirme se o 2.25 copia `cart.metadata` para `order.metadata`; se não copiar, copie `buyer` num subscriber de `order.placed` e registre a escolha no relatório.
- [ ] **Step 5: Integração** `checkout-buyer.spec.ts`: carrinho com item válido, endereço, frete de teste e pagamento de sistema; `POST /store/carts/:id/complete` recusado (400, mensagem) para sem `buyer`, CPF inválido e PJ contribuinte sem IE; aceito para PF válido e para PJ isento; o pedido criado tem `metadata.buyer` igual ao enviado. (Este teste cria a própria opção de entrega; a do seed vem na Task 2.)
- [ ] **Step 6: Rodar** unit + `pnpm run test:integration:http -- checkout-buyer cart-quantity` → PASS.
- [ ] **Step 7: Commit** `feat(checkout): comprador com CPF/CNPJ conferido na conclusão`.

### Task 2: Entrega de teste no seed

**Files:**
- Modify: `stores/yespack/profile.json` (chave nova `testShipping`), `apps/backend/src/lib/store-profile.ts` (schema), `apps/backend/src/lib/seed/seed-store.ts`
- Test: `apps/backend/integration-tests/http/seed-store.spec.ts`, testes do schema do perfil em `apps/backend/src/lib/__tests__/`

**Interfaces:**
- Produces: perfil `testShipping?: { name: string; amount: number; deliveryDays: number }` (Yespack: `{ "name": "Entrega de teste [FICTÍCIO]", "amount": 25, "deliveryDays": 5 }`); `GET /store/shipping-options?cart_id=` devolve a opção com `data.delivery_days = 5` (ou `metadata.delivery_days`, o que o 2.25 expuser na Store API — registrar qual).

- [ ] **Step 1: Teste do schema:** `testShipping` opcional; `amount` > 0; `deliveryDays` inteiro ≥ 1.
- [ ] **Step 2: Teste do seed:** depois do seed, existe fulfillment set ligado ao local de estoque, área de atendimento `br`, perfil de envio padrão e uma opção `Entrega de teste [FICTÍCIO]` de preço fixo `25` em `brl` (o Medusa 2.x guarda em unidade da moeda, como os preços do seed demo). Rodar o seed duas vezes não duplica nada. Um carrinho da região Brasil lista a opção.
- [ ] **Step 3: Rodar e ver falhar**, implementar no `seed-store.ts` com os workflows de core (`createShippingOptionsWorkflow`, fulfillment set pelo módulo), idempotente pelo nome. Perfil sem `testShipping` → nada criado.
- [ ] **Step 4: Rodar** `pnpm run test:integration:http -- seed-store` + unit → PASS. Rodar o seed no banco de dev.
- [ ] **Step 5: Commit** `feat(seed): entrega de teste fictícia para fechar pedido`.

### Task 3: Consulta de CEP

**Files:**
- Create: `apps/backend/src/lib/cep/lookup.ts`, `apps/backend/src/lib/cep/__tests__/lookup.unit.spec.ts`
- Create: `apps/backend/src/api/store/cep/[cep]/route.ts`
- Modify: `apps/backend/src/api/middlewares.ts` (limite de taxa com `src/lib/rate-limit.ts`, como `/store/custom-quotes`)
- Test: `apps/backend/integration-tests/http/store-cep.spec.ts`

**Interfaces:**
- Produces: `GET /store/cep/:cep` (exige chave publicável) → 200 `{ cep: { postal_code, street, neighborhood, city, state, ibge_code } }` (`street`/`neighborhood` podem ser `""`); 404 `{ message: "CEP não encontrado. Confira o número ou preencha o endereço." }`; 400 para CEP que não tem 8 dígitos depois de tirar `-`/`.`; 503 quando os dois serviços falham.
- `lookupCep(cep: string, deps?: { fetch?: typeof fetch; now?: () => number }): Promise<CepResult | "not_found" | "unavailable">`.

- [ ] **Step 1: Testes unitários** com fetch simulado: ViaCEP ok → mapeia (`logradouro`, `bairro`, `localidade`, `uf`, `ibge`); ViaCEP `{ erro: true }` → `"not_found"` sem chamar a BrasilAPI; ViaCEP com timeout de 3 s ou 5xx → BrasilAPI (`street`, `neighborhood`, `city`, `state`, `city_ibge` quando houver); os dois falham → `"unavailable"`; CEP de cidade inteira (`logradouro: ""`) → `street: ""`; a segunda consulta do mesmo CEP em menos de 24 h não chama fetch; depois de 24 h chama de novo; `"unavailable"` não entra no cache.
- [ ] **Step 2: Ver falhar, implementar.** Cache em memória do processo com no máximo 5 000 entradas (as mais antigas saem).
- [ ] **Step 3: Integração** `store-cep.spec.ts` com o fetch global simulado: sem chave publicável → 400/401 do Medusa; formatos `01310-100` e `01310100` aceitos; 404 e 503 com os corpos acima.
- [ ] **Step 4: Rodar** → PASS. **Commit** `feat(backend): consulta de CEP para preencher o endereço`.

### Task 4: Camada de checkout da loja

**Files:**
- Create: `apps/store-yespack/src/modules/yespack/checkout/br-documents.ts` (mesmas regras e mesmos vetores de teste da Task 1; a loja não importa do backend)
- Create: `apps/store-yespack/src/modules/yespack/checkout/buyer-form.ts`, `address-form.ts`, `actions.ts`, `readiness.ts`
- Create: testes em `apps/store-yespack/src/modules/yespack/checkout/__tests__/`
- Modify: `apps/store-yespack/src/lib/data/cart.ts` (`placeOrder` redireciona para `/pedido/${id}/confirmado`, sem país)

**Interfaces:**
- Consumes: `Buyer` (formato das Global Constraints); `GET /store/cep/:cep` (Task 3); opção de entrega (Task 2).
- Produces:
  - `toBuyer(form: BuyerFormValues): { ok: true; buyer: Buyer } | { ok: false; errors: Record<string, string> }` — limpa os campos do outro tipo (Review Focus 3).
  - `toMedusaAddress(form: AddressFormValues, receiver: { name: string; company?: string }, phone: string): HttpTypes.StoreAddAddress` e `fromMedusaAddress(address): AddressFormValues` (ida e volta; `name` dividido em `first_name`/`last_name` no primeiro espaço).
  - `UFS: readonly string[]` (as 27 siglas).
  - Ações de servidor (cada uma devolve `{ ok: true } | { ok: false; message: string; fields?: Record<string,string> }`): `saveContactAction({ email, phone })`, `saveBuyerAction(form)` (grava `cart.metadata.buyer`, preservando outras chaves do metadata), `saveAddressAction({ shipping, sameForBilling, billing? })`, `lookupCepAction(cep): Promise<CepLookupResult>`, `saveShippingAction(optionId)`, `placeOrderAction()` (inicia a sessão `pp_system_default` se faltar e conclui; erro do servidor → `{ ok: false, message }` com o texto do servidor).
  - `checkoutReadiness(cart): { ready: true } | { ready: false; reason: string }` — reaproveita `lineMax`/`variantAvailable` do carrinho (mesma regra de `/carrinho`).

- [ ] **Step 1: Testes:** vetores de CPF/CNPJ da Task 1; `toBuyer` PF→PJ e PJ→PF não vaza campos; PJ contribuinte sem IE → erro no campo `state_registration`; telefone com 9 ou 12 dígitos → erro, `(11) 98765-4321` e `1132654321` aceitos; `toMedusaAddress` põe número e bairro em `metadata`, CEP só com dígitos, `company` só em PJ, e `fromMedusaAddress(toMedusaAddress(x))` devolve `x`; `saveBuyerAction` mantém chaves de metadata alheias; `placeOrderAction` devolve a mensagem do servidor quando a conclusão é recusada; `checkoutReadiness` recusa linha acima do estoque com o texto `Ajuste as quantidades em vermelho antes de finalizar.`.
- [ ] **Step 2: Ver falhar, implementar, ver passar.** `pnpm --filter @facilecommerce/store-yespack test -- checkout`.
- [ ] **Step 3: Commit** `feat(loja): dados do comprador, endereço e ações do checkout`.

### Task 5: Página `/checkout`

**Files:**
- Create: `apps/store-yespack/src/app/(loja)/checkout/page.tsx`
- Create: `apps/store-yespack/src/modules/yespack/checkout/checkout-form.tsx` (cliente), `section.tsx`, `contact-section.tsx`, `buyer-section.tsx`, `address-section.tsx`, `shipping-section.tsx`, `payment-section.tsx`, `checkout-summary.tsx`
- Modify: `apps/store-yespack/src/modules/yespack/cart/cart-totals.tsx` (`CHECKOUT_HREF = "/checkout"`)
- Test: `apps/store-yespack/src/modules/yespack/checkout/__tests__/*.test.tsx`, `apps/store-yespack/src/app/(loja)/__tests__/checkout-page.test.tsx`

**Interfaces:**
- Consumes: tudo da Task 4.

- [ ] **Step 1: Testes da página:** sem carrinho ou vazio → `redirect("/carrinho")`; `checkoutReadiness` falso → mensagem + link `Voltar ao carrinho` (`/carrinho`) e nenhum botão `Finalizar pedido`; `metadata.robots.index === false`; seções reabrem preenchidas a partir do carrinho salvo (Review Focus 2).
- [ ] **Step 2: Testes do formulário:**
  - ordem Contato → Comprador → Entrega → Frete → Pagamento; a próxima abre só quando a anterior salvou; "Editar" reabre uma seção salva;
  - CEP com 8 dígitos chama `lookupCepAction` e preenche rua, bairro, cidade, UF; campo que o cliente editou não é sobrescrito por uma nova consulta (Review Focus 4); `not_found` mostra a mensagem fixa; `unavailable` não mostra erro e deixa digitar;
  - PJ mostra as três situações do ICMS; IE só com `Contribuinte`;
  - frete mostra `Entrega de teste [FICTÍCIO]`, o preço e o prazo `produção + entrega` = maior `productionDays` entre as linhas (0 se nenhuma) + `deliveryDays` da opção, em dias úteis;
  - `Finalizar pedido` desabilita ao enviar; dois cliques chamam `placeOrderAction` uma vez (Review Focus 1); recusa do servidor aparece no topo com o texto dele e o formulário continua preenchido (Review Focus 5).
- [ ] **Step 3: Implementar.** Resumo com as linhas, faixa de atacado aplicada, cupom, subtotal, frete e total do carrinho do servidor; no desktop numa coluna à direita (`lg:`), no celular abaixo das seções. Componentes do `packages/ui` existentes; arquivo novo lá só se faltar (radio group, por exemplo), nunca editando os existentes.
- [ ] **Step 4: Ver passar.** Conferir no navegador a 390 px e a 360 px, sem rolagem horizontal, um pedido PF até o fim (com o backend de dev).
- [ ] **Step 5: Commit** `feat(loja): página de checkout de visitante`.

### Task 6: Pedido confirmado

**Files:**
- Create: `apps/store-yespack/src/app/(loja)/pedido/[id]/confirmado/page.tsx`, `apps/store-yespack/src/modules/yespack/order/order-confirmed.tsx`, `mask-document.ts`
- Test: `apps/store-yespack/src/modules/yespack/order/__tests__/*.test.tsx`

- [ ] **Step 1: Testes:** `maskDocument("52998224725") === "•••.•••.••7-25"` e `maskDocument("11222333000181") === "••.•••.•••/•••1-81"` (só os 3 últimos dígitos, pontuação do tipo); a página mostra número do pedido (`display_id`), e-mail, itens com quantidade e preço, endereço com número e bairro, frete, total e `Você vai receber a confirmação por e-mail`; pedido inexistente → `notFound()`; `robots.index === false`.
- [ ] **Step 2: Ver falhar, implementar, ver passar. Commit** `feat(loja): página de pedido confirmado`.

### Task 7: Saída do starter, redirects e carrinho

**Files:**
- Delete: `apps/store-yespack/src/app/[countryCode]/`, `apps/store-yespack/src/app/api/payment-return/`, `apps/store-yespack/src/modules/checkout/`, `modules/order/`, `modules/account/` e o que só eles usam (conferir com `grep` antes de apagar cada pasta de `modules/`, `lib/data/` e `lib/util/`)
- Modify: `apps/store-yespack/src/middleware.ts` (sai `COUNTRY_SECTIONS`/`withStoreCountry`), `apps/store-yespack/src/lib/yespack/redirects.ts`, `apps/store-yespack/src/app/robots.ts`, `apps/store-yespack/src/app/(loja)/carrinho/page.tsx`, `apps/store-yespack/package.json` (sai `@medusajs/ui-preset`), `tailwind.config.js` e o `@config` do `globals.css`
- Test: testes de `redirects`, `robots` e da página do carrinho

- [ ] **Step 1: Testes:** `legacyRedirect("/br/checkout?step=address") === "/checkout"`, `"/checkout"` sem país não redireciona; `"/br/order/order_1/confirmed" → "/pedido/order_1/confirmado"`; `"/br/account"` e `"/br/account/orders" → "/"`; robots bloqueia `/checkout` e `/pedido/` e não tem mais `/*/checkout`, `/*/account`, `/*/order/`; `/carrinho?error=payment_failed` e `?error=order_failed` mostram as mensagens fixas; valor desconhecido de `error` não mostra nada.
- [ ] **Step 2: Ver falhar, implementar, apagar.** Depois: `pnpm --filter @facilecommerce/store-yespack lint` sem nenhum aviso vindo dos arquivos apagados (registrar o total antes e depois), `typecheck` e `build` ok, suíte da loja verde, telas restantes sem mudança visual (conferir home, produto e carrinho a 390 px).
- [ ] **Step 3: Commit** `refactor(loja): tira checkout, pedido e conta do starter`.

### Task 8: Contrato, docs e aceite

**Files:**
- Create: `docs/contratos/pedido-comprador.md` (formato de `order.metadata.buyer` e dos campos de endereço, para o FacilWork)
- Modify: `README.md`, `docs/architecture.md`, `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (Fase 3: "Feito: parte 3a"; "Para a 3c: frete grátis sazonal" com as regras do spec; herdados), `apps/backend/.env.example` só se a Task 3 criou variável (sem valores)

- [ ] **Step 1: Escrever** o contrato com exemplos PF, PJ contribuinte, isento e não contribuinte, e o significado de `ibge_code` ausente (endereço digitado à mão).
- [ ] **Step 2: Verificação completa:** suítes da loja, ui, backend unit, integration modules e http; lint; typecheck do backend com e sem `.medusa/types`; build da loja.
- [ ] **Step 3: Aceite no navegador a 390 px** com o backend de dev: pedido PF; PJ contribuinte com IE; PJ isento; PJ não contribuinte; cada um chega a `/pedido/[id]/confirmado` e o admin mostra `metadata.buyer`, número, bairro e total igual ao carrinho. `curl` direto em `/store/carts/:id/complete` com CPF inválido é recusado. Capturas em `.superpowers/sdd/<workspace>/shots/`.
- [ ] **Step 4: Commit** `docs: checkout de visitante e contrato do comprador (Fase 3a)`.
