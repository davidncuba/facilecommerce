# Fase 2c — Busca, filtros, SEO e conferência de Cor/Visor — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** busca em português com tolerância a erro, filtros com contagem (categoria, medida, material, cor, visor) e ordenação em `/produtos` e `/categoria/[slug]`, SEO completo da loja, e valores de Cor/Visor das opções de variante presos às listas de Atributos.

**Architecture:**
- **Backend:**
  - O índice de busca `product` (`apps/backend/src/search/product.ts`, motor `search-postgres`) ganha os dados técnicos resolvidos e passa a usar português.
  - Gravar a ficha técnica emite o evento próprio `product-spec.updated`, que reindexa o produto. Um job agendado reindexa tudo a cada hora.
  - Hooks dos workflows de produto e de opção conferem Cor/Visor contra os Atributos. Um subscriber copia o Atributo da opção para a ficha da variante.
- **Loja:** uma camada `src/lib/yespack/search/` (funções puras + uma chamada ao `POST /store/search` em lote) alimenta as páginas de catálogo. Do índice vêm só os ids, a ordem e as contagens. Os cards continuam sendo montados como na 2b.
- **SEO:** metadata, canonical, JSON-LD, sitemap, robots e `next/image` ficam na loja.

**Tech Stack:** Medusa 2.25.5 (módulo Search + provider `@medusajs/medusa/search-postgres`, workflows, hooks, subscribers, scheduled jobs, admin SDK). Next.js 16.5.1 App Router, React 19.3.1, Tailwind 4, `@facilecommerce/ui`. Testes: Jest (unit e `medusaIntegrationTestRunner`) no backend; Vitest + Testing Library na loja. Navegador com o skill `playwright-cli`.

**Spec:** `docs/superpowers/specs/2026-12-29-fase-2c-busca-filtros-seo-design.md` (aprovado em 2026-12-29). Complementares: `docs/contratos/produto-especificacoes.md` e o spec da 2b.

## Global Constraints

- **Herdadas da 2b, todas valem:**
  - pt-BR, região fixa no Brasil, sem país na URL;
  - catálogo com revalidação de 300 s (`CATALOG_REVALIDATE_SECONDS`), estoque sem cache;
  - sem WhatsApp, páginas de conta escondidas;
  - erros esperados com `console.warn(msg, error)`, os outros com `console.error`.
- **Motor de busca:** módulo Search do Medusa com o provider `search-postgres` (`engine: "native"`). Nada de Meilisearch, Algolia ou serviço novo.
- **Multi-loja:** nada da Yespack em código de plataforma. A língua vem de `profile.locale`, e os títulos das opções de Atributo vêm do perfil da loja (`stores/<slug>/profile.json`).
- **Parâmetros de URL (exatos):** `q`, `categoria`, `medida`, `material`, `cor`, `visor`, `ordem` e `page`. `ordem` ∈ `relevancia | menor-preco | maior-preco | novidades`. Vários valores repetem o parâmetro. Os valores são slugs de Atributo, slug de categoria e chave de medida (`8x8x3`, `15.5x12x4`).
- **Regra dos filtros:** dentro de um grupo vale "ou", entre grupos vale "e". Um produto casa quando alguma variante casa.
- **Contagens:** cada grupo é contado ignorando a própria escolha e aplicando as dos outros. Um valor com zero some, a menos que esteja escolhido.
- **Mensagens fixas:**
  - `Nenhum produto encontrado`
  - `Limpar filtros`
  - `Ver todos os produtos`
  - `A busca está indisponível agora`
  - `Filtrar` (com o número de filtros escolhidos entre parênteses quando > 0)
  - `Ver {N} produtos`
  - `A cor "{valor}" não está na lista de Atributos. Cadastre em Atributos ou escolha um valor da lista.` (e o equivalente `O visor "{valor}" …`)
- **JSON-LD:** nunca `aggregateRating` nem `review`. O preço e a disponibilidade batem com a página.
- **Commits:** terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não fazer push.
- **Segurança e ambiente:**
  - não ler, `cat` nem imprimir `.env*`;
  - não usar credenciais AWS do FacilWork;
  - não mexer em containers `facilwork-*`;
  - Redis do projeto na 6380, loja na 8100.
- **Typecheck do backend:** rodar também com `apps/backend/.medusa/types` movido para fora (e restaurado depois). O CI não tem esses tipos.

## Review Focus

1. **Texto com acento, plural ou erro** ("caixas", "Ovo de colher", "brigadero", "kraft"): a busca acha o mesmo que "caixa", "ovo de colher", "brigadeiro" e "Kraft". Teste na Task 1.
2. **Parâmetros de URL lixo ou desconhecidos** (`?cor=nao-existe`, `?ordem=xyz`, `?page=-1`, `?medida=abc`, `?q=` só com espaços, parâmetro repetido 50 vezes): a página não quebra. Valor desconhecido é ignorado, ordem inválida vira o padrão e `q` vazio é "sem busca". Teste na Task 5.
3. **Ficha técnica gravada no admin:** o produto aparece no filtro novo sem esperar o job de hora em hora. Teste na Task 2.
4. **Produto em rascunho ou de outro canal:** não aparece na busca nem nas contagens. Teste na Task 2.
5. **Valor de Cor que difere só em maiúscula ou acento** ("kraft", "Kráft"): é aceito e gravado como o rótulo da lista. Um valor fora da lista é recusado em todas as rotas do admin que mudam opções, sem gravar nada. Teste na Task 3.

