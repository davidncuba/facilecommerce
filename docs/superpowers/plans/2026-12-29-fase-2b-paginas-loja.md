# Fase 2b — Páginas da loja Yespack — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a loja Yespack em pt-BR, sem país na URL, com home, listas, produto, carrinho, Atacado, Personalizadas (lista no admin), Sobre e Políticas, usando as regras de atacado e quantidade da Fase 2a.

**Architecture:**
- **Loja:** as páginas novas ficam num grupo de rotas novo (`src/app/(loja)`) em `apps/store-yespack`. Elas reaproveitam a camada de dados do starter (`src/lib/data`) com a região fixa do Brasil. Uma pasta `src/lib/yespack/` concentra o que é da Yespack: chamadas às rotas da 2a e funções puras com testes.
- **Backend:** ganha a rota `GET /store/wholesale/tiers`, o módulo `custom-quote` (Personalizadas, com página no admin) e categorias e coleção no seed.
- **Starter:** o checkout e o pedido continuam em `/br/...` até a Fase 3. O resto é apagado ou redirecionado.

**Tech Stack:** Next.js 16.5.1 (App Router), React 19.3.1, Tailwind 4, `@facilecommerce/ui`, Medusa 2.25.5 e `@medusajs/js-sdk`. Testes: Vitest + Testing Library + jsdom na loja e no `packages/ui`; Jest + `medusaIntegrationTestRunner` no backend. Verificação no navegador com o skill `playwright-cli`.

**Spec:** `docs/superpowers/specs/2026-12-28-fase-2b-paginas-loja-design.md` (aprovado em 2026-12-29). Fontes complementares: `docs/contratos/produto-especificacoes.md` e o roadmap (`docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`, Fase 2).

## Global Constraints

- **Idioma e região:** só Brasil, pt-BR, BRL e locale `pt-BR`. Todos os textos da loja em pt-BR.
- **Rotas exatas:** `/`, `/produtos`, `/categoria/[slug]`, `/produto/[slug]` (slug = `handle`), `/carrinho`, `/atacado`, `/personalizadas`, `/sobre` e `/politicas/[slug]`, com os slugs `privacidade`, `entregas`, `trocas` e `condicoes`.
- **Preço:** a fonte é o servidor. O navegador só estima. O preço do carrinho é o que o Medusa cobrou.
- **Mensagens de quantidade (exatas, do servidor):** `A quantidade mínima deste produto é {min} caixas.` e `Este produto é vendido em múltiplos de {step} caixas.`
- **Mensagens fixas da loja:**
  - `cupom não se aplica a itens em atacado`
  - `Esgotado`
  - `frete calculado na próxima etapa`
  - `pode variar por produto`
  - `atacado a partir de {N}`
  - `faltam {N} para o próximo desconto` (texto atual do `WholesaleProgress`)
- **Fictício:** tudo o que é fictício (textos de Sobre, Políticas e diferenciais, dados do seed) leva `[FICTÍCIO]`. Nada de avaliações, depoimentos ou ofertas inventadas.
- **Flag de atacado:**
  - com `features.wholesale` desligada, a loja não mostra nada de atacado (selos, tabelas, barra, bloco da home);
  - `/atacado` diz que no momento não há condições de atacado e mostra só o botão de orçamento.
- **Estoque é o limite:**
  - a variante sem disponível, ou com disponível abaixo do mínimo, é `Esgotado`;
  - o máximo do seletor é o disponível arredondado para baixo no múltiplo;
  - a quantidade nunca é ajustada sem avisar.
- **Fora da navegação:** sem WhatsApp, sem links de conta ou login, sem seletor de país ou idioma.
- **Commits:** terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não fazer push.
- **Segurança e ambiente:**
  - não ler, `cat` nem imprimir arquivos `.env*`;
  - não usar credenciais AWS do FacilWork;
  - não mexer em containers `facilwork-*`;
  - o Redis do projeto fica em 6380.
- **Typecheck do backend:** rodar também com `apps/backend/.medusa/types` movido para fora (e restaurado depois). O CI não tem esses tipos.

## Review Focus

1. **Quantidade digitada fora da regra na página do produto** (abaixo do mínimo, fora do múltiplo, "1.000", vazio): o seletor normaliza e mostra a regra, e o botão adicionar nunca manda quantidade inválida. Se o servidor recusar mesmo assim, a mensagem dele aparece no toast e perto do seletor. Testes nas Tasks 4 e 7.
2. **Disponível abaixo do mínimo, ou fora do múltiplo** (ex.: mínimo 10, passo 5, disponível 12): a variante permite no máximo 10. Com disponível 7, ela fica `Esgotado`. Testes nas Tasks 4 e 7.
3. **Cupom que só alcança linhas em atacado:** depois de aplicar, o código não aparece em `cart.promotions`, e a loja mostra `cupom não se aplica a itens em atacado`, sem erro genérico. Testes nas Tasks 4 e 8.
4. **Flag de atacado desligada:** nenhuma tela mostra selo, tabela, barra ou o bloco da home, e `/atacado` mostra o texto de "sem condições". Testes nas Tasks 1, 4 e 6 a 9.
5. **Links antigos do starter e carrinho existente:**
   - `/br/products/x`, `/dk/store` e `/br/categories/a/b` redirecionam com 308 para o equivalente novo;
   - um carrinho criado antes da mudança continua no cookie e aparece em `/carrinho`.

   Testes na Task 3.

---

