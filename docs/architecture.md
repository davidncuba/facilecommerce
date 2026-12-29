# Arquitetura e decisões

Resumo do design completo em [`superpowers/specs/2026-12-28-plataforma-ecommerce-design.md`](superpowers/specs/2026-12-28-plataforma-ecommerce-design.md). Aqui ficam o desenho geral e o que foi decidido na Fase 1.

## Resumo do design

- **Plataforma multi-loja.** A Yespack é a primeira loja; uma loja no Reino Unido é a segunda prevista.
- **Um código de backend, uma instância Medusa e um banco por loja.** Isolamento de dados, admin, clientes e pagamentos, com infraestrutura compartilhada. Sem fork por loja: o que é específico vira módulo ou flag.
- **Um frontend por loja** (`apps/store-<slug>`), cada um um projeto na Vercel. `packages/ui` traz componentes, temas e manuais de marca; `packages/storefront-core` ainda não existe.
- **Regras no backend.** Preço, desconto, estoque e frete nunca são decididos pelo navegador.
- **Integrações por configuração.** Yespack: Mercado Pago, Melhor Envio, FacilWork (ERP), Amazon SES. Loja UK: Stripe e agregador de frete britânico (a decidir).
- **Atacado** usa o preço por faixa de quantidade nativo do Medusa, por variante.
- **Infra alvo (Fase 5):** AWS `us-east-1` (EC2, RDS PostgreSQL, S3, SES) via AWS CDK; frontends na Vercel; admin atrás de Cloudflare Access.

Fases: 1 base, 2 catálogo e UX, 3 checkout e logística, 4 FacilWork, 5 infra e procedimento de nova loja, 6 lançamento, 7 loja UK.

## Decisões da Fase 1

| Decisão | Motivo / efeito |
|---|---|
| Base: `medusajs/dtc-starter` fixado no commit `2d111f3` (Medusa 2.25.5, Next.js 16.5.1) | Ponto de partida reprodutível; atualizações são manuais e revisadas. |
| Perfil de loja (`stores/<slug>/profile.json`) + ambiente validado (`apps/backend/src/lib/config/env.ts`) | O backend não sobe sem configuração válida; chaves desconhecidas no perfil são erro. Com `NODE_ENV=production`, recusa segredos fracos ou de exemplo, CORS `*` e falta de `REDIS_URL`. |
| `STORE_SLUG` precisa ser igual ao `slug` do perfil | O backend e os scripts recusam subir com o perfil de outra loja. |
| `seed:demo` recusa `NODE_ENV=production` | Produtos fictícios publicados nunca entram em produção. |
| Seed idempotente e auto-reparável (`src/lib/seed/`) | Pode rodar várias vezes; recria estoque e vínculo de canal que faltarem. Entidades existentes são achadas pelo nome. |
| TypeScript `strict`; o `typecheck` do backend roda duas vezes | `src/admin` é empacotado pelo Vite (ESNext, resolução "bundler", DOM) e tem `tsconfig.json` próprio; o principal (Node16) o exclui. |
| Módulos Redis condicionais (`src/lib/config/modules.ts`) | Com `REDIS_URL`: event bus, workflow engine, locking e cache em Redis. Sem: versões em memória. |
| Redis local na porta **6380** | A 6379 costuma estar ocupada. |
| Testes usam módulos em memória e não usam `.env.test` | `integration-tests/test-env.js` (jest `setupFiles`) define os padrões e força `REDIS_URL=" "`, para não dividir o Redis com o `pnpm dev`. |
| Moeda do índice de busca vem do perfil | Trocar a moeda muda o schema do índice: rodar `medusa db:migrate`. |
| Sem opções de frete no seed | Entram na Fase 3, com o Melhor Envio. |

## Dados de produto e atacado (Fase 2, parte 1)

Campos, tipos e rotas: [`contratos/produto-especificacoes.md`](contratos/produto-especificacoes.md). Caminhos relativos a `apps/backend/src`.