---

### Task 1: Backend — busca em português

**Files:**
- Create: `apps/backend/src/lib/search/language.ts`
- Create: a migração `apps/backend/src/modules/product-specs/migrations/Migration<timestamp>_search_text_config.ts`
- Modify: `apps/backend/src/lib/config/modules.ts` (registrar `Modules.SEARCH` com o provider postgres e a língua)
- Test: `apps/backend/src/lib/__tests__/search-language.unit.spec.ts`, `apps/backend/src/lib/config/__tests__/modules.unit.spec.ts`, `apps/backend/integration-tests/http/search-api.spec.ts` (novo)

**Interfaces:**
- Produces:
  - `searchLanguage(locale: string): "portuguese" | "english"`: `pt*` → `portuguese`; qualquer outro → `english`.
  - `buildModules(env)` passa a incluir, com e sem Redis, `{ resolve: "@medusajs/medusa/search", options: { providers: [{ resolve: "@medusajs/medusa/search-postgres", id: "postgres", options: { engine: "native", language } }] } }`, com `language = searchLanguage(loadStoreProfile(env.storeProfilePath).locale)`.

- [ ] **Step 1: Testes que falham:**
  - `searchLanguage("pt-BR") === "portuguese"`, `searchLanguage("pt") === "portuguese"`, `searchLanguage("en-GB") === "english"`.
  - O teste de `modules` confere a entrada do Search com `language: "portuguese"` para o perfil da Yespack, com e sem Redis.
- [ ] **Step 2: Rodar** `pnpm --filter backend test:unit`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `searchLanguage` e a entrada em `buildModules`.
- [ ] **Step 4: Migração do texto em português.**
  - Num bloco `DO $$ … $$` idempotente, igual ao da migração do provider (`Migration20260807120000` do `@medusajs/search-postgres`): `CREATE EXTENSION IF NOT EXISTS unaccent`, e então `CREATE TEXT SEARCH CONFIGURATION medusa_search_portuguese (COPY = portuguese)` com `ALTER … ALTER MAPPING FOR hword, hword_part, word WITH unaccent, portuguese_stem`.
  - Sem `unaccent`: cria a cópia de `portuguese` sem o mapeamento e emite `RAISE NOTICE`.
  - Conferir que ela roda antes da construção do índice no `db:migrate` de um banco novo (a suíte de integração parte de um banco vazio). Se não rodar antes, mover a criação para onde rode, e anotar onde ficou.
- [ ] **Step 5: Teste de integração `search-api.spec.ts` ("busca em português").**
  - Criar produtos publicados no canal da loja: "Caixa para Ovo de Colher" e "Caixa Brigadeiro 4 doces".
  - Fazer `POST /store/search` com a chave publicável e `{ entity: "product", filters: { q } }`:
    - `q = "caixas"` traz os dois;
    - `q = "ovo de colher"` traz o primeiro;
    - `q = "brigadero"` traz o segundo;
    - `q = "colhér"` traz o primeiro.
  - Se o índice for preenchido de forma assíncrona, esperar com um helper que tenta de novo por até 10 s.
- [ ] **Step 6: Rodar** `pnpm --filter backend test:unit` e `pnpm --filter backend test:integration:http -- search-api`. Esperado: PASS.
- [ ] **Step 7: Commit** `feat(busca): índice de produtos em português`.

### Task 2: Backend — dados técnicos no índice e reindexação

**Files:**
- Create: `apps/backend/src/search/helpers/spec-facets.ts`, `apps/backend/src/jobs/reindex-products.ts`
- Modify:
  - `apps/backend/src/search/product.ts`: campos, graph fields, eventos;
  - `apps/backend/src/search/helpers/resolve-product-ids.ts`: o evento novo;
  - `apps/backend/src/workflows/product-specs/upsert-product-specs.ts`: emitir o evento;
  - `apps/backend/src/workflows/product-specs/attribute-values.ts`: emitir o evento para os produtos que usam o Atributo alterado.
- Test: `apps/backend/src/lib/__tests__/spec-facets.unit.spec.ts`, `apps/backend/integration-tests/http/search-api.spec.ts`

