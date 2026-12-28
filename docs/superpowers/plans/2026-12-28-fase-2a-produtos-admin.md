# Fase 2 · parte 1 — Dados de produto, admin e atacado: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar a cada variante dados técnicos e regras de venda tipados, editáveis no admin, com o preço de atacado calculado e gravado pelo servidor e a quantidade validada no carrinho.

**Architecture:**
- **Dois módulos próprios no backend Medusa:**
  - `productSpecs`: valores de atributo em lista fixa, especificação padrão do produto e especificação da variante;
  - `wholesale`: faixas padrão da loja e sobrescritas por variante.
- **Links de módulo** ligam esses dados a produto e variante.
- **Workflow de preços:** um workflow recalcula os preços nativos por quantidade (`min_quantity`/`max_quantity`) a partir do preço base.
- **Validação no carrinho:** hooks `validate` dos workflows de carrinho.
- **Admin:** um widget na página do produto e duas rotas próprias, "Atacado" e "Atributos".
- **Loja:** uma rota da API da loja entrega a especificação já resolvida, com a herança aplicada, e as faixas de cada variante.

**Tech Stack:** Medusa 2.25.5 (módulos, links, workflows, hooks, subscribers, rotas de API, admin SDK com `@medusajs/ui`), zod, Jest (unit e integration-tests do Medusa), Postgres 16.

**Spec:** `docs/superpowers/specs/2026-12-28-fase-2a-produtos-admin-design.md` (também valem `2026-12-28-plataforma-ecommerce-design.md` e as regras da Fase 1 em `AGENTS.md`).

## Global Constraints

- Medusa 2.25.5. Siga os padrões v2 das skills `.claude/skills/building-with-medusa/` (custom-modules, data-models, module-links, workflows, workflow-hooks, subscribers-and-events, api-routes) e não reimplemente o core.
- Os valores em BRL são decimais (2.5 = R$ 2,50). A moeda vem do perfil da loja (`stores/<slug>/profile.json`), nunca escrita no código.
- O preço é sempre calculado no servidor. Nenhuma rota aceita preço vindo do cliente.
- Nomes estáveis, documentados para a Fase 4 (FacilWork):
  - módulo `productSpecs`;
  - modelos `attribute_value`, `product_spec`, `variant_spec`;
  - campos `material`, `color`, `window_type`, `grammage_gsm`, `assembled_length_cm`, `assembled_width_cm`, `assembled_height_cm`, `min_quantity`, `step_quantity`, `production_days`;
  - módulo `wholesale`, com os modelos `wholesale_tier` e `wholesale_override`.
- **Atributos.** `attribute_value.kind` aceita `"material" | "color" | "window_type"` e `status` aceita `"active" | "review"`.
  - O par (`kind`, `slug`) é único.
  - O `slug` é o rótulo normalizado: minúsculo, sem acento, espaços viram `-`.
- **Herança.** Cada campo da variante, quando ausente (null), herda o do produto. Sem nenhum dos dois, valem `min_quantity` = 1, `step_quantity` = 1 e os demais campos null.
- **Validação dos números:**
  - `min_quantity` ≥ 1 e `step_quantity` ≥ 1, ambos inteiros;
  - `min_quantity` precisa ser múltiplo de `step_quantity`, senão a gravação é recusada;
  - gramatura e prazo são inteiros > 0, e as medidas são números > 0 com até 2 casas.
- **Faixas padrão:** uma lista de `{min_quantity, max_quantity | null, discount_percent}`.
  - As faixas não podem se sobrepor nem ter buracos depois da primeira faixa, e só a última pode ser aberta.
  - `min_quantity` ≥ 2 e `0 < discount_percent < 100`.
- **Sobrescrita:** `{variant_id, tier_min_quantity, unit_amount}`.
  - Usa as mesmas faixas da loja, identificadas por `min_quantity`.
  - Uma faixa sem sobrescrita usa o %.
  - Uma sobrescrita cuja faixa não existe mais fica **órfã**: é ignorada no cálculo e aparece listada no admin.
- **Cálculo do preço da faixa:**
  - `round2(base × (1 − discount_percent/100))`, ou o `unit_amount` da sobrescrita;
  - o preço da faixa nunca é ≥ o preço base, e uma faixa assim não é gravada;
  - a base é o preço da variante na moeda da loja sem `min_quantity` e fora de price list.