| Módulo | Modelos | Ligação |
|---|---|---|
| `productSpecs` (`modules/product-specs`) | `attribute_value`, `product_spec`, `variant_spec` | links com `product` e `product_variant` (`links/`), com exclusão em cascata |
| `wholesale` (`modules/wholesale`) | `wholesale_tier`, `wholesale_override` | link somente leitura por `variant_id`; a sobrescrita de variante excluída é apagada no próximo salvamento |

Peso e medidas de expedição são campos nativos da variante. Os preços de faixa são preços nativos do Medusa com `min_quantity`/`max_quantity`; o módulo `wholesale` só guarda as regras.

Fluxos:

- **Dados técnicos:** `upsertProductSpecsWorkflow` valida a entrada inteira (inclusive a regra do múltiplo sobre os valores herdados) antes de gravar. A herança é resolvida na leitura (`lib/product-specs/resolve.ts`).
- **Recálculo de atacado:** `recalculateWholesalePricesWorkflow` trava por variante, compara as faixas gravadas com as calculadas e troca só o que mudou. É chamado por `saveWholesaleTiersWorkflow` (todas as variantes), pelos workflows de sobrescrita e pelo subscriber de `product-variant.created`/`updated` (3 tentativas). Grava pelo módulo de pricing, que não emite esses eventos.
- **Carrinho** (`workflows/hooks/validate-cart-quantity.ts`): mínimo e múltiplo sobre o total da variante, ao criar o carrinho, adicionar, alterar e concluir.
- **Promoções** (`workflows/hooks/wholesale-promotions.ts`): entre price list e faixa, o Medusa cobra o menor; linha cobrada em preço de faixa não recebe desconto do módulo Promotion e leva `metadata.wholesale_tier_min_quantity`.

Com `features.wholesale = false`, o recálculo só remove preços de faixa, a loja recebe faixas vazias, nenhuma linha do carrinho é marcada como atacado (o cupom vale) e as gravações de atacado no admin respondem 409. Como o perfil só muda com deploy ou reinício, o módulo `wholesale` roda o recálculo completo em toda subida (`__hooks.onApplicationStart`, `lib/wholesale/recalculate-on-boot.ts`, 3 tentativas, falha só vai para o log): desligar o atacado apaga as faixas gravadas e religá-lo as recria.

## Loja e Personalizadas (Fase 2, parte 2)

Plano: [`superpowers/plans/2026-12-29-fase-2b-paginas-loja.md`](superpowers/plans/2026-12-29-fase-2b-paginas-loja.md).

**Loja** (`apps/store-yespack/src`):

| Onde | O quê |
|---|---|
| `app/(loja)/` | rotas em português, sem país na URL: `/`, `/produtos`, `/categoria/[slug]`, `/produto/[slug]`, `/carrinho`, `/atacado`, `/personalizadas`, `/sobre`, `/politicas/[slug]` |
| `app/[countryCode]/` | checkout, pedido e conta do starter, em `/br/...` até a Fase 3 |
| `modules/yespack/` | telas da loja (home, catálogo, produto, carrinho, atacado, orçamento, institucional, cabeçalho e rodapé), com os componentes de `packages/ui` |
| `lib/yespack/` | região fixa (`region-constants.ts`), leitura de faixas e especificações, regras de quantidade e estoque, mensagens do carrinho, envio do orçamento, redirects |
| `content/` | textos `[FICTÍCIO]` de Sobre, Políticas e diferenciais |