**Interfaces:**
- Consumes: `resolveVariantSpec`, `toSpecFields` e `AttrRef` (`src/lib/product-specs/resolve.ts`).
- Produces:
  - Campos do índice `material`, `color`, `window_type` e `size`: `search.keyword().array().filterable().facetable().retrievable()`. Os valores de `material`, `color` e `window_type` são **slugs** de Atributo. O valor de `size` é a chave `C x L x A` em cm com ponto decimal e sem zeros à direita (`"8x8x3"`, `"15.5x12x4"`).
  - Campo `spec_labels`: `search.text().searchable({ weight: 2 })`, com os rótulos de material, cor e visor separados por espaço, para a busca por texto.
  - `toSpecFacets(row: { product_spec?: SpecRecord | null; variants?: { variant_spec?: SpecRecord | null }[] | null }): { material: string[]; color: string[]; window_type: string[]; size: string[]; spec_labels: string }`. Resolve cada variante com `resolveVariantSpec`, tira as repetições e ignora Atributos com `status: "review"`. `size` só entra quando as três medidas existem.
  - Evento `product-spec.updated` com payload `{ id: <product_id> }` (um ou lista), emitido por `emitEventStep` no fim de `upsertProductSpecsWorkflow` e pelo workflow de alteração de Atributo, com os ids dos produtos que usam o Atributo (por ficha do produto ou da variante).
  - Job `reindex-products`: `config = { name: "reindex-products", schedule: "0 * * * *" }`. Chama `searchModule.reindex(...)` só do índice `product` (ver o tipo `ReindexInput` em `@medusajs/types/dist/search/service.d.ts`).

- [ ] **Step 1: Testes unitários de `toSpecFacets` que falham:**
  - O produto tem material Kraft. A variante A herda; a variante B tem material Duplex e cor Branco. → `material: ["kraft","duplex"]`, `color: ["branco"]`.
  - Medidas 15,5 × 12 × 4 → `size: ["15.5x12x4"]`. Medidas 8 × 8 × 3 em duas variantes → `["8x8x3"]` (sem repetir). Uma variante sem altura → fora de `size`.
  - Um Atributo com `status: "review"` → fora das listas e de `spec_labels`.
  - Sem ficha nenhuma → todas as listas vazias e `spec_labels: ""`.
- [ ] **Step 2: Rodar** `pnpm --filter backend test:unit`. Esperado: FAIL.
- [ ] **Step 3: Implementar `toSpecFacets`, os campos e os graph fields.**
  - Graph fields: `product_spec.*`, `product_spec.material.*` (e cor e visor), `variants.variant_spec.*` e os Atributos dela, com o mesmo molde de `specFields` em `src/lib/product-specs/load.ts`.
  - Juntar o resultado em `toDocument`.
- [ ] **Step 4: Implementar o evento e a reindexação.**
  - Incluir `product-spec.updated` em `PRODUCT_EVENTS`.
  - Em `resolveProductIds`, o caso `product-spec` devolve os ids do payload.
  - Escrever o job.
- [ ] **Step 5: Testes de integração em `search-api.spec.ts` ("filtros e contagens"):**
  - Três produtos publicados:
    - P1: Kraft, Branco, 8×8×3;
    - P2: Duplex, com visor, 15,5×12×4;
    - P3: Kraft, com visor.
  - Mais um P4 em rascunho com Kraft e um P5 Kraft só em outro canal.
  - `filters: { material: { $in: ["kraft"] } }` → P1 e P3. P4 e P5 nunca aparecem.
  - `material: { $in: ["kraft","duplex"] }, window_type: { $in: ["com-visor"] }` → P2 e P3.
  - O facet `material` com o filtro `window_type` → `kraft: 1, duplex: 1`.
  - Gravar pelo `POST /admin/products/:id/specs` a cor "Preto" em P2 → em até 10 s, `color: { $in: ["preto"] }` traz P2 (sem rodar o job).
  - Renomear o Atributo "Branco" para "Branco neve" → em até 10 s, a busca por texto "neve" traz P1 (o `spec_labels` foi reindexado), e `color: { $in: ["branco-neve"] }` traz P1 (o slug é derivado do rótulo, regra da 2a).
  - O job: chamar a função do job diretamente e conferir que termina sem erro e que o índice continua com os 3 produtos.
- [ ] **Step 6: Rodar** os testes unitários e `test:integration:http -- search-api`. Rodar também `-- product-specs-api` para ver que nada regrediu. Esperado: PASS.
- [ ] **Step 7: Commit** `feat(busca): dados técnicos no índice e reindexação ao gravar a ficha`.

### Task 3: Backend — conferência de Cor/Visor e cópia para a ficha da variante

**Files:**
- Create:
  - `apps/backend/src/lib/product-specs/attribute-options.ts`: funções puras;
  - `apps/backend/src/workflows/hooks/validate-attribute-options.ts`;
  - `apps/backend/src/subscribers/sync-option-attributes.ts`;
  - `apps/backend/src/workflows/product-specs/sync-option-attributes.ts`.
- Modify:
  - `apps/backend/src/lib/store-profile.ts`: o campo novo;
  - `stores/yespack/profile.json` e `apps/backend/integration-tests/fixtures/profile-wholesale-off.json`;
  - `apps/backend/src/workflows/product-specs/steps/plan-product-specs.ts`: recusar cor/visor diferente da opção.