### Task 1: Backend — faixas padrão na loja, categorias e coleção `destaque` no seed

**Files:**
- Create: `apps/backend/src/api/store/wholesale/tiers/route.ts`
- Modify: `apps/backend/src/api/middlewares.ts` (só se a rota precisar de matcher), `apps/backend/src/lib/seed/seed-demo-catalog.ts`
- Test: `apps/backend/integration-tests/http/wholesale-api.spec.ts`, `apps/backend/integration-tests/http/seed-store.spec.ts`

**Interfaces:**
- Consumes: `loadTiers(container)` de `src/lib/wholesale/load.ts` e `loadCurrentStoreProfile()`.
- Produces:
  - `GET /store/wholesale/tiers` → `{ tiers: { min_quantity: number; max_quantity: number | null; discount_percent: number }[] }`, ordenado por `min_quantity`. Com a flag desligada responde `{ tiers: [] }` com 200, não 409. Exige a publishable key, como toda rota `/store`.
  - **Categorias do seed** (handle → nome):
    - `docinhos` → `Docinhos [FICTÍCIO]`
    - `ovo-de-colher` → `Ovo de colher [FICTÍCIO]`
    - `caixas-para-presente` → `Caixas para presente [FICTÍCIO]`
    - `brownies-e-bombons` → `Brownies e bombons [FICTÍCIO]`
    - `flores-e-cachepos` → `Flores e cachepôs [FICTÍCIO]`
    - `com-visor` → `Com visor [FICTÍCIO]`

    Todas ativas e públicas, com `rank` nessa ordem.
  - Coleção handle `destaque`, título `Destaque [FICTÍCIO]`.
  - **Vínculos:**
    - `ficticio-caixa-8x8x3` → docinhos;
    - `ficticio-caixa-15x12x4` → ovo-de-colher e caixas-para-presente;
    - `ficticio-caixa-19x15x6` → caixas-para-presente e com-visor;
    - os três produtos entram em `destaque`.

- [ ] **Step 1: Testes que falham.**
  - **`wholesale-api.spec.ts`:**
    - `GET /store/wholesale/tiers` com a publishable key devolve as faixas salvas na ordem do mínimo;
    - sem a chave devolve 400;
    - com o perfil de flag desligada (fixture `STORE_PROFILE_PATH`, como em `wholesale-disabled.spec.ts`; pode ficar em `wholesale-disabled.spec.ts`) devolve `{ tiers: [] }` com 200.
  - **`seed-store.spec.ts`:**
    - depois de `seed:demo`, `GET /store/product-categories?handle=docinhos` encontra 1;
    - `GET /store/collections?handle[]=destaque` tem os 3 produtos;
    - um segundo `seed:demo` mantém 6 categorias e 1 coleção, e o produto `ficticio-caixa-15x12x4` continua com 2 categorias.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/backend test:integration:http`. Esperado: FAIL nos novos.
- [ ] **Step 3:** Implementar.
  - Use os workflows de core (`createProductCategoriesWorkflow`, `createCollectionsWorkflow`, `batchLinkProductsToCategoryWorkflow` ou `updateProductsWorkflow`).
  - Idempotência por `handle`. Não recriar o que existe e não desfazer vínculos que o admin fez.
- [ ] **Step 4:** Rodar a suíte do backend (unit, integration:http e integration:modules), `pnpm typecheck` (também sem `.medusa/types`) e `pnpm lint`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(backend): faixas padrão na loja e categorias e destaque no seed`.

### Task 2: Backend — Personalizadas (módulo `custom-quote`, rota da loja, admin)

**Files:**
- Create:
  - `apps/backend/src/modules/custom-quote/` (`index.ts`, `service.ts`, `models/custom-quote.ts`, `validation.ts` e a migração gerada)
  - `apps/backend/src/lib/rate-limit.ts`
  - `apps/backend/src/api/store/custom-quotes/route.ts`
  - `apps/backend/src/api/admin/custom-quotes/route.ts`
  - `apps/backend/src/api/admin/custom-quotes/[id]/route.ts`
  - `apps/backend/src/admin/routes/custom-quotes/page.tsx`
- Modify: `apps/backend/src/lib/config/modules.ts`, `apps/backend/src/api/middlewares.ts`
- Test:
  - `apps/backend/integration-tests/http/custom-quotes.spec.ts`
  - `apps/backend/src/lib/__tests__/rate-limit.unit.spec.ts`

**Interfaces:**
- **Módulo:** `CUSTOM_QUOTE_MODULE = "customQuote"`, model `custom_quote`.
  - **Campos:**
    - `id`, `name`, `phone`, `email`, `company` (nullable);
    - `purpose` (nullable enum: `docinhos`, `ovo_de_colher`, `presente`, `outro`);
    - `approx_measure` (nullable), `quantity` (int), `with_brand` (boolean nullable);
    - `desired_date` (dateTime nullable), `message` (text nullable);
    - `status` (enum `novo`, `em_contato`, `fechado`, `perdido`; default `novo`);
    - `created_at`.
- **`customQuoteInputSchema` (zod strict):**

  | Campo | Regra |
  |---|---|
  | `name` | 1–120, trim |
  | `phone` | 8–30 |
  | `email` | email, máx. 254 |
  | `company` | máx. 120, opcional |
  | `purpose` | opcional |
  | `approx_measure` | máx. 60 |
  | `quantity` | int 1–1.000.000 |
  | `with_brand` | opcional |
  | `desired_date` | ISO date, opcional |
  | `message` | máx. 2000 |
  | `website` | honeypot, opcional |
