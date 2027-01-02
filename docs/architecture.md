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
| Sem frete real no seed | Entrou na [Fase 3c](#frete-pelo-melhor-envio-fase-3-parte-3), com o Melhor Envio. |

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
| `app/(loja)/` | rotas em português, sem país na URL: `/`, `/produtos`, `/categoria/[slug]`, `/produto/[slug]`, `/carrinho`, `/checkout`, `/pedido/[id]/confirmado`, `/atacado`, `/personalizadas`, `/sobre`, `/politicas/[slug]` |
| `modules/yespack/` | telas da loja (home, catálogo, produto, carrinho, checkout, pedido, atacado, orçamento, institucional, cabeçalho e rodapé), com os componentes de `packages/ui` |
| `lib/yespack/` | região fixa (`region-constants.ts`), leitura de faixas e especificações, regras de quantidade e estoque, mensagens do carrinho, envio do orçamento, redirects |
| `content/` | textos `[FICTÍCIO]` de Sobre, Políticas e diferenciais |

- **Região fixa:** Brasil, `pt-BR`, BRL. O `middleware.ts` responde com 308 aos endereços antigos do starter (`/br/store`, `/br/products/...`, `/br/cart`, `/cart`, checkout, pedido e conta).
- **Preço:** o servidor decide. A página do produto mostra uma estimativa pela faixa; o carrinho mostra o que o Medusa cobrou. Mínimo, múltiplo e estoque limitam o seletor, e as mensagens de quantidade são as do backend.
- **Cache:** leituras de catálogo, atacado e especificações revalidam em 5 minutos (`lib/yespack/cache.ts`).
- **Atacado desligado** (`features.wholesale = false`): as faixas vêm vazias e a loja não mostra nada de atacado; `/atacado` só oferece o orçamento.
- **Removido do starter:** UCP (`/ucp`, `/.well-known/ucp`), `/buy`, `/llms.txt`, as rotas `cart/add` e `cart/resume` (só os agentes da UCP usavam), Adyen, busca (InstantSearch), seletores de país e idioma do cabeçalho e o aviso de onboarding. O checkout, o pedido e a conta saíram na Fase 3a.

**Personalizadas** (módulo `customQuote`, `apps/backend/src/modules/custom-quote`):

- Modelo `custom_quote`: nome, telefone, e-mail, empresa, finalidade, medida aproximada, quantidade, com marca, data desejada, mensagem e status (`novo`, `em_contato`, `fechado`, `perdido`). Validação em `validation.ts`; gravação por workflows (`workflows/custom-quote`).
- `POST /store/custom-quotes`: a loja envia pelo servidor (server action em `lib/yespack/quote.ts`) e repassa o IP do cliente em `x-forwarded-for`. Limite de 5 envios por IP a cada 10 minutos (`lib/rate-limit.ts`), no Redis do projeto quando há `REDIS_URL` e em memória quando não há; se o Redis falhar, o envio passa. Campo isca (`website`) preenchido responde sucesso sem gravar.
- Admin: página **Personalizadas** (`admin/routes/custom-quotes`) lista os pedidos e troca o status (`GET /admin/custom-quotes`, `POST /admin/custom-quotes/:id`).

## Busca, filtros, SEO e Cor/Visor (Fase 2, parte 3)

Spec: [`superpowers/specs/2026-12-29-fase-2c-busca-filtros-seo-design.md`](superpowers/specs/2026-12-29-fase-2c-busca-filtros-seo-design.md). Plano: [`superpowers/plans/2026-12-29-fase-2c-busca-filtros-seo.md`](superpowers/plans/2026-12-29-fase-2c-busca-filtros-seo.md).

**Busca** (backend, caminhos relativos a `apps/backend/src`):

- Módulo Search do Medusa com o provider `search-postgres` (`engine: "native"`), no Postgres que já existe. Rota `POST /store/search` (só publicados do canal da chave).
- A língua vem de `profile.locale` (`lib/search/language.ts`: `pt*` → `portuguese`, o resto → `english`). A configuração de texto `medusa_search_portuguese` (`unaccent` + `portuguese_stem`) é criada pela nossa migração `modules/product-specs/migrations/Migration20261229130000_search_text_config.ts`.
- Tolerância a erro de digitação só quando o pedido manda `search_options.typo_tolerance: true` (a loja manda em toda consulta com `q`).
- Índice `product` (`search/product.ts`): além dos campos do starter, `material`, `color` e `window_type` (slugs de Atributo), `size` (`8x8x3`, cm), `spec_labels` (rótulos, para o texto) e `category_ids`. O nome da categoria (`category`) também é texto buscado; a loja filtra e conta a categoria pelo id (`category_ids`), porque duas categorias podem ter o mesmo nome. Vale o dado de cada variante, ou o do produto; Atributo a revisar fica fora.
- Atualização: eventos do catálogo e `product-spec.updated` (ficha ou Atributo). Price lists não emitem evento: o job `jobs/reindex-products.ts` reconstrói o índice de hora em hora.
- **Depois do deploy desta parte num banco que já existe, reindexe o `product`** (Settings > Search no admin). A língua não entra no hash da definição do índice: sem reindexar, os documentos antigos podem ficar em inglês até o job seguinte (até 1 hora).

**Cor e Visor:** as opções de variante com os títulos de `profile.attributeOptions` só aceitam rótulos ativos das listas de Atributos, e o valor é copiado para a ficha da variante. Regras e rotas no [contrato](contratos/produto-especificacoes.md#opções-cor-e-visor).

**Loja** (`apps/store-yespack/src`):

- `lib/yespack/search/`: parâmetros da URL (`q`, `categoria`, `medida`, `material`, `cor`, `visor`, `ordem`, `page`), consulta ao índice e contagens. Valor desconhecido é descartado. Dentro de um grupo vale "ou", entre grupos "e"; cada grupo é contado sem a própria escolha (uma consulta a mais por grupo escolhido).
- Do índice vêm ids, ordem e contagens; os cards são montados como antes. Se a busca ou as listas falham, a página mostra o catálogo sem filtros com o aviso "A busca está indisponível agora".
- SEO: `title`, description e canonical por página; catálogo com busca, filtro ou ordem leva `noindex, follow`; JSON-LD (`Product`/`AggregateOffer`, `BreadcrumbList`, `Organization`, `WebSite` com `SearchAction`), sem avaliações; `sitemap.ts` e `robots.ts`.
- Imagens otimizadas pelo `next/image` (`image-hosts.js`): as fotos `/static/**` da origem exata do backend (`NEXT_PUBLIC_MEDUSA_BACKEND_URL`) e as origens de `NEXT_PUBLIC_IMAGE_HOSTS`. `dangerouslyAllowLocalIP` só liga quando a URL do backend é local, então **a URL do backend em produção nunca pode ser local**.

## Checkout de visitante (Fase 3, parte 1)

Spec: [`superpowers/specs/2026-12-29-fase-3a-checkout-design.md`](superpowers/specs/2026-12-29-fase-3a-checkout-design.md). Plano: [`superpowers/plans/2026-12-29-fase-3a-checkout.md`](superpowers/plans/2026-12-29-fase-3a-checkout.md). Contrato do pedido: [`contratos/pedido-comprador.md`](contratos/pedido-comprador.md).

| Decisão | Efeito |
|---|---|
| Fluxo padrão do carrinho do Medusa (e-mail, endereços, entrega, sessão de pagamento, concluir), sem rota própria de conclusão | A 3b troca o provider de pagamento e a 3c o de frete sem refazer telas. |
| Comprador em `cart.metadata.buyer`; o core copia para `order.metadata` | Sem módulo. A Store API não devolve o metadata do pedido: o FacilWork lê pela Admin API. Em `order.placed`, o subscriber `scrub-cart-buyer` deixa no carrinho só `{ type, document_end }`, porque a Store API serve o carrinho concluído; a página de confirmação lê essa dica no servidor e só entrega o documento mascarado. |
| Comprador e telefone conferidos no hook `completeCartWorkflow.hooks.validate` (`workflows/hooks/validate-cart-quantity.ts`, `lib/checkout/`) | Vale também para quem chama a API direto. O endereço só é conferido pela loja. |
| Validadores de CPF/CNPJ repetidos na loja e no backend, com os mesmos vetores de teste | A loja não importa do backend. CNPJ alfanumérico aceito. |
| CEP por `GET /store/cep/:cep`, rota de plataforma (`lib/cep/lookup.ts`): ViaCEP, depois BrasilAPI | Sem CORS no navegador; 3 s por serviço, cache de 24 h na memória, 30 consultas por IP a cada 10 minutos (a loja repassa `x-forwarded-for`). |
| Entrega provisória de preço fixo até a 3c | Substituída pelo [frete do Melhor Envio](#frete-pelo-melhor-envio-fase-3-parte-3); o seed apaga a opção antiga. |
| Telas de checkout, pedido e conta do starter removidas, com `@medusajs/ui` e `@medusajs/ui-preset` na loja | A loja usa só `@facilecommerce/ui`. |

## Pagamento pelo Mercado Pago (Fase 3, parte 2)

Spec: [`superpowers/specs/2026-12-29-fase-3b-mercadopago-design.md`](superpowers/specs/2026-12-29-fase-3b-mercadopago-design.md). Plano: [`superpowers/plans/2026-12-29-fase-3b-mercadopago.md`](superpowers/plans/2026-12-29-fase-3b-mercadopago.md). Como ligar o sandbox: [`operacao/mercadopago-sandbox.md`](operacao/mercadopago-sandbox.md). Caminhos relativos a `apps/backend/src`.

| Onde | O quê |
|---|---|
| `modules/mercadopago-payment` | provider `pp_mercadopago_mercadopago` (API de Orders, Checkout Pro); só registrado com o token configurado |
| `lib/mercadopago/reconcile.ts` | consulta a Order na API do MP e, se paga, conclui o carrinho, sob uma trava por carrinho |
| `subscribers/mercadopago-webhook.ts` | `/hooks/payment/mercadopago_mercadopago`: confere a assinatura e reconcilia |
| `jobs/reconcile-mercadopago.ts` | a cada 2 min: webhook que não chegou, Order paga cuja sessão o core apagou, captura que falhou, pagamentos sem pedido. `MERCADOPAGO_RECONCILE_JOB=off` o desliga (testes) |
| `api/store/mercadopago/carts/[id]/sync` | a página `/checkout/retorno` da loja pergunta se o carrinho virou pedido (20 por minuto por IP) |
| `modules/payment-incidents` | `unplaced_payment` ("Pagamentos sem pedido"), `backorder_hold` e `mercadopago_order_ref` (toda Order que entrou numa sessão, lida pelo job por 48 h) |

| Decisão | Efeito |
|---|---|
| Só a reconciliação cria o pedido (`getWebhookActionAndData` devolve `not_supported`) | Marcas, pagamento em dobro e divergência num só lugar; a compensação do core não estorna quando a conclusão falha. |
| A captura é registrada no Medusa depois do pedido criado | Cancelar o pedido no admin estorna pelo `refundPayment`, o único lugar que devolve dinheiro. |
| Pagou, vira pedido | Sem estoque, total diferente ou segundo pagamento geram marca, nunca estorno automático. |
| Sem estoque, `allow_backorder` é ligado só durante a conclusão | A vitrine continua parando de vender sem estoque; o job desliga o que ficar ligado. |
| Reembolso no painel do MP e contestação viram marca | Um refund no Medusa chamaria o MP de novo. |
| `pp_system_default` sai da região só em produção | Em desenvolvimento e teste ele fica ligado; a loja oferece apenas o Mercado Pago. |

## Frete pelo Melhor Envio (Fase 3, parte 3)

Spec: [`superpowers/specs/2026-12-30-fase-3c-melhor-envio-design.md`](superpowers/specs/2026-12-30-fase-3c-melhor-envio-design.md). Contrato do pedido: [`contratos/frete.md`](contratos/frete.md). Caminhos relativos a `apps/backend/src`.

| Onde | O quê |
|---|---|
| `modules/melhorenvio-fulfillment` | provider de preço calculado, uma opção de entrega por serviço do perfil; só registrado com o token configurado |
| `lib/melhorenvio` | cliente do cálculo (tempo-limite de 8 s) e cache de 10 minutos, em memória |
| `lib/shipping` | volumes (até 30 kg), frete grátis e o contexto de cotação do carrinho |
| `workflows/hooks/freight-context.ts` | leva esse contexto ao provider |
| `workflows/freight/sync-freight-record.ts` | registro no método de entrega, na sessão de pagamento e na conclusão |
| `modules/free-shipping` | a regra única de frete grátis (admin: **Frete grátis**) |
| `api/store/carts/[id]/freight` | opções do carrinho com preço e prazo, para a loja (120 consultas por IP a cada 10 minutos; o cálculo de uma opção, em `POST /store/shipping-options/:id/calculate`, 30) |

| Decisão | Efeito |
|---|---|
| A loja só cota e registra | A etiqueta e a NF-e são do FacilWork (Fase 4). |
| Sem cotação não há opção | Nenhum preço inventado; o checkout bloqueia com nova tentativa. |
| Preço calculado no backend | O navegador não escolhe valor nem escreve o registro do frete. |
| O valor pago é honrado | Mudança de frete depois do pagamento marca o pedido, nunca o recusa. |

## E-mails do pedido (Fase 3, parte 4)

Spec: [`superpowers/specs/2026-12-31-fase-3d-emails-ses-design.md`](superpowers/specs/2026-12-31-fase-3d-emails-ses-design.md). Contrato: [`contratos/emails.md`](contratos/emails.md). Como ligar: [`operacao/homologacao.md`](operacao/homologacao.md#e-mails-amazon-ses-e-google-workspace). Caminhos relativos a `apps/backend/src`.

| Onde | O quê |
|---|---|
| `modules/ses-notification` | provider `ses` do Notification Module (canal `email`), pela API v2 do SES, com tempo-limite e razões fixas de falha |
| `lib/config/modules.ts` | registra o `ses` quando há configuração de e-mail; sem ela, o provider `local` atende `email` além do `feed` |
| `subscribers/order-emails.ts`, `shipment-email.ts`, `order-canceled-email.ts` | `order.placed`, `shipment.created` e `order.canceled` |
| `lib/email` | visão do pedido, modelos em React Email, envio idempotente (`send-order-email.ts`) e lista para o admin |
| `lib/order-metadata.ts` | a trava única de quem escreve em `order.metadata` |
| `api/admin/orders/[id]/emails` e `admin/widgets/order-emails-widget.tsx` | quadro **E-mails** do pedido: status, reenvio e correção do endereço |
| `api/email/logo` | o logo em PNG, público |
| `infra/cdk`, `infra/cloudflare` | identidade do SES, *configuration set*, permissão e parâmetros; registros de DNS do SES e do Google Workspace |

| Decisão | Efeito |
|---|---|
| Provider próprio no Notification Module | O status de cada e-mail é o da notificação; nenhuma tabela nova. |
| Chave por tipo e pedido (no envio, por fulfillment), sob trava | Evento repetido não repete o e-mail. |
| Falha de e-mail vai para `order.metadata.email_errors` | Nunca desfaz pedido, envio ou cancelamento; o dono reenvia. |
| Sem chave de acesso da AWS | O SDK usa o papel da instância. |
| DMARC continua `p=reject` | SES e Google assinam com DKIM do `yespack.com.br`; o SPF do SES fica no MAIL FROM `envio.`. |

## Várias lojas e observabilidade (Fase 5, parte 2)

Spec: [`superpowers/specs/2027-01-01-fase-5b-multiloja-observabilidade-design.md`](superpowers/specs/2027-01-01-fase-5b-multiloja-observabilidade-design.md). Guia: [`stores.md`](stores.md). Operação: [`runbook.md`](runbook.md).

| Onde | O quê |
|---|---|
| `stores/<slug>/` | `deploy.json` (zona, domínios, porta, memória, integrações), `host.env` (configuração não secreta) e `profile.json` |
| `infra/stores` | schema e leitura do `deploy.json`, gerador de `compose.yml`, `Caddyfile`, `stores.tsv` e `<slug>.host.env` (no build da imagem) e o `new-store` |
| `infra/cdk` | `FacileShared` e uma `FacileStore-<slug>` por loja |
| `infra/host` | `deploy.sh` publica todas as lojas; `db-user.sql` cria o usuário e o banco de cada uma; `drop-store.sh` remove |
| `infra/cloudflare` | uma execução por zona, com um certificado para todas as lojas dela |
| `packages/observability` | remove dados pessoais dos eventos do Sentry; usado pelo backend e pela loja |

| Decisão | Efeito |
|---|---|
| Todas as lojas na mesma EC2 e no mesmo RDS | Custo baixo; a memória do servidor limita quantas cabem. |
| Banco `fc_<slug>` com usuário `fc_<slug>_app` e segredo próprio | Uma loja não conecta no banco de outra; o mestre do RDS só é usado no deploy e na manutenção. |
| Um número de banco do Redis por loja | Filas e cache separados. Os canais de pub/sub continuam compartilhados. |
| Um deploy para todas as lojas | Falha em uma volta todas à release anterior. |
| A Yespack não muda de nome | O caso especial fica só em `legacyNames()` (`infra/stores/src/names.ts`). |
| `STORE_FEATURES` derivada do `deploy.json` | A produção só exige o que a loja usa; ausente, exige tudo. |
| Sentry só para erros, sem dados pessoais | `tracesSampleRate: 0`; sem DSN, desligado. |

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

`.github/workflows/ci.yml`, um job: lint, typecheck, testes unitários e de integração HTTP, build do backend e build da loja. O `next build` exige a API no ar, então o job migra e popula um banco descartável, sobe o backend e lê a chave publicável com `src/scripts/print-publishable-key.ts`. `pnpm audit` roda sem bloquear. Roda também os testes de infraestrutura (`infra/`) e, no job `image`, constrói a imagem arm64 e a sobe com `NODE_ENV=production`. No `main`, com `DEPLOY_ENABLED`, o job `deploy` publica no servidor ([runbook](runbook.md#deploy)).