- Test: `apps/backend/src/lib/__tests__/attribute-options.unit.spec.ts`, `apps/backend/src/lib/__tests__/store-profile.unit.spec.ts`, `apps/backend/integration-tests/http/attribute-options.spec.ts` (novo)

**Interfaces:**
- Produces:
  - Perfil: `attributeOptions?: { color?: string; window_type?: string }` (opcional; ausente = sem conferência). Yespack: `{ "color": "Cor", "window_type": "Visor" }`.
  - `normalizeLabel(value: string): string`: sem acento, minúsculo, espaços colapsados (reusar `slugifyAttribute` se servir).
  - `attributeKindForOption(title: string, map: StoreProfile["attributeOptions"]): "color" | "window_type" | null`, comparando com `normalizeLabel`.
  - `canonicalValue(value: string, active: { label: string }[]): string | null`: o rótulo da lista igual a `value` por `normalizeLabel`, ou `null`.
  - `attributeOptionError(kind: "color" | "window_type", value: string): string`: as mensagens exatas das Global Constraints ("A cor …" / "O visor …").
  - Workflow `syncOptionAttributesWorkflow({ product_id })`: para cada variante com valor numa opção de Atributo, grava `color_id` / `window_type_id` da ficha da variante pelo `upsertProductSpecsWorkflow` (o evento `product-spec.updated` sai por lá).

- [ ] **Step 1: Testes unitários que falham:**
  - `attributeKindForOption("cor", map) === "color"`, `("VISOR", map) === "window_type"`, `("Tamanho", map) === null`; com `map` indefinido → `null`.
  - `canonicalValue("kráft", [{ label: "Kraft" }]) === "Kraft"`, `canonicalValue("Azul", …) === null`.
  - `attributeOptionError("color", "Azul petróleo")` é igual à mensagem exata.
  - O perfil aceita `attributeOptions` e continua aceitando o perfil sem ele.
- [ ] **Step 2: Rodar** `pnpm --filter backend test:unit`. Esperado: FAIL.
- [ ] **Step 3: Implementar as funções e o campo do perfil.**
- [ ] **Step 4: Implementar os hooks em `validate-attribute-options.ts`:** `createProductOptionsWorkflow.hooks.productOptionsCreated`, `updateProductOptionsWorkflow.hooks.productOptionsUpdated`, `createProductsWorkflow.hooks.productsCreated` e `updateProductsWorkflow.hooks.productsUpdated`.
  - Cada hook lê pelo `query.graph` as opções gravadas (título e valores) e, para cada opção de Atributo, os Atributos `active` daquele tipo.
  - Um valor sem `canonicalValue` lança `MedusaError(INVALID_DATA, attributeOptionError(...))`, e o workflow desfaz a gravação.
  - Um valor que só difere do rótulo é trocado pelo rótulo com `updateProductOptionValues` do módulo Product.
  - Confirmar que nenhum desses hooks já tem handler no projeto (cada hook aceita um só).
- [ ] **Step 5: Cobrir as rotas.** Para cada rota do admin que cria ou altera opções ou valores, há um caso em `attribute-options.spec.ts` que manda um valor fora da lista, espera 400 com a mensagem e confere que nada foi gravado:
  - `POST /admin/product-options` e `POST /admin/product-options/:id`;
  - as rotas de `/admin/product-options/:id/values`;
  - `POST /admin/products` com opções inline;
  - `POST /admin/products/:id`;
  - `POST /admin/products/:id/options`;
  - `POST /admin/products/:id/options/batch`;
  - `POST /admin/products/batch`.

  Uma rota que passe sem nenhum dos hooks recebe um middleware de validação no `middlewares.ts`, chamando as mesmas funções. Anotar no relatório quais rotas precisaram disso. A importação CSV fica fora, e isso vai anotado no roadmap.
- [ ] **Step 6: Cópia para a ficha (subscriber).**
  - `sync-option-attributes.ts` escuta `product.created`, `product.updated`, `product-variant.created`, `product-variant.updated` e `product-option-value.updated`, e roda `syncOptionAttributesWorkflow` para os produtos atingidos.
  - Em `plan-product-specs.ts`: quando a variante tem opção de Atributo, um `color_id` / `window_type_id` diferente do Atributo da opção é recusado com `MedusaError(INVALID_DATA, "A cor desta variante vem da opção Cor. Altere a opção do produto.")` (e `"O visor desta variante vem da opção Visor. Altere a opção do produto."`). Usar o título do perfil na mensagem.
- [ ] **Step 7: Testes de integração em `attribute-options.spec.ts`:**
  - Criar com a opção Cor `["kráft", "Branco"]` → 200, e os valores gravados ficam `["Kraft", "Branco"]`.
  - Criar com `"Azul petróleo"` → 400 com a mensagem exata, e nenhum produto é criado.
  - A opção "Tamanho" aceita qualquer valor.
  - Com o perfil sem `attributeOptions` (fixture), "Azul" é aceito.
  - Depois de criar o produto com a opção Cor "Branco", em até 10 s `GET /admin/products/:id/specs` mostra `color` Branco na variante.
  - `POST /admin/products/:id/specs` com outra cor nessa variante → 400 com a mensagem da opção.
  - Uma variante sem opção Cor continua editável.