- **Promoções:**
  - Atacado e price list de promoção não se somam: o cliente paga o menor dos dois.
  - Um cupom (promoção do módulo Promotion) não se aplica a linhas cujo preço unitário veio de uma faixa de atacado.
- **Flag `features.wholesale` do perfil:**
  - com `false`, o recálculo remove os preços de faixa e não cria novos;
  - a API de atacado da loja devolve faixas vazias;
  - a página Atacado mostra "Atacado desligado para esta loja".
- **Mensagens do carrinho, em pt-BR e exatas:**
  - mínimo: `A quantidade mínima deste produto é {min} caixas.`
  - múltiplo: `Este produto é vendido em múltiplos de {step} caixas.`
- O admin fica em pt-BR e usa `@medusajs/ui` (não o design system da loja).
- Exemplos de dados e faixas de demonstração levam `[FICTÍCIO]` no nome ou na descrição. Nenhum valor real de atacado é inventado.
- **Regras do projeto:**
  - nunca ler arquivos `.env*`;
  - Redis local na 6380;
  - nunca tocar nos containers do FacilWork;
  - os testes de integração usam módulos em memória (`integration-tests/test-env.js`);
  - CI verde: `pnpm lint`, `pnpm typecheck`, `test:unit` e `test:integration:http`.

## Review Focus

1. **Item já no carrinho somado a uma nova adição** (há 10 com passo 5 e o cliente adiciona 3). A validação vale para a quantidade final, 13, que é recusada. Uma alteração direta para 15 é aceita. Teste na Task 5.
2. **Preço base alterado no admin.** As faixas da variante são recalculadas uma vez só: o recálculo é idempotente e a gravação dos preços de faixa não dispara outro recálculo. Teste na Task 3.
3. **Faixas da loja trocadas depois de salvar sobrescritas.** A sobrescrita órfã não entra no preço e aparece em `GET /admin/wholesale/overrides?orphaned=true`. Teste na Task 4.
4. **Variante e produto sem especificação.** A loja recebe `min_quantity: 1`, `step_quantity: 1` e os demais campos null, e o carrinho aceita qualquer quantidade ≥ 1. Teste nas Tasks 2 e 5.
5. **Atacado desligado depois de ligado.** O recálculo apaga os preços de faixa já gravados, e o carrinho de 100 caixas volta a pagar o preço base. Teste na Task 3.

---

### Task 1: Módulo `productSpecs` (atributos, especificação do produto e da variante, links)

**Files:**
- Create:
  - `apps/backend/src/modules/product-specs/index.ts`, `service.ts`, `models/attribute-value.ts`, `models/product-spec.ts`, `models/variant-spec.ts`, `migrations/*`
  - `apps/backend/src/modules/product-specs/validation.ts` (zod)
  - `apps/backend/src/links/product-product-spec.ts`, `apps/backend/src/links/variant-variant-spec.ts`
- Modify: `apps/backend/medusa-config.ts` (por `src/lib/config/modules.ts`: registrar o módulo)
- Test: `apps/backend/src/modules/product-specs/__tests__/validation.unit.spec.ts`, `apps/backend/integration-tests/http/product-specs-module.spec.ts`

**Interfaces:**
- Produces:
  - O módulo `PRODUCT_SPECS_MODULE = "productSpecs"`. O `ProductSpecsModuleService` traz os métodos CRUD gerados (`MedusaService`) para `AttributeValue`, `ProductSpec` e `VariantSpec`.
  - `product_spec` e `variant_spec` têm os campos da Global Constraints. `material`, `color` e `window_type` são relações `belongsTo` com `attribute_value` (nullable). Todos os campos são nullable, para a herança funcionar.
  - Links: produto 1:1 `product_spec` e variante 1:1 `variant_spec`. Ambos com `deleteCascade` do lado da especificação.
  - Em `validation.ts`:
    - `specInputSchema` (zod), para criar e editar especificação, que aplica as regras de número e de mínimo múltiplo do passo;
    - `attributeValueInputSchema`;
    - `slugifyAttribute(label: string): string`.