- **`POST /store/custom-quotes`:**
  - **Resposta:** `201 { ok: true }` e mais nada.
  - **Honeypot:** com `website` preenchido, responde `201 { ok: true }` e não grava.
  - **Validação:** responde `400` com a mensagem do zod.
  - **Limite:** acima de 5 envios por IP em 10 minutos responde `429 { message: "Muitos envios em pouco tempo. Tente de novo em alguns minutos." }`.
- **`hitRateLimit(key: string, opts: { limit: number; windowSeconds: number }): Promise<boolean>`** em `lib/rate-limit.ts`. Devolve `true` quando passou do limite. Usa Redis (`INCR` + `EXPIRE`, cliente `ioredis` já instalado pelos módulos redis) quando `env.redisUrl` existe, e um `Map` em memória com expiração quando não existe (dev e testes).
- **Admin:**
  - `GET /admin/custom-quotes?status=&limit=&offset=` → `{ custom_quotes, count, limit, offset }`, ordenado por `created_at` decrescente;
  - `GET /admin/custom-quotes/:id`;
  - `POST /admin/custom-quotes/:id` com `{ status }`.
- **Página do admin "Personalizadas"** (`defineRouteConfig`, ícone de `@medusajs/icons`):
  - tabela com data, nome, contato (telefone e e-mail), quantidade e status;
  - filtro por status;
  - detalhe com todos os campos e um select de status;
  - rótulos: Novo, Em contato, Fechado e Perdido.

- [ ] **Step 1: Testes que falham.**
  - **Unitários de `hitRateLimit` (modo em memória):** 5 chamadas → `false`; a 6ª → `true`; outra chave → `false`; depois da janela → `false` (use relógio controlado).
  - **HTTP:**
    - POST válido → 201 e o pedido aparece em `GET /admin/custom-quotes` com status `novo`;
    - honeypot → 201 e nada gravado;
    - `quantity: 0` → 400;
    - `email: "x"` → 400;
    - 6º POST do mesmo IP → 429 com a mensagem exata;
    - `POST /admin/custom-quotes/:id {status:"em_contato"}` → o status muda;
    - status inválido → 400;
    - a rota da loja sem publishable key → 400;
    - a rota do admin sem login → 401.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar no padrão dos módulos `product-specs` e `wholesale`. Gerar a migração com `medusa db:generate customQuote`.
- [ ] **Step 4:** Rodar a suíte do backend, o typecheck (as duas formas), `pnpm --filter @facilecommerce/backend build` e o lint. Conferir a página no navegador com o backend local e o usuário admin do README. Screenshot em `.superpowers/` (fora do Git). Esperado: PASS.
- [ ] **Step 5:** Commit `feat(backend): pedidos de Personalizadas com lista no admin`.

### Task 3: Loja — base: região fixa, grupo de rotas novo, layout, redirects e testes

**Files:**
- Create:
  - `apps/store-yespack/vitest.config.ts`, `apps/store-yespack/src/test/setup.ts`
  - `apps/store-yespack/src/lib/yespack/region.ts`, `apps/store-yespack/src/lib/yespack/redirects.ts`
  - `apps/store-yespack/src/app/(loja)/layout.tsx`
  - `apps/store-yespack/src/modules/yespack/layout/header.tsx`, `apps/store-yespack/src/modules/yespack/layout/footer.tsx`
- Modify:
  - `apps/store-yespack/package.json` (scripts `test`; devDeps `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` e `@vitejs/plugin-react`, nas mesmas versões de `packages/ui`)
  - `apps/store-yespack/src/middleware.ts`, `.github/workflows/ci.yml` (passo `pnpm --filter @facilecommerce/store-yespack test`)
- Delete: `apps/store-yespack/src/app/[countryCode]/(main)/page.tsx` e as páginas `store`, `products`, `categories`, `collections`, `search`, `privacy`, `terms`, `returns`, `shipping`, `contact` e `verify-account` de `[countryCode]/(main)`, com os módulos do starter que só elas usam.
- Keep: `[countryCode]/(checkout)/checkout`, `[countryCode]/(main)/order/**` e `[countryCode]/(main)/account/**`. A Fase 3 refaz essas rotas; elas só saem da navegação. Fica também `[countryCode]/(main)/cart`, até a Task 8 substituir.
- Test: `apps/store-yespack/src/lib/yespack/__tests__/redirects.test.ts`, `apps/store-yespack/src/lib/yespack/__tests__/region.test.ts`