- [ ] **Step 8: Rodar** os testes unitários e `test:integration:http` inteiro. Esperado: PASS.
- [ ] **Step 9: Commit** `feat(atributos): cor e visor das opções presos às listas de Atributos`.

### Task 4: Backend + admin — Atributo renomeado ou em uso, e o widget das opções

**Files:**
- Modify:
  - `apps/backend/src/workflows/product-specs/attribute-values.ts`: renomear em cascata; recusar `review`/excluir em uso;
  - `apps/backend/src/api/admin/attribute-values/[id]/route.ts`: 409 com a lista também no `POST`;
  - `apps/backend/src/admin/routes/attribute-values/page.tsx`: mostrar a lista do 409.
- Create: `apps/backend/src/admin/widgets/product-attribute-options-widget.tsx`, `apps/backend/src/api/admin/products/[id]/attribute-options/route.ts`
- Modify: `apps/backend/src/admin/components/spec-form.tsx` (cor/visor só leitura quando vêm da opção)
- Test: `apps/backend/integration-tests/http/product-specs-api.spec.ts`, `apps/backend/integration-tests/http/attribute-options.spec.ts`

**Interfaces:**
- Consumes: as funções da Task 3 e o evento `product-spec.updated` da Task 2.
- Produces:
  - `GET /admin/products/:id/attribute-options` → `{ options: { option_id: string; title: string; kind: "color" | "window_type"; values: { id: string; value: string; valid: boolean }[] }[]; choices: Record<"color" | "window_type", { id: string; label: string }[]>; locked_variants: Record<string, ("color" | "window_type")[]> }`. `locked_variants` diz quais campos da ficha de cada variante vêm da opção. É o que `spec-form` usa para travar o campo.
  - `POST /admin/products/:id/attribute-options` com o corpo `{ value_id: string; label: string }`: troca o valor da opção pelo rótulo da lista, validado.
  - A recusa de `review`/exclusão em uso devolve 409 com `{ type: "conflict", message: "O valor está em uso e não pode ser {desativado|excluído}. Troque nestes produtos antes: {títulos separados por vírgula}.", products: { id: string; title: string }[] }`.

- [ ] **Step 1: Testes de integração que falham:**
  - Renomear "Branco" para "Branco neve" → os valores "Branco" das opções Cor passam a "Branco neve", e em até 10 s o produto é achado com `color: { $in: ["branco-neve"] }`.
  - Mudar para `review` um Atributo usado por uma opção ou ficha → 409 com `products` listando o produto.
  - Excluir um usado só por opção → 409 com a lista.
  - Sem uso → 200.
  - `GET /admin/products/:id/attribute-options` de um produto com um valor gravado antes (inserido direto pelo módulo, sem os hooks) fora da lista → `valid: false`.
  - O `POST` troca pelo rótulo → `valid: true`, e a ficha da variante é atualizada.
- [ ] **Step 2: Rodar.** Esperado: FAIL.
- [ ] **Step 3: Implementar o renomear em cascata** (o slug continua derivado do rótulo, regra da 2a: um link antigo com o slug velho só perde aquele valor, que a Task 5 descarta como desconhecido) num só workflow: atualizar o Atributo, atualizar os valores de opção com o rótulo antigo (comparado por `normalizeLabel`) e emitir `product-spec.updated` para os produtos atingidos. Compensação: voltar o rótulo e os valores.
- [ ] **Step 4: Implementar as recusas de `review` e exclusão** (estender a conferência de uso que já existe em `deleteAttributeValueStep` para opções e para a mudança de status), e a rota do widget.
- [ ] **Step 5: Admin.**
  - Widget na zona `product.details.after`, abaixo do de ficha técnica.
  - Ele mostra cada opção Cor/Visor com os valores e, ao lado de um `valid: false`, o aviso `Fora da lista de Atributos` e um seletor com os rótulos ativos (botão "Trocar").
  - `spec-form` mostra os campos travados como só leitura, com a dica `Vem da opção {título}`.
  - A página Atributos mostra a mensagem do 409 com a lista de produtos.
- [ ] **Step 6: Rodar** `test:integration:http` inteiro e `pnpm --filter backend build` (compila o admin). Esperado: PASS.
- [ ] **Step 7: No navegador (admin, `playwright-cli`):**
  - trocar um valor inválido pelo widget;
  - tentar desativar um Atributo em uso e ver a lista;
  - screenshots.
- [ ] **Step 8: Commit** `feat(atributos): renomear em cascata, recusa de uso e widget das opções`.

### Task 5: Loja — camada de busca (`src/lib/yespack/search/`)

**Files:**
- Create:
  - `apps/store-yespack/src/lib/yespack/search/params.ts`: ler e escrever a URL;
  - `apps/store-yespack/src/lib/yespack/search/query.ts`: monta as consultas;
  - `apps/store-yespack/src/lib/yespack/search/client.ts`: `server-only`, faz a chamada;
  - `apps/store-yespack/src/lib/yespack/search/size.ts`.