- [ ] **Step 1: Escrever os testes que falham**
  - `validation.unit.spec.ts`:
    - `slugifyAttribute("Papel Cartão")` → `"papel-cartao"`;
    - `specInputSchema` aceita `{min_quantity: 10, step_quantity: 5}`;
    - recusa `{min_quantity: 10, step_quantity: 4}`, com mensagem contendo "múltiplo";
    - recusa `min_quantity: 0`, `step_quantity: 1.5` e `grammage_gsm: -1`;
    - aceita tudo null.
  - `product-specs-module.spec.ts`:
    - criar `attribute_value {kind:"material", label:"Kraft"}` gera o slug `kraft`;
    - criar outro com o mesmo kind e slug falha;
    - criar `variant_spec` ligado a uma variante e ler por `query.graph` com `entity: "product_variant", fields: ["variant_spec.*", "variant_spec.material.*"]` devolve o material.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/backend test:unit` e `test:integration:http`. Esperado: FAIL.
- [ ] **Step 3:** Implementar o módulo, os modelos e os links. Gerar a migração com `pnpm --filter @facilecommerce/backend exec medusa db:generate productSpecs` e aplicar.
- [ ] **Step 4:** Rodar os testes, `pnpm lint` e `pnpm typecheck`. Esperado: PASS. Commit `feat(backend): módulo de especificações de produto e atributos`.

### Task 2: Herança, API do admin para especificações e atributos, API da loja

**Files:**
- Create:
  - `apps/backend/src/lib/product-specs/resolve.ts`
  - `apps/backend/src/workflows/product-specs/upsert-product-specs.ts`
  - `apps/backend/src/api/admin/attribute-values/route.ts`, `apps/backend/src/api/admin/attribute-values/[id]/route.ts`
  - `apps/backend/src/api/admin/products/[id]/specs/route.ts`
  - `apps/backend/src/api/store/products/[id]/specs/route.ts`
- Modify: `apps/backend/src/api/middlewares.ts` (validação de body com os schemas zod)
- Test: `apps/backend/src/lib/__tests__/resolve-specs.unit.spec.ts`, `apps/backend/integration-tests/http/product-specs-api.spec.ts`

**Interfaces:**
- Consumes: o módulo e os links da Task 1.
- Produces:
  - `type ResolvedSpec = { material: AttrRef | null; color: AttrRef | null; window_type: AttrRef | null; grammage_gsm: number | null; assembled_length_cm: number | null; assembled_width_cm: number | null; assembled_height_cm: number | null; min_quantity: number; step_quantity: number; production_days: number | null; inherited: Record<keyof SpecFields, boolean> }`, com `AttrRef = { id: string; label: string; slug: string }`.
  - `resolveVariantSpec(productSpec: SpecFields | null, variantSpec: SpecFields | null): ResolvedSpec`.
  - `upsertProductSpecsWorkflow({ product_id, product?: SpecInput, variants?: { variant_id: string; spec: SpecInput }[] })`.
  - Rotas do admin:
    - `GET /admin/attribute-values?kind=&status=` e `POST /admin/attribute-values` (cria);
    - `POST /admin/attribute-values/:id` (edita rótulo ou status) e `DELETE /admin/attribute-values/:id` (recusa com 409 se o valor estiver em uso);
    - `GET /admin/products/:id/specs` → `{ product: SpecFields | null, variants: { variant_id, title, spec: SpecFields | null, resolved: ResolvedSpec }[] }`;
    - `POST /admin/products/:id/specs` (mesmo formato do workflow).
  - Rota da loja: `GET /store/products/:id/specs` → `{ variants: { variant_id, spec: ResolvedSpec, weight, length, width, height }[] }`.
    - Exige publishable key e produto publicado no canal da chave.
    - `inherited` não é exposto.

- [ ] **Step 1: Escrever os testes que falham**
  - `resolve-specs.unit.spec.ts`:
    - o produto `{min_quantity:10, step_quantity:5, grammage_gsm:300}` com a variante `{grammage_gsm:350}` resolve para 10, 5 e 350, com `inherited.min_quantity = true` e `inherited.grammage_gsm = false`;
    - os dois null resolvem para `min_quantity: 1`, `step_quantity: 1` e o resto null.
  - `product-specs-api.spec.ts`:
    - criar atributo, salvar a especificação do produto e de uma variante e ler `GET /admin/products/:id/specs`: os valores e `inherited` estão corretos;
    - `POST` com mínimo 10 e passo 4 → 400, com mensagem contendo "múltiplo";
    - `DELETE` de atributo em uso → 409;
    - `GET /store/products/:id/specs` com a publishable key devolve o `ResolvedSpec` sem `inherited`;
    - sem chave → 400 ou 401, como o Medusa responde por padrão;
    - produto em rascunho → 404.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O workflow usa steps com compensação. Os ids de atributo do input são validados como existentes e do `kind` certo; o contrário devolve 400.
- [ ] **Step 4:** Rodar os testes, lint e typecheck. Esperado: PASS. Commit `feat(backend): herança de especificações e APIs de admin e loja`.

### Task 3: Módulo `wholesale`, cálculo e recálculo dos preços de faixa

**Files:**
- Create:
  - `apps/backend/src/modules/wholesale/index.ts`, `service.ts`, `models/wholesale-tier.ts`, `models/wholesale-override.ts`, `migrations/*`, `validation.ts`
  - `apps/backend/src/links/variant-wholesale-override.ts`
  - `apps/backend/src/lib/wholesale/compute.ts`
  - `apps/backend/src/workflows/wholesale/recalculate-wholesale-prices.ts`
  - `apps/backend/src/subscribers/recalculate-wholesale-on-price-change.ts` (ou um hook de workflow, ver o Step 3)
- Test: `apps/backend/src/lib/__tests__/wholesale-compute.unit.spec.ts`, `apps/backend/integration-tests/http/wholesale-recalculate.spec.ts`

**Interfaces:**
- Produces:
  - O módulo `WHOLESALE_MODULE = "wholesale"`, com os modelos `wholesale_tier {min_quantity, max_quantity (nullable), discount_percent}` e `wholesale_override {variant_id, tier_min_quantity, unit_amount}`. O par (`variant_id`, `tier_min_quantity`) é único.
  - `tiersInputSchema` (zod): aplica as regras de faixa da Global Constraints e devolve as faixas ordenadas.
  - `type TierPrice = { min_quantity: number; max_quantity: number | null; amount: number }`.
  - `computeTierPrices(baseAmount: number, tiers: Tier[], overrides: { tier_min_quantity: number; unit_amount: number }[]): { prices: TierPrice[]; orphaned: number[] }`.
  - `recalculateWholesalePricesWorkflow({ variant_ids?: string[] })`:
    - sem `variant_ids`, recalcula todas as variantes;
    - substitui no price set da variante os preços com `min_quantity` > 1, só na moeda da loja;
    - com `features.wholesale = false`, só apaga;
    - devolve `{ updated: number }`.

- [ ] **Step 1: Escrever os testes que falham**
  - `wholesale-compute.unit.spec.ts`. Base 2.5, faixas `[{50,199,10},{200,null,18}]`:
    - sem sobrescrita → `[{50,199,2.25},{200,null,2.05}]`;
    - com a sobrescrita `{200, 1.9}` → a segunda faixa vale 1.9;
    - a sobrescrita `{500, 1.5}` → `orphaned: [500]`;
    - a sobrescrita `{50, 2.6}` (≥ base) → a faixa 50 não é gravada.
  - `tiersInputSchema`:
    - recusa sobreposição (`[{50,199},{150,null}]`);
    - recusa buraco (`[{50,99},{200,null}]`);
    - recusa abertura que não seja a última, `min_quantity` 1 e desconto 0 ou 100.
  - `wholesale-recalculate.spec.ts` (integração, com uma variante base 2.5 BRL e as faixas acima):
    - depois do recálculo, um carrinho com 49 tem unitário 2.5, com 50 tem 2.25 e com 200 tem 2.05;
    - rodar o recálculo duas vezes deixa exatamente 2 preços com `min_quantity` no price set (idempotente);
    - alterar o preço base para 3.0 pela API do admin (`POST /admin/products/:id/variants/:variant_id` com `prices`) recalcula sozinho a faixa 50 para 2.7, e o número de execuções do workflow é 1 (Review Focus 2);
    - com a flag desligada (perfil de teste com `features.wholesale: false`, carregado via `STORE_PROFILE_PATH` de um fixture), o recálculo deixa 0 preços com `min_quantity` e o carrinho com 100 tem unitário 2.5 (Review Focus 5).
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar o módulo, o cálculo e o workflow.
  - Para o gatilho de mudança de preço base, use o evento que o Medusa 2.25.5 emite quando o admin altera preços de variante. Confirme nas skills e no código do pacote qual é: um evento do módulo de pricing, `product-variant.updated`, ou o hook do workflow de update de variante.
  - Ignore a mudança vinda do próprio recálculo, para não entrar em loop: compare o preço base antes e depois, ou use uma marca no contexto.
  - Se nenhum ponto de extensão permitir detectar a mudança de preço base sem loop, reporte BLOCKED com o que foi encontrado.
- [ ] **Step 4:** Rodar os testes, lint e typecheck. Esperado: PASS. Commit `feat(backend): faixas de atacado e recálculo de preços por quantidade`.

### Task 4: API do admin de atacado (faixas, sobrescritas, órfãs, aplicar a todas)

**Files:**
- Create:
  - `apps/backend/src/api/admin/wholesale/tiers/route.ts`
  - `apps/backend/src/api/admin/wholesale/overrides/route.ts`
  - `apps/backend/src/api/admin/wholesale/overrides/[variant_id]/route.ts`
  - `apps/backend/src/api/admin/products/[id]/wholesale/apply-to-all/route.ts`
  - `apps/backend/src/api/store/wholesale/variants/route.ts`
  - `apps/backend/src/workflows/wholesale/save-tiers.ts`, `save-overrides.ts`
- Modify: `apps/backend/src/api/middlewares.ts`
- Test: `apps/backend/integration-tests/http/wholesale-api.spec.ts`

**Interfaces:**
- Consumes: o módulo, `computeTierPrices`, `tiersInputSchema` e `recalculateWholesalePricesWorkflow` (Task 3).
- Produces:
  - Faixas:
    - `GET /admin/wholesale/tiers` → `{ enabled: boolean, currency_code: string, tiers: Tier[] }`;
    - `POST /admin/wholesale/tiers` com `{ tiers }` substitui todas as faixas e recalcula todas as variantes.
  - Sobrescritas:
    - `GET /admin/wholesale/overrides?orphaned=true|false` → `{ overrides: { variant_id, variant_title, product_id, product_title, tier_min_quantity, unit_amount, orphaned: boolean }[] }`;
    - `POST /admin/wholesale/overrides/:variant_id` com `{ overrides: { tier_min_quantity, unit_amount | null }[] }` (null apaga) e recalcula a variante;
    - `GET /admin/wholesale/overrides/:variant_id` → as sobrescritas e os `TierPrice` calculados da variante.
  - `POST /admin/products/:id/wholesale/apply-to-all` com `{ from_variant_id }` copia as sobrescritas para todas as variantes do produto e recalcula.
  - `GET /store/wholesale/variants?ids=a,b` → `{ variants: { variant_id, tiers: TierPrice[] }[] }`. Usa a moeda da loja e devolve listas vazias se a flag estiver desligada. É a fonte das faixas mostradas na loja (parte 2).
  - Os `POST` de faixas e sobrescritas devolvem 409, com mensagem `Atacado desligado para esta loja.`, quando a flag está desligada.

- [ ] **Step 1: Escrever os testes que falham** (`wholesale-api.spec.ts`):
  - `POST /admin/wholesale/tiers` válido → 200, e `GET` devolve as faixas ordenadas;
  - o mesmo `POST` com sobreposição → 400;
  - salvar a sobrescrita `{200, 1.9}` → o carrinho com 200 paga 1.9;
  - trocar as faixas para `[{100,null,16}]` → `GET overrides?orphaned=true` lista a sobrescrita 200 como órfã e o carrinho com 200 paga `round2(2.5×0.84)` = 2.1 (Review Focus 3);
  - `apply-to-all` copia para a segunda variante;
  - `GET /store/wholesale/variants` devolve as faixas;
  - com a flag desligada, `POST` → 409 e a loja recebe `tiers: []`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar as rotas e os workflows.
- [ ] **Step 4:** Rodar os testes, lint e typecheck. Esperado: PASS. Commit `feat(backend): API de atacado no admin e na loja`.

### Task 5: Validação de quantidade no carrinho

**Files:**
- Create:
  - `apps/backend/src/workflows/hooks/validate-cart-quantity.ts` (registra os hooks)
  - `apps/backend/src/lib/product-specs/validate-quantity.ts`
- Test: `apps/backend/src/lib/__tests__/validate-quantity.unit.spec.ts`, `apps/backend/integration-tests/http/cart-quantity.spec.ts`

**Interfaces:**
- Consumes: `resolveVariantSpec` (Task 2).
- Produces:
  - `validateQuantity(qty: number, spec: { min_quantity: number; step_quantity: number }): { ok: true } | { ok: false; message: string }`, com as mensagens exatas da Global Constraints.
  - Hooks `validate` em `addToCartWorkflow` e `updateLineItemInCartWorkflow`, que lançam `MedusaError(INVALID_DATA, message)` sobre a quantidade **final** da linha. Na adição, a quantidade final é a já existente da mesma variante no carrinho mais a adicionada.

- [ ] **Step 1: Escrever os testes que falham**
  - `validate-quantity.unit.spec.ts`:
    - com `{min:10, step:5}`: 10 ok, 15 ok, 9 retorna a mensagem do mínimo, 12 retorna a mensagem do múltiplo;
    - com `{1,1}`: 1 ok.
  - `cart-quantity.spec.ts`, para uma variante com `{min:10, step:5}`:
    - adicionar 5 → 400 com `A quantidade mínima deste produto é 10 caixas.`;
    - adicionar 10 → 200;
    - adicionar mais 3 (final 13) → 400 com `Este produto é vendido em múltiplos de 5 caixas.` (Review Focus 1);
    - alterar a linha para 15 → 200;
    - alterar para 12 → 400.
  - Variante sem especificação: adicionar 1 → 200 (Review Focus 4).
  - Um body de adição com `unit_price: 0.01` → a linha tem o preço calculado pelo servidor ou o campo é recusado. O que o Medusa fizer, o teste fixa, e o preço nunca é 0.01.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar os hooks.
- [ ] **Step 4:** Rodar os testes, lint e typecheck. Esperado: PASS. Commit `feat(backend): validação de mínimo e múltiplo no carrinho`.

### Task 6: Atacado contra promoções (menor preço; cupom fora das linhas de atacado)

**Files:**
- Create: `apps/backend/src/workflows/hooks/wholesale-promotions.ts` (ou o ponto de extensão que o Step 3 encontrar)
- Test: `apps/backend/integration-tests/http/wholesale-promotions.spec.ts`

**Interfaces:**
- Consumes: os preços de faixa gravados (Task 3) e `GET /store/wholesale/variants` (Task 4).
- Produces: um comportamento, sem API nova. A linha do carrinho em preço de atacado tem `metadata.wholesale_tier_min_quantity` (número), que a parte 2 usa para mostrar o selo.

- [ ] **Step 1: Escrever os testes que falham.** Base 2.5, faixa `{50,null,10}` (2.25):
  - **Price list de promoção 2.0 sem quantidade:** um carrinho com 100 paga 2.0 (promoção menor) e um com 10 paga 2.0.
  - **Price list de promoção 2.4:** o carrinho com 100 paga 2.25 (atacado menor) e o com 10 paga 2.4.
  - **Cupom de 10% em todos os produtos:**
    - no carrinho com 100 (linha em atacado 2.25), o cupom não gera ajuste nessa linha;
    - no carrinho com 10 (linha a 2.5), o cupom gera ajuste de 10%.
  - A linha em atacado tem `metadata.wholesale_tier_min_quantity = 50`, e a linha fora do atacado não tem.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL nos casos que o Medusa não cobre sozinho. Registre no relatório quais já passam nativamente, como provavelmente o "menor preço" entre price list de promoção e preço por quantidade.
- [ ] **Step 3:** Implementar só o que faltar. Ponto de extensão preferido: o hook do workflow de promoções do carrinho, ou o cálculo das ações de promoção, que exclui as linhas marcadas como atacado. Se não houver ponto de extensão limpo para excluir o cupom das linhas de atacado, reporte BLOCKED com as opções encontradas, em vez de modificar o core.
- [ ] **Step 4:** Rodar os testes, lint e typecheck. Esperado: PASS. Commit `feat(backend): atacado e promoções não se somam`.

### Task 7: Admin — painel do produto, página Atacado e página Atributos

**Files:**
- Create:
  - `apps/backend/src/admin/widgets/product-specs-widget.tsx` (zona `product.details.after`)
  - `apps/backend/src/admin/routes/wholesale/page.tsx` (menu "Atacado")
  - `apps/backend/src/admin/routes/attribute-values/page.tsx` (menu "Atributos")
  - `apps/backend/src/admin/lib/sdk.ts` (cliente `@medusajs/js-sdk` do admin, se ainda não existir)
- Test: verificação no navegador (o Medusa não traz testes de UI do admin). Typecheck do admin com `-p src/admin/tsconfig.json`.

**Interfaces:**
- Consumes: as rotas do admin das Tasks 2 e 4.
- Produces: as telas abaixo.
  - **Widget "Dados técnicos e venda":**
    - uma seção "Padrão do produto" e uma linha por variante;
    - cada campo da variante mostra o valor herdado em cinza com o rótulo "herdado do produto" e um botão para sobrescrever ou limpar;
    - os selects de material, cor e visor listam os atributos ativos;
    - os erros de validação da API aparecem no campo;
    - no fim, a seção "Atacado da variante" mostra as faixas calculadas e permite editar o R$ de cada faixa (vazio usa o %), com o botão "Aplicar a todas as variantes".
  - **Página Atacado:**
    - o estado da flag;
    - o editor da lista de faixas: adicionar e remover faixa, quantidade inicial, quantidade final ou "sem limite" e % de desconto, com validação da API;
    - a tabela de sobrescritas com o filtro "Só órfãs" e o link para o produto;
    - o aviso fixo: `Preços com quantidade mínima editados no editor de preços do produto são substituídos no próximo recálculo.`
  - **Página Atributos:** abas Material, Cor e Visor; criar e renomear; mudar o status (`review` aparece como "A revisar"); excluir, com a mensagem amigável no 409.

- [ ] **Step 1:** Implementar o widget e as duas rotas com `@medusajs/ui`: Container, Heading, Table, Input, Select, Button, Badge, toast. Usar `defineWidgetConfig` e `defineRouteConfig` com os ícones de `@medusajs/icons`. Rótulos em pt-BR.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/backend typecheck`, `pnpm --filter @facilecommerce/backend build` e `pnpm lint`. Esperado: 0 erros.
- [ ] **Step 3:** Verificar no navegador, com o backend local, o seed demo e o usuário admin do README:
  - criar dois materiais;
  - salvar as especificações do produto e de uma variante;
  - ver o valor herdado;
  - provocar o erro de mínimo e passo;
  - salvar as faixas padrão e uma sobrescrita;
  - trocar as faixas e ver a órfã;
  - aplicar a todas as variantes.
  - Screenshots em `.superpowers/` (fora do Git), citados no relatório.
- [ ] **Step 4:** Commit `feat(admin): dados técnicos, atacado e atributos no admin`.

### Task 8: Seed de demonstração, documentação e contrato para a Fase 4

**Files:**
- Modify: `apps/backend/src/lib/seed/seed-demo-catalog.ts`, `apps/backend/integration-tests/http/seed-store.spec.ts`
- Create: `docs/contratos/produto-especificacoes.md` (nomes de campos, tipos, herança, atributos "a revisar", o que a Fase 4 grava na criação e o que nunca sobrescreve)
- Modify: `README.md` (seção "Atacado e dados técnicos"), `docs/architecture.md` (os dois módulos e os fluxos)

**Interfaces:**
- Consumes: todos os módulos e workflows acima.
- Produces: o seed demo com:
  - atributos `[FICTÍCIO]`: materiais "Papel cartão [FICTÍCIO]" e "Kraft [FICTÍCIO]", cor "Branca [FICTÍCIO]" e visor "Sem visor [FICTÍCIO]";
  - especificação padrão nos 3 produtos (mínimo 10, passo 5, prazo 3) e uma sobrescrita de gramatura numa variante;
  - medidas nativas de expedição;
  - faixas padrão `[{50,199,10},{200,null,18}]`, com o log `Faixas de atacado [FICTÍCIO] — substitua no admin.`;
  - recálculo executado.
  - Idempotente: rodar duas vezes não duplica nada.

- [ ] **Step 1: Escrever os testes que falham** (estender `seed-store.spec.ts`):
  - depois de `seed:demo`, a variante `FICT-0808-03` resolve `min_quantity` 10, e `GET /store/wholesale/variants` devolve 2 faixas;
  - um segundo `seed:demo` mantém 4 atributos e 2 faixas;
  - o seed continua recusando `NODE_ENV=production`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Atualizar o seed e escrever a documentação.
- [ ] **Step 4:** Rodar a suíte inteira do backend, `pnpm lint` e `pnpm typecheck`. Esperado: PASS. Commit `feat(backend): seed com dados técnicos e atacado de demonstração; contrato para a Fase 4`.