**Interfaces:**
- **`STORE_COUNTRY = "br"`, `STORE_LOCALE = "pt-BR"` e `STORE_CURRENCY = "brl"`** em `region.ts`, mais `getStoreRegion(): Promise<HttpTypes.StoreRegion>`. Ela chama `getRegion(STORE_COUNTRY)` e lança `Error("Região do Brasil não encontrada no Medusa.")` se não achar. As páginas novas usam `getOrSetCart(STORE_COUNTRY)` e `listProducts({ countryCode: STORE_COUNTRY, ... })`; a assinatura das funções de `src/lib/data` não muda.
- **`legacyRedirect(pathname: string): string | null`** em `redirects.ts`. É uma função pura usada pelo middleware, com 308 e a query string preservada.
  - **Regras** (qualquer código de país de 2 letras no primeiro segmento):

    | De | Para |
    |---|---|
    | `/xx` | `/` |
    | `/xx/store` | `/produtos` |
    | `/xx/search` | `/produtos` |
    | `/xx/products/:handle` | `/produto/:handle` |
    | `/xx/categories/...:slug` | `/categoria/:último-slug` |
    | `/xx/collections/:handle` | `/produtos` |
    | `/xx/cart` | `/carrinho` |
    | `/xx/privacy` | `/politicas/privacidade` |
    | `/xx/terms` | `/politicas/condicoes` |
    | `/xx/returns` | `/politicas/trocas` |
    | `/xx/shipping` | `/politicas/entregas` |
    | `/xx/contact` | `/sobre` |

  - Devolve `null` para `/xx/checkout`, `/xx/order/**`, `/xx/account/**`, rotas novas, `/api`, `/_next` e arquivos.
  - O middleware deixa de redirecionar `/` para `/{país}` e só aplica `legacyRedirect`. Para checkout, pedido e conta, continua garantindo o país.
- **Cabeçalho:** logo; links das categorias (vindos de `listCategories`, só as de nível 1); `Atacado` (`/atacado`), escondido com a flag desligada; `Personalizadas` (`/personalizadas`); carrinho com contagem.
  - O carrinho é um link para `/carrinho`, sem painel suspenso, o que resolve a pendência do deslocamento do painel.
  - Usa `Button` e `Badge` do ui. Sem conta, sem país, sem idioma.
- **Rodapé:** categorias, Atacado, Personalizadas, Sobre e as quatro políticas.
- **Flag na loja:** `isWholesaleEnabled(): Promise<boolean>` em `src/lib/yespack/wholesale.ts` (criado aqui, completado na Task 4). Devolve `true` se `GET /store/wholesale/tiers` trouxer ao menos uma faixa.

- [ ] **Step 1: Testes que falham.**
  - `redirects.test.ts`, um caso por linha da tabela acima, incluindo `/dk/store?x=1` → `/produtos?x=1` e `/br/categories/a/b` → `/categoria/b`, e `null` para `/br/checkout`, `/br/order/123/confirmed`, `/br/account`, `/produto/x` e `/`.
  - `region.test.ts`, com `getRegion` mockado: encontra a região → devolve; não encontra → lança a mensagem exata.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/store-yespack test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
  - As páginas que a Task 3 apaga e ainda não têm substituta ficam temporariamente servidas pelo layout novo com um `notFound()`. As Tasks 6 a 9 as preenchem.
  - O cookie `_medusa_cart_id` não muda: o carrinho antigo continua.
- [ ] **Step 4:** Rodar os testes, o typecheck e o lint da loja.
  - Com o backend local e o seed rodando, `pnpm --filter @facilecommerce/store-yespack build` precisa passar.
  - **No navegador:** `/br/products/ficticio-caixa-8x8x3` vira `/produto/ficticio-caixa-8x8x3` (308); `/br/checkout` não redireciona; um carrinho criado antes continua com a contagem no cabeçalho.
  - Screenshots em `.superpowers/`.
- [ ] **Step 5:** Commit `feat(loja): região fixa do Brasil, rotas em português e redirects do starter`.

### Task 4: Loja — dados e regras da Yespack (`src/lib/yespack/`)

**Files:**
- Create:
  - `apps/store-yespack/src/lib/yespack/wholesale.ts`, `specs.ts`, `quantity.ts`, `cart-messages.ts`, `measure.ts`
  - os testes em `apps/store-yespack/src/lib/yespack/__tests__/`

**Interfaces** (funções puras com testes; os fetchers usam o `sdk` e os headers de cache do starter):
- **`getStoreTiers(): Promise<StoreTier[]>`.** Chama `GET /store/wholesale/tiers`. Tipo `StoreTier = { minQuantity: number; maxQuantity: number | null; discountPercent: number }`.
- **`getVariantTiers(variantIds: string[]): Promise<Map<string, WholesaleTier[]>>`.** Quebra os ids em lotes de 100 e chama `GET /store/wholesale/variants?ids=` em paralelo. Converte `{min_quantity, max_quantity, amount}` no `WholesaleTier` do ui (`{minQuantity, maxQuantity, unitAmount}`), ordenado.
- **`getProductSpecs(productId: string): Promise<Map<string, VariantSpecView>>`.** Chama `GET /store/products/:id/specs`.
  - `VariantSpecView = { minQuantity: number; stepQuantity: number; productionDays: number | null; material: string | null; color: string | null; windowType: string | null; grammageGsm: number | null; assembled: Dims | null; shipping: Dims | null }`, com `Dims = { length: number; width: number; height: number }`.
  - Sem spec, usa `minQuantity` 1 e `stepQuantity` 1.
- **`formatMeasure(dims: Dims | null): string | null`** em `measure.ts`. Formato `"15×12×4 cm"`, com vírgula decimal pt-BR (`"15,5×12×4 cm"`).
- **`measureLabel(spec: VariantSpecView): string | null`.** Usa as medidas montadas; se faltarem, as de expedição.
- **`sellableMax(available: number | null, min: number, step: number): number | null`** em `quantity.ts`.
  - `null` = sem limite (`manage_inventory` desligado ou `allow_backorder`).
  - Caso contrário, o maior `min + k·step` ≤ disponível, ou `0` se o disponível for menor que o mínimo.