- Test: `apps/store-yespack/src/lib/yespack/search/__tests__/*.test.ts`

**Interfaces:**
- Produces:
  - `type CatalogFilters = { q: string | null; categoria: string[]; medida: string[]; material: string[]; cor: string[]; visor: string[]; ordem: "relevancia" | "menor-preco" | "maior-preco" | "novidades"; page: number }`.
  - `parseCatalogParams(sp: Record<string, string | string[] | undefined>): CatalogFilters`:
    - `q` aparado, vazio → `null`;
    - cada lista sem repetição, no máximo 20 valores, cada valor `^[a-z0-9.-]{1,64}$` (outros descartados);
    - `medida` só no formato `^\d+(\.\d+)?x\d+(\.\d+)?x\d+(\.\d+)?$`;
    - `ordem` inválida → `relevancia` com `q`, `novidades` sem `q`;
    - `page` como o `parsePage` da 2b.
  - `catalogHref(basePath: string, filters: CatalogFilters, change: Partial<CatalogFilters>): string`: URL com os parâmetros na ordem das Global Constraints e sem os vazios ou padrão. Mudar qualquer filtro volta para `page` 1.
  - `activeFilterCount(f: CatalogFilters): number`: valores escolhidos em categoria, medida, material, cor e visor.
  - `sizeLabel(key: string): string`: `"15.5x12x4"` → `"15,5×12×4 cm"`, com `formatMeasure` de `@lib/yespack/measure`. É o mesmo formato do card. O exemplo do spec com espaços (`8 × 8 × 3 cm`) cede ao formato que a loja já usa.
  - `sizeVolume(key: string): number`, para ordenar.
  - `buildSearchQueries(f: CatalogFilters, scope: { categoryName?: string }): StoreSearchQuery[]`:
    - a primeira consulta é a principal (hits + total, `take` = `PAGE_SIZE` 24, `skip` pela página, `fields: ["id"]`, ordem);
    - depois vem uma consulta de contagem (`take: 0`) por grupo **com escolha**, sem o filtro do próprio grupo e com os facets daquele grupo;
    - os grupos sem escolha usam os facets da principal;
    - ordem: `menor-preco` → `min_price_brl ASC`, `maior-preco` → `max_price_brl DESC`, `novidades` → `created_at DESC`, `relevancia` → sem `order`;
    - `categoria` filtra o campo `category` do índice pelo **nome**: a página traduz slug → nome com a lista de categorias; `scope.categoryName` fixa a categoria da página `/categoria/[slug]`;
    - `material`, `cor` e `visor` filtram `material`, `color` e `window_type` com `$in`;
    - `medida` filtra `size`.
  - `searchCatalog(f: CatalogFilters, scope): Promise<{ ok: true; ids: string[]; total: number; facets: Record<"category" | "size" | "material" | "color" | "window_type", { value: string; count: number }[]> } | { ok: false }>`:
    - um único `sdk.client.fetch("/store/search", { method: "POST", body: { queries } })` com revalidate de 300 s;
    - um erro vira `{ ok: false }` com `console.error`.
  - `facetOptions(facets, filters, labels)`: para cada grupo, `{ value, label, count, selected }`. Tira os de contagem zero que não estão escolhidos. Medida ordenada por `sizeVolume`, os outros por rótulo. Os rótulos vêm dos Atributos (`labels: Record<slug, label>`), e um valor sem rótulo conhecido usa o próprio slug.
  - `getAttributeLabels(): Promise<Record<"material" | "color" | "window_type", Record<string, string>>>`. Precisa de uma rota da loja com os Atributos ativos: se não existir, criar `GET /store/attribute-values` (só `active`, campos `kind`, `slug` e `label`) no backend, com o teste de integração, e anotar no relatório.

- [ ] **Step 1: Testes que falham:** um caso por regra de `parseCatalogParams` (incluindo o item 2 do Review Focus: `?cor=` com 50 valores, `?medida=abc`, `?ordem=xyz`, `?page=-1`, `?q=%20%20`), mais:
  - `catalogHref` (ordem dos parâmetros, `page` zerada ao mudar filtro, sem padrões);
  - `sizeLabel("15.5x12x4") === "15,5×12×4 cm"`;
  - `buildSearchQueries` com `material=[kraft]` e `cor=[branco]` → 3 consultas, e a de contagem de material não tem filtro de material;
  - `facetOptions` (zero escondido, escolhido mantido, medida por volume);
  - `searchCatalog` com `fetch` rejeitado → `{ ok: false }`.
- [ ] **Step 2: Rodar** `pnpm --filter store-yespack exec vitest run src/lib/yespack/search`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Conferir os nomes exatos dos campos de facet e de hits da resposta contra o backend local e escrever um tipo para eles em `client.ts`.
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit** `feat(loja): camada de busca e filtros`.

### Task 6: Loja — páginas de catálogo com busca, filtros e ordenação, e a busca no cabeçalho