- **Região fixa:** Brasil, `pt-BR`, BRL. O `middleware.ts` responde com 308 aos endereços antigos do starter (`/br/store`, `/br/products/...`, `/br/cart`, `/cart`...) e põe `/br` na frente de checkout, pedido e conta.
- **Preço:** o servidor decide. A página do produto mostra uma estimativa pela faixa; o carrinho mostra o que o Medusa cobrou. Mínimo, múltiplo e estoque limitam o seletor, e as mensagens de quantidade são as do backend.
- **Cache:** leituras de catálogo, atacado e especificações revalidam em 5 minutos (`lib/yespack/cache.ts`).
- **Atacado desligado** (`features.wholesale = false`): as faixas vêm vazias e a loja não mostra nada de atacado; `/atacado` só oferece o orçamento.
- **Removido do starter:** UCP (`/ucp`, `/.well-known/ucp`), `/buy`, `/llms.txt`, as rotas `cart/add` e `cart/resume` (só os agentes da UCP usavam), Adyen, busca (InstantSearch), seletores de país e idioma do cabeçalho e o aviso de onboarding. O checkout continua com Stripe e pagamento manual.

**Personalizadas** (módulo `customQuote`, `apps/backend/src/modules/custom-quote`):

- Modelo `custom_quote`: nome, telefone, e-mail, empresa, finalidade, medida aproximada, quantidade, com marca, data desejada, mensagem e status (`novo`, `em_contato`, `fechado`, `perdido`). Validação em `validation.ts`; gravação por workflows (`workflows/custom-quote`).
- `POST /store/custom-quotes`: a loja envia pelo servidor (server action em `lib/yespack/quote.ts`) e repassa o IP do cliente em `x-forwarded-for`. Limite de 5 envios por IP a cada 10 minutos (`lib/rate-limit.ts`), no Redis do projeto quando há `REDIS_URL` e em memória quando não há; se o Redis falhar, o envio passa. Campo isca (`website`) preenchido responde sucesso sem gravar.
- Admin: página **Personalizadas** (`admin/routes/custom-quotes`) lista os pedidos e troca o status (`GET /admin/custom-quotes`, `POST /admin/custom-quotes/:id`).

## Marcas (`packages/ui`)

Duas marcas: Yespack e MakeCub (loja UK, ainda sem frontend). Os componentes são os mesmos; cada marca tem:

| Onde | O quê |
|---|---|
| `packages/ui/tokens/<marca>.json` | cores, fontes, raio, sombras e pares de contraste; `build:themes` gera `src/themes/<marca>.css` |
| `packages/ui/scripts/brands/<marca>.ts` | desenho do logo e destino das exportações; registrar em `build-brand-assets.ts` (`build:brand`) |
| `packages/ui/manual/<marca>/` | textos e exemplos do manual, com `manual.css` próprio; registrar em `build-manual.tsx` (`build:manual`) |
| `docs/brand/<marca>/` | `README.md`, `manual.html` gerado, `logo/` e, enquanto não houver loja, `app/` com favicon e ícones |

- Incluir a marca nas listas dos testes `tokens`, `contrast`, `brand-assets` e `manual`.
- Só a escala `neutral` é obrigatória. `green` e `blue` são mapeadas em `base.css`; as demais levam o mapeamento no próprio tema.
- Textos e leitura de números dos componentes seguem o `locale` (`src/lib/labels.ts`): inglês para `en*`, português nos demais.

## Desvios do starter

- `apps/storefront` renomeado para `apps/store-yespack`; pacotes `@facilecommerce/*`.
- Seed original (região europeia) substituído pelo seed por perfil: Brasil, BRL, `pt-BR`, catálogo fictício marcado `[FICTÍCIO]`.
- Workflow `update.yaml` (auto-atualização do starter) removido.
- Lint: três regras rebaixadas para aviso em `src/lib/data/cart.ts`, que já chega com erros do starter, até ser corrigido.

## CI

`.github/workflows/ci.yml`, um job: lint, typecheck, testes unitários e de integração HTTP, build do backend e build da loja. O `next build` exige a API no ar, então o job migra e popula um banco descartável, sobe o backend e lê a chave publicável com `src/scripts/print-publishable-key.ts`. `pnpm audit` roda sem bloquear. Não há deploy.