- **`isSoldOut(available, min, step): boolean`.** É `sellableMax(...) === 0`.
- **`clampQuantity(raw: unknown, opts: { min: number; step: number; max: number | null }): { value: number; adjusted: boolean; reason: "min" | "step" | "max" | null }`.** Usa `normalizeQuantity` do ui e depois o teto. `adjusted` com o motivo serve para avisar o cliente.
- **`droppedCoupons(sent: string[], cart: { promotions?: { code?: string | null }[] }): string[]`** em `cart-messages.ts`. Devolve os códigos enviados que não estão no carrinho, sem diferenciar maiúsculas.
- **`cartErrorMessage(error: unknown): string`.** Devolve a mensagem do servidor quando é uma das duas mensagens de quantidade ou uma mensagem em pt-BR do backend. Para a recusa de estoque do Medusa (`/inventory|stock|estoque/i`), devolve `Não há caixas suficientes em estoque. Disponível: {N}.` quando o número vem na mensagem, e `Não há caixas suficientes em estoque.` quando não vem. O resto vira `Não foi possível atualizar o carrinho. Tente de novo.`
- **`hasWholesale(line: { metadata?: Record<string, unknown> | null }): number | null`.** Lê `metadata.wholesale_tier_min_quantity`.

- [ ] **Step 1: Testes que falham** (um arquivo por módulo):
  - **`sellableMax`:**
    - `(12,10,5)` → 10; `(7,10,5)` → 0; `(100,10,5)` → 100; `(99,10,5)` → 95; `(null,10,5)` → null; `(10,10,5)` → 10.
  - **`clampQuantity`:**
    - `("1.000",{min:10,step:5,max:null})` → `{value:1000, adjusted:false}`;
    - `(3,…)` → `{value:10, reason:"min"}`;
    - `(12,…)` → `{value:15, reason:"step"}`;
    - `(200,{…max:95})` → `{value:95, reason:"max"}`;
    - `("",…)` → `{value:10}`.
  - **`droppedCoupons`:** `(["VERAO10"],{promotions:[]})` → `["VERAO10"]`; `(["verao10"],{promotions:[{code:"VERAO10"}]})` → `[]`.
  - **`cartErrorMessage`:**
    - as duas mensagens exatas passam iguais;
    - `new Error("Variant x does not have the required inventory")` → `Não há caixas suficientes em estoque.`;
    - um erro desconhecido → a mensagem genérica.
  - **`formatMeasure`:** `{15,12,4}` → `"15×12×4 cm"`; `{15.5,12,4}` → `"15,5×12×4 cm"`; `null` → `null`.
  - **`measureLabel`:** sem montada usa a de expedição.
  - **`getVariantTiers`** (fetch mockado): 230 ids → 3 chamadas; a conversão e a ordenação estão certas; com a flag desligada (resposta `[]`), devolve um Map vazio.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes, o typecheck e o lint. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(loja): dados de atacado, especificações e regras de quantidade`.

### Task 5: `packages/ui` — pendências herdadas que as páginas usam

**Files:**
- Modify: `packages/ui/src/components/product-card.tsx`, `quantity-selector.tsx`, `wholesale-progress.tsx`, `sonner.tsx`
- Test: os `*.test.tsx` vizinhos

**Interfaces:**
- **`ProductCard`:**
  - novas props `linkComponent?: React.ElementType` (padrão `"a"`, recebe `href`), `imageComponent?: React.ElementType` (padrão `"img"`) e `soldOut?: boolean`;
  - quando a imagem falha (`onError`), mostra o mesmo placeholder de sem imagem;
  - `soldOut` mostra o `Badge` `Esgotado` e esconde o selo de atacado.
- **`QuantitySelector`:**
  - novas props `max?: number | null` (o `+` desliga no teto, e digitar acima normaliza para o teto) e `pending?: boolean` (desliga os botões e o campo, com `aria-busy`);
  - enquanto `pending`, ignora cliques repetidos.
- **`WholesaleProgress`:** não renderiza nada quando todas as faixas têm o mesmo `unitAmount` ou quando `tiers` está vazio.
- **`Toaster` (sonner):** faz o merge de `style` e `className` recebidos com os do tema, em vez de sobrescrever.

- [ ] **Step 1: Testes que falham.**
  - `ProductCard` com `linkComponent` renderiza o componente passado com `href`;
  - `fireEvent.error(img)` mostra o placeholder;
  - `soldOut` mostra "Esgotado" e não mostra "atacado a partir de";
  - `QuantitySelector` com `max={95}`: o `+` em 95 fica desligado; digitar 200 normaliza para 95; com `pending`, os botões ficam desligados e `onChange` não é chamado;
  - `WholesaleProgress` com faixas de preço igual não renderiza nada;
  - `Toaster` com `className="x"` mantém a classe do tema e acrescenta `x`.
- [ ] **Step 2:** Rodar `pnpm --filter @facilecommerce/ui test`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes, o typecheck e o lint do ui. Esperado: PASS, com os 174 anteriores ainda passando.
- [ ] **Step 5:** Commit `feat(ui): card com Link e esgotado, seletor com teto e pendente, progresso sem faixas iguais`.

### Task 6: Loja — home, `/produtos` e `/categoria/[slug]`

**Files:**
- Create:
  - `apps/store-yespack/src/app/(loja)/page.tsx`, `src/app/(loja)/produtos/page.tsx`, `src/app/(loja)/categoria/[slug]/page.tsx`
  - `src/modules/yespack/catalog/product-grid.tsx`, `src/modules/yespack/catalog/product-card-data.ts`
  - `src/modules/yespack/home/` (destaque, categorias, bloco de atacado, diferenciais)
  - `src/content/diferenciais.ts`
- Test: `src/modules/yespack/catalog/__tests__/product-card-data.test.ts`, `src/modules/yespack/home/__tests__/*.test.tsx`

**Interfaces:**
- **`toCardData(product, tiersByVariant, specsByProduct?): ProductCardData`** em `product-card-data.ts` (pura).
  - Devolve `{ href: "/produto/" + handle, title, imageUrl, imageAlt, subtitle: measureLabel | undefined, price: o menor preço base entre as variantes, wholesaleFromQuantity, wholesaleFromAmount, soldOut }`.
  - `soldOut` = todas as variantes `isSoldOut`.
  - O selo de atacado usa a primeira faixa da variante de menor preço.
- **Home** (Server Component), em ordem:
  1. **Destaque:** `getCollectionByHandle("destaque")`. Título = `collection.title`, com os produtos em `ProductGrid`. Sem coleção ou sem produto, o bloco some.
  2. **Categorias:** `docinhos` e `ovo-de-colher` como cards grandes, `caixas-para-presente` em seguida e as demais menores. Só aparecem as que existem.
  3. **Bloco de atacado:**
     - `getStoreTiers()`. Texto `a partir de {primeira faixa} caixas você paga menos`, a lista dos percentuais com `pode variar por produto` e um link `/atacado`;
     - o exemplo de economia sai da primeira variante do destaque (ou do primeiro produto do catálogo): preço base × mínimo da primeira faixa contra o preço da faixa × a mesma quantidade;
     - sem faixas, o bloco some.
  4. **Diferenciais:** os textos de `src/content/diferenciais.ts`, cada um com `[FICTÍCIO]`.
- **`/produtos`:** grade de todos os produtos publicados, paginada em 24 por página com `?page=`. **`/categoria/[slug]`:** `getCategoryByHandle([slug])`; sem categoria → `notFound()`; título e descrição da categoria mais a grade.
- O `ProductCard` do ui é usado com `linkComponent={Link}` e `imageComponent` como wrapper de `next/image`.

- [ ] **Step 1: Testes que falham.**
  - **`toCardData`:**
    - menor preço entre variantes;
    - `soldOut` quando todas têm disponível < mínimo;
    - sem faixas, sem selo;
    - `subtitle` com a medida montada ou, sem ela, a de expedição.
  - **Componentes da home** (dados mockados):
    - destaque vazio → nada;
    - faixas vazias → sem bloco de atacado;
    - com as faixas `[{50,199,10},{200,null,18}]` aparecem "10%", "18%" e `pode variar por produto`;
    - o exemplo de economia com base 2,50 e faixa 2,25 em 50 caixas mostra a economia de R$ 12,50.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes, o typecheck, o lint e o build (com o backend local).
  - **No navegador, no celular (390×844) e no desktop:** home com destaque, categorias e atacado; `/categoria/docinhos`; `/produtos`.
  - Com a flag desligada (perfil do backend), o bloco de atacado e os selos somem.
  - Screenshots em `.superpowers/`.
- [ ] **Step 5:** Commit `feat(loja): home, catálogo e categorias`.

### Task 7: Loja — página do produto `/produto/[slug]`

**Files:**
- Create:
  - `apps/store-yespack/src/app/(loja)/produto/[slug]/page.tsx`
  - `src/modules/yespack/product/` (`gallery.tsx`, `buy-box.tsx` client, `variant-picker.tsx`, `specs-table.tsx`)
  - `src/modules/yespack/product/buy-state.ts`
- Test: `src/modules/yespack/product/__tests__/buy-state.test.ts`, `src/modules/yespack/product/__tests__/buy-box.test.tsx`

**Interfaces:**
- **Página:** busca o produto pelo `handle` (`listProducts({ queryParams: { handle: slug } })`), `getProductSpecs(product.id)` e `getVariantTiers(variantIds)`, além do disponível por variante (`inventory_quantity`, `manage_inventory` e `allow_backorder` do starter). Sem produto → `notFound()`.
- **`buyState(variant, spec, tiers, quantity): BuyState`** em `buy-state.ts` (pura).
  - Devolve `{ min, step, max: sellableMax, soldOut, activeTier, unitEstimate, totalEstimate }`.
  - `unitEstimate` é o preço da faixa ativa ou o preço base.
- **`BuyBox` (client).** Ordem:
  1. nome, medida e `Price` (por caixa);
  2. `VariantPicker`, quando há mais de uma variante;
  3. `QuantitySelector` com `min`, `step`, `max` e `pending`;
  4. botão `Adicionar ao carrinho` (desligado e com `Esgotado` quando `soldOut`) e o total estimado;
  5. `WholesaleProgress` e `WholesaleTierTable` com `activeQuantity`.
- **Ao trocar de variante:** a quantidade volta ao mínimo da nova variante.
- **Ao normalizar** (`clampQuantity` com `adjusted`), mostra a regra perto do seletor:
  - min/step: a mesma mensagem do servidor;
  - max: `Disponível: {N} caixas.`
- **Ao adicionar:** chama `addToCart({ variantId, quantity, countryCode: STORE_COUNTRY })`.
  - No erro, mostra `cartErrorMessage(e)` no toast e perto do seletor, sem ajustar a quantidade.
  - No sucesso, um toast `Adicionado ao carrinho.` e o cabeçalho atualiza a contagem.
- **`SpecsTable`:**
  - **Linhas:** `Medidas da caixa montada`, `Medidas para envio`, `Material`, `Gramatura` (`{n} g/m²`), `Cor`, `Visor`, `Prazo de produção` (`{n} dias úteis`), `Pedido mínimo` (`{n} caixas`) e `Vendido em múltiplos de` (`{n} caixas`).
  - Linha sem valor não aparece.
  - Os valores são os resolvidos da variante escolhida.

- [ ] **Step 1: Testes que falham.**
  - **`buyState`:**
    - disponível 12, min 10, step 5 → `max` 10, `soldOut` false;
    - disponível 7 → `soldOut` true;
    - quantidade 50 com faixa `{50,199,2.25}` → `unitEstimate` 2.25 e `totalEstimate` 112.5.
  - **`BuyBox`** (`addToCart` mockado):
    - começa no mínimo (10);
    - digitar "12" mostra `Este produto é vendido em múltiplos de 5 caixas.` e fica em 15;
    - `addToCart` rejeitando com a mensagem de mínimo mostra a mensagem;
    - `soldOut` desliga o botão e mostra `Esgotado`;
    - trocar a variante volta ao mínimo dela;
    - sem faixas não há tabela nem barra.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Fotos com `next/image`, e o placeholder do ui quando não há foto.
- [ ] **Step 4:** Rodar os testes, o typecheck, o lint e o build.
  - **No navegador (celular e desktop):**
    - produto com uma variante;
    - erro de múltiplo;
    - adicionar 50 caixas e ver a faixa ativa;
    - variante com estoque zerado pelo admin aparece como `Esgotado`;
    - flag desligada sem tabela.
  - Screenshots.
- [ ] **Step 5:** Commit `feat(loja): página do produto com atacado, estoque e especificações`.

### Task 8: Loja — carrinho `/carrinho`

**Files:**
- Create: `apps/store-yespack/src/app/(loja)/carrinho/page.tsx`, `src/modules/yespack/cart/` (`cart-line.tsx` client, `coupon-form.tsx` client, `cart-totals.tsx`)
- Delete: `src/app/[countryCode]/(main)/cart/` e os módulos do starter usados só por ele, menos o que o checkout usa.
- Test: `src/modules/yespack/cart/__tests__/cart-line.test.tsx`, `coupon-form.test.tsx`

**Interfaces:**
- **Página:** `retrieveCart()`. Sem carrinho ou sem itens: `Seu carrinho está vazio.` e um link `Ver produtos` (`/produtos`). Busca as specs e as faixas das variantes do carrinho.
- **`CartLine`:**
  - mostra foto, nome, variante, medida, `QuantitySelector` (min, step, max e `pending` durante a atualização), o preço unitário cobrado (`item.unit_price`), o `Badge` `atacado` quando `hasWholesale(item)`, o `WholesaleProgress` e o total da linha (`item.total`);
  - tem o botão `Remover`, sempre ativo;
  - ao mudar a quantidade, chama `updateLineItem`; no erro, mostra `cartErrorMessage` e volta ao valor anterior.
- **`CouponForm`:** chama `applyPromotions([...códigos atuais, novo])`. Depois, se `droppedCoupons([novo], cart)` não estiver vazio, mostra `cupom não se aplica a itens em atacado`. Remover um cupom chama `removeDiscount`.
- **`CartTotals`:** subtotal, descontos, `frete calculado na próxima etapa` e o botão `Finalizar compra` → `/br/checkout?step=address`.

- [ ] **Step 1: Testes que falham.**
  - **`CartLine`:**
    - com `metadata.wholesale_tier_min_quantity: 50`, mostra `atacado`;
    - sem ele, não mostra;
    - `updateLineItem` rejeitando com a mensagem de múltiplo mostra a mensagem e volta ao valor anterior;
    - durante a atualização, o seletor fica `pending`;
    - `Remover` chama `deleteLineItem`.
  - **`CouponForm`:**
    - `applyPromotions` resolvendo com um carrinho sem o código mostra `cupom não se aplica a itens em atacado`;
    - com o código presente, não mostra.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes, o typecheck, o lint e o build.
  - **No navegador:**
    - carrinho com 10 e depois 100 caixas (selo `atacado`, preço da faixa);
    - cupom de 10% criado no admin aplicado com 10 caixas (desconto) e com 100 (aviso);
    - remover a linha;
    - `Finalizar compra` abre o checkout atual.
  - Screenshots.
- [ ] **Step 5:** Commit `feat(loja): carrinho com atacado, cupom e regras de quantidade`.

### Task 9: Loja — Atacado, Personalizadas, Sobre e Políticas

**Files:**
- Create:
  - `apps/store-yespack/src/app/(loja)/atacado/page.tsx`, `personalizadas/page.tsx`, `sobre/page.tsx`, `politicas/[slug]/page.tsx`
  - `src/modules/yespack/quote/quote-form.tsx` (client), `src/lib/yespack/quote.ts` (server action)
  - `src/content/sobre.ts`, `src/content/politicas.ts`
- Test: `src/modules/yespack/quote/__tests__/quote-form.test.tsx`, `src/lib/yespack/__tests__/quote.test.ts`

**Interfaces:**
- **`/atacado`:**
  - com faixas, mostra os percentuais de `getStoreTiers()` com `pode variar por produto`, o exemplo de economia (a mesma regra da home; reaproveitar o componente da Task 6) e as condições:
    - mínimo e múltiplo por produto;
    - preço por caixa;
    - `Atacado e promoção não se somam: vale o menor preço.`;
    - `Cupons não se aplicam a itens em atacado.`
  - sem faixas: `No momento não há condições de atacado.`;
  - nos dois casos, o botão `Pedir orçamento` → `/personalizadas`.
- **`submitQuote(input: QuoteInput): Promise<{ ok: true } | { ok: false; message: string; fieldErrors?: Record<string, string> }>`** em `quote.ts` (server action).
  - Faz `POST /store/custom-quotes` com a publishable key e repassa o IP do cliente (`x-forwarded-for`).
  - Converte 400 em `fieldErrors` e 429 na mensagem do servidor. Qualquer outro erro vira `Não foi possível enviar agora. Tente de novo.`
- **`QuoteForm`:**
  - **Campos e rótulos** (exatos da spec):
    - `Nome*`, `Telefone / WhatsApp*`, `E-mail*`, `Empresa / confeitaria`;
    - `Para que é a caixa?` (Docinhos, Ovo de colher, Presente, Outro);
    - `Medida aproximada` (placeholder `ex.: 15×12×4 cm`), `Quantidade*`;
    - `Com sua marca?` (Sim/Não), `Prazo desejado`, `Mensagem`.
  - O honeypot `website` fica escondido de quem vê e fora da navegação por teclado (`tabIndex=-1`, `aria-hidden`, `autoComplete="off"`).
  - O botão `Enviar pedido`.
  - **No sucesso**, o formulário é trocado por `Recebemos seu pedido. Entraremos em contato em breve.`
  - **Validação no cliente** com as mesmas regras do zod da Task 2, mostrada no campo.
- **`/sobre` e `/politicas/[slug]`:** os textos vêm de `src/content/*.ts`, todos com `[FICTÍCIO]` no título. Slug desconhecido → `notFound()`.
  - **Títulos:**
    - `privacidade`: `Política de privacidade`
    - `entregas`: `Entregas`
    - `trocas`: `Trocas e devoluções`
    - `condicoes`: `Condições de venda`

- [ ] **Step 1: Testes que falham.**
  - **`QuoteForm`** (`submitQuote` mockado):
    - sem nome, não envia e mostra o erro no campo;
    - quantidade 0, mostra erro;
    - sucesso mostra a mensagem exata;
    - `{ok:false, message:"Muitos envios..."}` mostra a mensagem;
    - o honeypot não é focável.
  - **`submitQuote`** (fetch mockado): 201 → `{ok:true}`; 429 → a mensagem do servidor; 400 → `fieldErrors`; 500 → a mensagem genérica.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar os testes, o typecheck, o lint e o build.
  - **No navegador:**
    - enviar um pedido e vê-lo na página Personalizadas do admin (Task 2);
    - `/atacado` com a flag ligada e desligada;
    - as quatro políticas e `/politicas/x` → 404.
  - Screenshots.
- [ ] **Step 5:** Commit `feat(loja): atacado, personalizadas, sobre e políticas`.

### Task 10: Limpeza do starter, documentação e conferência final

**Files:**
- Delete:
  - `apps/store-yespack/src/app/ucp/`, `src/app/buy/`, `src/app/llms.txt`, `src/lib/ucp/`, `src/lib/data/adyen.ts`, `src/lib/data/onboarding.ts`, `src/lib/data/locale-actions.ts`, `src/lib/data/locales.ts`, `src/lib/search-client.ts`
  - `src/modules/layout/components/country-select`, `language-select`, `search`
  - todo módulo de `src/modules/*` que não for mais importado
  - as dependências que ficarem sem uso: `@adyen/adyen-web`, `instantsearch.js`, `react-instantsearch`, `@medusajs/instantsearch-adapter` e `react-country-flag`; `@headlessui/react` e `@medusajs/ui-preset` só se o checkout não usar mais
- Keep: tudo o que o checkout (`[countryCode]/(checkout)`) e `order/**` importam.
- Modify: `apps/store-yespack/README.md` ou a seção da loja no `README.md` da raiz (rotas, região fixa, como rodar os testes), `docs/architecture.md` (a loja e as Personalizadas), `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md` (marcar "Feito: parte 2" e riscar as pendências herdadas resolvidas)
- Test: os existentes

- [ ] **Step 1:**
  - Listar com `grep` o que cada pasta candidata importa e quem a importa.
  - Apagar só o que nenhuma rota viva usa.
  - O sitemap e o robots do starter continuam e passam a listar as rotas novas. A versão completa de SEO é da parte 3.
- [ ] **Step 2:** Rodar `pnpm install`, os testes da loja e do ui, a suíte do backend, `pnpm lint`, `pnpm typecheck` (backend também sem `.medusa/types`) e o build da loja com o backend local. Esperado: PASS, com os avisos de lint do starter reduzidos.
- [ ] **Step 3: No navegador, percorrer o aceite da Fase 2 no celular:**
  1. abrir a home;
  2. entrar em Docinhos;
  3. abrir um produto;
  4. escolher 50 caixas e ver o preço da faixa;
  5. adicionar;
  6. no carrinho, subir para 100;
  7. tentar 12 e ver a regra;
  8. abrir o checkout atual.

  Também: alterar o preço no navegador (DevTools) não muda o preço do carrinho.
  Screenshots.
- [ ] **Step 4:** Commit `chore(loja): remove o que sobrou do starter e documenta a loja`.