**Files:**
- Create:
  - `apps/store-yespack/src/modules/yespack/catalog/filters-panel.tsx`: desktop e conteúdo do painel;
  - `apps/store-yespack/src/modules/yespack/catalog/filters-sheet.tsx`: celular;
  - `apps/store-yespack/src/modules/yespack/catalog/active-filters.tsx`: chips;
  - `apps/store-yespack/src/modules/yespack/catalog/sort-select.tsx`;
  - `apps/store-yespack/src/modules/yespack/layout/header-search.tsx`.
- Modify:
  - `apps/store-yespack/src/modules/yespack/catalog/catalog-page.ts`: nova `loadFilteredCatalog`; a `loadCatalogPage` fica como fallback;
  - `apps/store-yespack/src/modules/yespack/catalog/catalog-view.tsx`;
  - `apps/store-yespack/src/modules/yespack/catalog/pagination.tsx`: preservar os filtros;
  - `src/app/(loja)/produtos/page.tsx`, `src/app/(loja)/categoria/[slug]/page.tsx`;
  - `apps/store-yespack/src/modules/yespack/layout/header.tsx`.
- Test: `apps/store-yespack/src/modules/yespack/catalog/__tests__/*.test.tsx`, `apps/store-yespack/src/modules/yespack/layout/__tests__/header-search.test.tsx`

**Interfaces:**
- Consumes: tudo da Task 5; `loadCardData` e `CARD_PRODUCT_FIELDS` (2b).
- Produces: `loadFilteredCatalog(f: CatalogFilters, scope: { categoryName?: string; categoryId?: string }): Promise<{ kind: "search"; catalog: CatalogPage; total: number; facets: FacetGroups } | { kind: "fallback"; catalog: CatalogPage }>`.
  - Com `ok: true`, os cards vêm de `listProducts` com `id: ids` e `CARD_PRODUCT_FIELDS`, reordenados na ordem de `ids`, e depois `loadCardData`.
  - Com `ok: false`, devolve `kind: "fallback"` com `loadCatalogPage(page, categoryId)`.

- [ ] **Step 1: Testes que falham (Testing Library):**
  - O painel mostra os grupos com "Kraft (7)", e marcar um valor gera o link com `material=kraft`.
  - Os chips mostram o rótulo e o X remove só aquele valor. `Limpar filtros` volta ao `basePath` (mantendo `q`).
  - O botão `Filtrar (2)` com 2 escolhidos abre o painel, que tem `Ver {N} produtos`.
  - Sem resultado: `Nenhum produto encontrado`, `Limpar filtros` e `Ver todos os produtos`.
  - `kind: "fallback"`: a grade aparece com o aviso `A busca está indisponível agora`, sem o painel.
  - Ordenação: a opção `Relevância` só aparece com `q`.
  - `header-search`: enviar "ovo" navega para `/produtos?q=ovo`, e enviar vazio não navega.
  - A paginação preserva os filtros.
- [ ] **Step 2: Rodar.** Esperado: FAIL.
- [ ] **Step 3: Implementar.**
  - Os filtros são links (`<Link>` com `catalogHref`) para funcionar sem JS e ser Server Component onde der. O painel do celular e o seletor de ordem são Client Components que navegam com `router.push`.
  - Na categoria não aparece o grupo Categoria.
  - O título de `/produtos` com `q` é `Resultados para "{q}"`.
  - `h1` único por página.
  - Usar os componentes de `packages/ui` (Sheet ou Dialog, Checkbox, Button, Badge, Select). Se faltar algum, adicionar com o skill `shadcn` no `packages/ui`.
- [ ] **Step 4: Rodar** os testes da loja, `pnpm lint` e `pnpm typecheck`. Esperado: PASS.
- [ ] **Step 5: No navegador (celular 390 px e desktop, backend local com o seed demo):**
  - buscar "caixas" no cabeçalho;
  - filtrar Kraft e depois Com visor;
  - ver as contagens;
  - remover um chip;
  - ordenar por menor preço;
  - abrir `/categoria/<slug>` com filtro;
  - abrir `?cor=nao-existe&ordem=xyz` sem erro;
  - screenshots.
- [ ] **Step 6: Commit** `feat(loja): busca, filtros e ordenação no catálogo`.

### Task 7: Loja — SEO e imagens

**Files:**
- Create: `apps/store-yespack/src/lib/yespack/seo/json-ld.ts` (funções puras), `apps/store-yespack/src/lib/yespack/seo/json-ld-script.tsx`
- Modify:
  - `src/app/(loja)/layout.tsx`: `title.template`;
  - as páginas de `(loja)`: canonical e descriptions;
  - `src/app/(loja)/produtos/page.tsx`: `noindex` com parâmetros;
  - `src/app/(loja)/produto/[slug]/page.tsx`: JSON-LD e OG;
  - `src/app/(loja)/categoria/[slug]/page.tsx` e `src/app/(loja)/page.tsx`;
  - `src/app/sitemap.ts`, `src/app/robots.ts`;
  - `apps/store-yespack/next.config.js`;
  - `apps/store-yespack/.env.template`;
  - `apps/store-yespack/check-env-variables.js`, se o padrão dele pedir.
- Test: `apps/store-yespack/src/lib/yespack/seo/__tests__/json-ld.test.ts`, os testes das páginas existentes

**Interfaces:**
- Produces:
  - `productJsonLd(input: { name: string; description?: string | null; images: string[]; url: string; sku?: string | null; brand: string; prices: number[]; currency: "BRL"; inStock: boolean }): object`: `@type: Product` com `offers` `AggregateOffer` (`lowPrice`, `highPrice`, `offerCount`, `priceCurrency`, `availability` `https://schema.org/InStock|OutOfStock`). Sem `aggregateRating` nem `review`.
  - `breadcrumbJsonLd(items: { name: string; url: string }[]): object`.
  - `organizationJsonLd(...)` e `websiteJsonLd(origin)`, com `SearchAction` e `target: "{origin}/produtos?q={search_term_string}"`.
  - `<JsonLd data={...} />`: `<script type="application/ld+json">` com `JSON.stringify` escapando `<` como `\u003c`.
  - Variável `NEXT_PUBLIC_IMAGE_HOSTS` (lista de origens `https://host[/caminho]` separadas por vírgula), lida pelo `next.config.js` para `remotePatterns`, além do `localhost` de desenvolvimento.

- [ ] **Step 1: Testes que falham:**
  - `productJsonLd` com preços `[12.9, 9.5]` → `lowPrice 9.5`, `highPrice 12.9`, `offerCount 2`, e nenhum campo `aggregateRating` nem `review` (procurar no `JSON.stringify` inteiro).
  - Sem estoque → `OutOfStock`.
  - `<JsonLd>` escapa `</script>`.
  - Os metadados de `/produtos?cor=x` têm `robots: { index: false, follow: true }` e canonical `/produtos`. `/produtos?page=2` é indexável com canonical `/produtos?page=2`.
  - O `sitemap` não lista produto em rascunho nem categoria inativa (com o `sdk` mockado).
  - O `robots` bloqueia `/produtos?*q=`.
- [ ] **Step 2: Rodar.** Esperado: FAIL.
- [ ] **Step 3: Implementar.**
  - `title.template` = `"%s | {storeName}"`. O nome vem de uma constante da loja ao lado de `region-constants`, igual ao `storeName` do perfil.
  - Os preços do JSON-LD são os unitários das variantes (sem atacado) que a página já calcula, e `inStock` é o mesmo estoque que decide o `Esgotado`.
  - OG e Twitter usam a primeira imagem do produto.
  - Página do produto: `productJsonLd` + `breadcrumbJsonLd` (Início › primeira categoria › produto). Categoria: `breadcrumbJsonLd` (Início › categoria). Home: `organizationJsonLd` (nome, logo `/icon.svg`, URL) + `websiteJsonLd`.
  - Tirar `images.unoptimized: true`. `sizes` na grade (`(min-width: 1024px) 25vw, 50vw`) e na galeria. `priority` só na primeira foto do produto.
  - Conferir no build se as imagens do seed abrem.
- [ ] **Step 4: Rodar** os testes da loja, `pnpm lint`, `pnpm typecheck` e o build da loja contra o backend local. Esperado: PASS.
- [ ] **Step 5: No navegador:**
  - ver o `<head>` de um produto, de uma categoria e de `/produtos?cor=x`;
  - validar o JSON-LD do produto colando no validador local (`schema-dts` ou só o formato) e conferir que o preço bate com a página;
  - screenshots.
- [ ] **Step 6: Commit** `feat(loja): SEO (canonical, JSON-LD, sitemap, robots) e imagens otimizadas`.

### Task 8: Documentação e conferência final

**Files:**
- Modify:
  - `docs/contratos/produto-especificacoes.md`: opções de Atributo, cópia para a ficha, evento;
  - `docs/architecture.md`: busca;
  - `README.md` ou `apps/store-yespack/README.md`: parâmetros da URL, `NEXT_PUBLIC_IMAGE_HOSTS`, como reindexar;
  - `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`:
    - "Feito: parte 3";
    - riscar o item "Decidido … fazer na parte 3" e o JSON-LD herdado;
    - anotar a importação CSV sem conferência de Cor/Visor e as rotas que precisaram de middleware (Task 3).
- Test: os existentes

- [ ] **Step 1:** Rodar tudo:
  - `pnpm install`;
  - testes da loja e do ui;
  - backend unit, `test:integration:http` e `test:integration:modules`;
  - `pnpm lint`;
  - `pnpm typecheck` (backend também sem `.medusa/types`);
  - build da loja com o backend local.

  Esperado: PASS.
- [ ] **Step 2: No navegador, no celular, o aceite:**
  1. buscar "ovo de colher";
  2. filtrar por medida;
  3. abrir o produto;
  4. adicionar 50;
  5. voltar ao catálogo com os filtros mantidos.

  Screenshots.
- [ ] **Step 3: Commit** `docs: busca, filtros, SEO e atributos das opções (Fase 2c)`.
