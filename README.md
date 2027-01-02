# facilecommerce

Plataforma multi-loja de e-commerce: Medusa v2 (backend e admin) + Next.js (loja). Um código de backend, uma instância e um banco por loja, um frontend por loja. A primeira loja é a Yespack; o catálogo atual é **fictício** e, no ambiente local, nada aqui cobra ou envia de verdade.

Decisões e desenho: [`docs/architecture.md`](docs/architecture.md).

## Pré-requisitos

- Node.js **22.23.4** (`.nvmrc`; com nvm: `nvm install && nvm use`)
- **pnpm 10** (`corepack enable` usa a versão do `package.json`)
- **Docker** com Compose (Postgres e Redis locais)

## Primeira execução

Os comandos partem da raiz do repositório.

### 1. Dependências e infraestrutura

```bash
pnpm install
pnpm --filter @facilecommerce/observability build   # o backend e a loja importam o pacote compilado
pnpm infra:up
```

Sobe o PostgreSQL em `127.0.0.1:5432` (usuário `fc`, senha `fc_dev_password`, banco `fc_yespack`) e o Redis em `127.0.0.1:6380`. `pnpm infra:down` para os dois (os dados do banco ficam no volume).

### 2. Ambiente do backend

```bash
cp stores/yespack/.env.example apps/backend/.env
```

Os valores de exemplo funcionam localmente. `NODE_ENV` é obrigatória (o exemplo traz `development`): `medusa exec` (usado pelos seeds) e `medusa user` não a definem sozinhos, então um `.env` antigo sem ela precisa ganhar `NODE_ENV=development`. Para usar outro banco, crie-o e troque `DATABASE_URL` nesse arquivo:

```bash
docker compose -f infra/docker/compose.dev.yml exec postgres createdb -U fc outro_banco
```

### 3. Banco, dados de demonstração e admin

```bash
cd apps/backend
pnpm medusa db:migrate   # migrations, configuração da loja pelo perfil e índice de busca
pnpm seed:demo           # 3 produtos [FICTÍCIO] com dados técnicos e atacado; pode rodar várias vezes
pnpm medusa user -e admin@yespack.test -p troque-esta-senha
cd ../..
```

O `db:migrate` (e o `seed:demo`) imprimem no log a linha `Loja "<nome>" pronta. Chave publicável: pk_...`. Guarde essa chave para o próximo passo. Para vê-la de novo:

```bash
(cd apps/backend && pnpm medusa exec ./src/scripts/print-publishable-key.ts)
```

### 4. Ambiente da loja

```bash
cp apps/store-yespack/.env.template apps/store-yespack/.env.local
```

Em `apps/store-yespack/.env.local`, preencha `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` com a chave **`store-yespack`** (o `publishableKeyTitle` do perfil). No admin, ela está em Settings > Publishable API Keys.

> **Não use a "Default Publishable API Key"** do Medusa: ela está ligada a um canal de venda vazio e a loja aparece sem produtos.

### 5. Subir tudo

```bash
pnpm dev
```

| O quê | Endereço |
|---|---|
| Admin | http://localhost:9000/app (usuário criado no passo 3) |
| API | http://localhost:9000 (`/health`) |
| Loja | http://localhost:8000 (ou 8100, veja [Problemas comuns](#problemas-comuns)) |

Separadamente: `pnpm backend:dev` e `pnpm store:dev`. O `pnpm dev` (diferente desses dois) não compila o `packages/observability`: depois de um clone ou de mudar o pacote, rode o build do passo 1.

## Atacado e dados técnicos

**Dados técnicos.** No admin, a página do produto tem o painel de dados técnicos: padrão do produto e o que cada variante sobrescreve (material, gramatura, cor, visor, medidas montadas, quantidade mínima, múltiplo, prazo). As listas de material, cor e visor ficam em **Atributos**. Peso e medidas de expedição (folha aberta e espessura por unidade) são os campos nativos da variante.

**Atacado.** A página **Atacado** define as faixas da loja (quantidade e % de desconto) e lista as sobrescritas em R$ por variante. Os preços de faixa são recalculados quando as faixas, as sobrescritas ou o preço base mudam; preço com quantidade mínima editado à mão é substituído. `features.wholesale` no `profile.json` liga e desliga o atacado; a troca vale no próximo deploy ou reinício, quando o backend recalcula todas as faixas na subida.

**No carrinho**, o servidor recusa quantidade abaixo do mínimo ou fora do múltiplo. Atacado e promoção não se somam.

O `seed:demo` cria exemplos `[FICTÍCIO]` (mínimo 10, múltiplo 5, faixas de 10% a partir de 50 e 18% a partir de 200). Ele só grava o que falta; se a loja ficar sem nenhuma faixa, recria as de demonstração. **Os percentuais não são reais: troque no admin.** Num banco anterior a estes módulos, rode `pnpm medusa db:migrate` antes.

As opções de variante **Cor** e **Visor** só aceitam valores das listas de **Atributos**.

Campos e rotas: [`docs/contratos/produto-especificacoes.md`](docs/contratos/produto-especificacoes.md).

## Loja (`apps/store-yespack`)

**Região fixa.** A loja vende só no Brasil, em pt-BR e BRL: o país não aparece na URL e fica em `src/lib/yespack/region-constants.ts` (`br`, `pt-BR`, `brl`).

**Rotas:**

| Rota | Página |
|---|---|
| `/` | home |
| `/produtos` | catálogo |
| `/categoria/[slug]` | categoria (slug = `handle` da categoria) |
| `/produto/[slug]` | produto (slug = `handle` do produto) |
| `/carrinho` | carrinho |
| `/checkout` | checkout de visitante (`noindex`) |
| `/pedido/[id]/confirmado` | pedido confirmado (`noindex`) |
| `/atacado` | condições de atacado (sem faixas quando `features.wholesale` está desligada) |
| `/personalizadas` | formulário de orçamento de caixa personalizada |
| `/sobre` | sobre a empresa |
| `/politicas/[slug]` | `privacidade`, `entregas`, `trocas` e `condicoes` |

Os endereços antigos do starter (`/br/store`, `/br/products/...`, `/br/cart`, `/cart`, `/br/checkout`, `/br/order/[id]/confirmed`...) redirecionam com 308 para as rotas novas; os de conta (`/br/account`) vão para `/` (`src/lib/yespack/redirects.ts`, aplicado no `src/middleware.ts`). Não há login nem páginas de conta.

**Checkout.** Página única: contato, comprador (CPF, ou CNPJ com razão social e situação no ICMS), entrega, frete e pagamento. O backend recusa a conclusão sem comprador válido ou sem telefone com DDD. Formato dos dados no pedido: [`docs/contratos/pedido-comprador.md`](docs/contratos/pedido-comprador.md).

- **CEP:** a loja preenche o endereço por `GET /store/cep/:cep` (backend: ViaCEP e, se falhar, BrasilAPI; 3 s por serviço, cache de 24 h, 30 consultas por IP a cada 10 minutos). Se a consulta falhar, o cliente digita o endereço. É a única chamada a serviço externo do checkout.
- **Frete:** cotado no Melhor Envio, no carrinho (campo de CEP) e no checkout. Sem cotação não há opção para escolher: veja [Melhor Envio](#melhor-envio-frete).
- **Pagamento:** Mercado Pago (Checkout Pro, PIX e cartão). Sem as credenciais no backend, a loja sobe mas não paga: veja [Mercado Pago](#mercado-pago).
- Num banco que já existia, o `db:migrate` não roda o seed de novo: use `pnpm seed:store` (em `apps/backend`) para criar as opções de entrega.

**Busca e filtros** (`/produtos` e `/categoria/[slug]`), pela URL:

| Parâmetro | Valor |
|---|---|
| `q` | texto buscado (português, aceita acento faltando e tolera alguns erros de digitação; acha também pelo nome da categoria) |
| `categoria` | slug da categoria (só em `/produtos`) |
| `medida` | caixa montada `CxLxA` em cm: `8x8x3`, `15.5x12x4` |
| `material`, `cor`, `visor` | slug do Atributo |
| `ordem` | `relevancia` (padrão com `q`), `novidades` (padrão sem `q`), `menor-preco`, `maior-preco` |
| `page` | página, a partir de 2 |

Vários valores repetem o parâmetro (`?cor=kraft&cor=branca`). Valor desconhecido é ignorado. O endereço é montado em `src/lib/yespack/search/params.ts`.

**Fotos.** O `next/image` só otimiza as fotos do próprio backend (`/static/...` na origem exata de `NEXT_PUBLIC_MEDUSA_BACKEND_URL`: protocolo, host e porta) e as das origens listadas em `NEXT_PUBLIC_IMAGE_HOSTS`, separadas por vírgula, cada uma `https://host[/caminho]`. Foto de qualquer outro host falha, inclusive de outro serviço na mesma máquina. Defina a variável antes de servir imagens do S3 ou CloudFront (ela substitui os antigos `MEDUSA_CLOUD_S3_*`) e reinicie ou refaça o build. A URL do backend em produção nunca pode ser local.

**Reindexar a busca.** O índice se atualiza pelos eventos do catálogo e da ficha técnica, e um job o reconstrói de hora em hora. Para fazer na hora: no admin, **Settings > Search**, índice `product`, reindexar. Faça isso depois de atualizar um banco que já existia antes da busca em português (depois do `db:migrate`), ou se a busca vier vazia. Uma mudança nos campos do índice (como `category_ids`) muda o hash dele: rode `pnpm medusa db:migrate` e suba o backend para o índice ser refeito.

O catálogo (produtos, categorias, atacado e especificações) fica em cache por 5 minutos: o que muda no admin chega à loja nesse prazo. Os textos de Sobre, Políticas e diferenciais (`src/content/`) são `[FICTÍCIO]`.

**Testes** (Vitest, `src/**/*.test.{ts,tsx}`):

```bash
pnpm --filter @facilecommerce/store-yespack test
pnpm --filter @facilecommerce/ui test        # componentes de packages/ui
```

## Mercado Pago

Para pagar na loja local, o backend precisa das credenciais de um **usuário de teste vendedor** (`MERCADOPAGO_ACCESS_TOKEN`), do segredo do webhook (`MERCADOPAGO_WEBHOOK_SECRET`) e de `STORE_PUBLIC_URL`, e o Mercado Pago precisa alcançar o backend por um túnel, ligado só durante o teste:

```bash
~/.local/bin/cloudflared tunnel --url http://localhost:9000
```

Passo a passo, cartões de teste e o que o admin mostra: [`docs/operacao/mercadopago-sandbox.md`](docs/operacao/mercadopago-sandbox.md). Num banco anterior à 3b, rode `pnpm medusa db:migrate` e `pnpm seed:demo` em `apps/backend`. Os testes automatizados usam uma API do MP falsa e não precisam de nada disso.

## Melhor Envio (frete)

Para cotar na loja local, preencha em `apps/backend/.env`:

| Variável | Valor |
|---|---|
| `MELHORENVIO_TOKEN` | token pessoal com a permissão `shipping-calculate` (painel do Melhor Envio, Integrações > Permissões de acesso) |
| `MELHORENVIO_ENVIRONMENT` | `sandbox` ou `production` |
| `MELHORENVIO_USER_AGENT` | nome e e-mail de contato técnico: `Yespack (email@dominio)` |

Depois rode `pnpm seed:store` em `apps/backend` (cria as opções de entrega) e reinicie o backend. Sem o token, o backend sobe sem frete e o checkout não finaliza. Com o token, as três são obrigatórias; em produção, sempre.

Os volumes saem dos dados de envio de cada variante: comprimento e largura da folha aberta, espessura (`height`) e peso por unidade (vazio = área × gramatura). A origem e os serviços vêm do `profile.json`; o frete grátis, da página **Frete grátis** do admin. A loja só cota e registra: a etiqueta é comprada pelo FacilWork. Dados gravados no pedido: [`docs/contratos/frete.md`](docs/contratos/frete.md). Os testes automatizados simulam a API.

## E-mails (Amazon SES)

Os e-mails do pedido (confirmação, envio, cancelamento e o aviso de pedido novo ao dono) saem pelo Amazon SES. No desenvolvimento não precisa de nada: sem `EMAIL_FROM`, o provider `local` do Medusa atende o canal, sem enviar (o quadro **E-mails** do admin mostra "Enviado"). Com `EMAIL_FROM`, e sempre em produção, todas estas são obrigatórias:

| Variável | Valor |
|---|---|
| `EMAIL_FROM` | só o endereço do remetente (`pedidos@yespack.com.br`), sem nome |
| `EMAIL_OWNER_TO` | quem recebe o aviso de pedido novo |
| `SES_REGION` | região do SES (`us-east-1`) |
| `SES_CONFIGURATION_SET` | o *configuration set* (`facilecommerce-<slug>`) |
| `ADMIN_PUBLIC_URL` | endereço do admin, usado no link do aviso ao dono (https em produção) |
| `BACKEND_PUBLIC_URL` | endereço público do backend, de onde sai o logo (https em produção) |

`SES_ENDPOINT` é opcional e existe só para os testes (um SES falso); em produção é recusada.

Não há chave de acesso: na AWS o SDK usa o papel da instância. Na homologação os valores vêm do `cdk deploy`. Regras e rotas: [`docs/contratos/emails.md`](docs/contratos/emails.md); DNS, Google Workspace e sandbox do SES: [`docs/operacao/homologacao.md`](docs/operacao/homologacao.md#e-mails-amazon-ses-e-google-workspace).

## Integrações por loja (`STORE_FEATURES`)

Lista separada por vírgula das integrações que a loja usa: `payments`, `shipping`, `email`, `files`. Em produção o backend só exige as variáveis das que estão na lista.

> **Atenção: ausente e vazia são opostos.** **Sem** a variável, **todas** são exigidas. `STORE_FEATURES=` (vazia) significa **nenhuma**: o backend sobe sem exigir pagamento, frete, e-mail nem S3.

| Valor | Exige em produção |
|---|---|
| `payments` | `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `STORE_PUBLIC_URL` |
| `shipping` | `MELHORENVIO_TOKEN`, `MELHORENVIO_ENVIRONMENT`, `MELHORENVIO_USER_AGENT` |
| `email` | as variáveis de e-mail da tabela acima e `STORE_PUBLIC_URL` |
| `files` | `S3_FILE_BUCKET`, `S3_FILE_URL`, `S3_REGION` |

No servidor ela não é escrita à mão: o gerador (`infra/stores`) a deriva de `features` no `stores/<slug>/deploy.json`.

## Erros no Sentry

Opcional e só para erros (sem tracing, sem dados pessoais). Sem DSN, desligado.

| Variável | Onde | Valor |
|---|---|---|
| `SENTRY_DSN` | backend (na AWS, SSM `/facilecommerce/<slug>/`) | DSN do projeto do backend |
| `SENTRY_ENVIRONMENT` | backend e loja (Vercel, Production e Preview) | padrão `homolog` |
| `NEXT_PUBLIC_SENTRY_DSN` | loja (Vercel, Production e Preview) | DSN do projeto da loja |

Na loja, o ambiente entra no build como `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, preenchida a partir de `SENTRY_ENVIRONMENT`: não a defina à mão. Como trocar: [runbook](docs/runbook.md#sentry).

## Verificações e testes

| Comando (na raiz) | O que faz |
|---|---|
| `pnpm lint` | lint do backend e da loja |
| `pnpm test` | testes da loja, do `packages/ui`, do `packages/observability` e da infraestrutura em TypeScript (Vitest) |
| `pnpm typecheck` | TypeScript; no backend são duas passadas, porque `src/admin` (Vite) tem `tsconfig.json` próprio |
| `pnpm --filter @facilecommerce/backend test:unit` | testes unitários |
| `pnpm --filter @facilecommerce/backend test:integration:http` | integração HTTP (precisa do Postgres no ar) |
| `pnpm --filter @facilecommerce/backend test:integration:modules` | testes em `src/modules/*/__tests__` (precisa do Postgres no ar) |
| `pnpm build` | build do backend e da loja (**a loja precisa do backend no ar**, veja abaixo) |

O build do backend precisa passar por `pnpm` (script ou `pnpm exec medusa build`): chamar a CLI direto com `node` falha em `@medusajs/cloud/admin`, que só o ambiente montado pelo `pnpm` resolve.

Os testes de integração criam um banco temporário e não precisam de `.env`: os padrões estão em `apps/backend/integration-tests/test-env.js` e usam módulos em memória (não o Redis local).

Build em separado:

```bash
pnpm --filter @facilecommerce/backend build            # precisa do apps/backend/.env
pnpm --filter @facilecommerce/store-yespack build      # precisa do backend no ar e do .env.local
```

O CI (`.github/workflows/ci.yml`) roda lint, typecheck, testes e os dois builds em todo pull request e em push na `main`.

## Estrutura do monorepo

```text
apps/
  backend/         Medusa: um código para todas as lojas
    src/lib/         configuração (env), perfil de loja e seed
    src/modules/     módulos próprios (product-specs, wholesale, custom-quote, payment-incidents, mercadopago-payment)
    src/workflows/   regras de negócio e hooks de carrinho
    src/admin/       extensões do admin
    src/search/      índice de busca de produtos
  store-yespack/   loja Next.js da Yespack
    src/app/(loja)/          rotas da loja em português
    src/modules/yespack/     telas da loja (home, catálogo, produto, carrinho, checkout...)
    src/lib/yespack/         região fixa, atacado, regras de quantidade, redirects
    src/content/             textos de Sobre, Políticas e diferenciais
packages/
  ui/              design system (shadcn, tema e componentes da Yespack)
  observability/   limpeza de dados pessoais dos eventos do Sentry (compilado para dist/)
stores/
  yespack/         profile.json, deploy.json, host.env, logo dos e-mails e .env.example
infra/
  docker/          Postgres e Redis para desenvolvimento
  stores/          schema do deploy.json, gerador do compose/Caddyfile e new-store
  cdk/             pilhas FacileShared e FacileStore-<slug>
  host/            deploy.sh, usuário de banco por loja e drop-store.sh (vão na imagem)
  cloudflare/      DNS, certificado, regras e Access, por zona
  scripts/         init-secrets.sh e new-store
  iam/             política do usuário de deploy
docs/              runbook, guia de lojas, arquitetura, specs e planos
```

Variável de ambiente nova do backend é documentada em `stores/<slug>/.env.example`; da loja, em `apps/store-<slug>/.env.template`.

## Adicionar uma loja

No servidor, o caminho é o script `infra/scripts/new-store` e o guia [`docs/stores.md`](docs/stores.md): ele cria `stores/<slug>/` (`deploy.json`, `host.env`, `profile.json`) e os segredos no SSM. Para só testar uma loja na sua máquina, à mão:

1. **Perfil:** copie `stores/yespack/profile.json` para `stores/<slug>/profile.json` e ajuste todos os campos (nome, locale, moeda, região, países, canal, local de estoque, `publishableKeyTitle`). Chaves desconhecidas ou textos vazios são recusados.
2. **Ambiente:** copie `stores/yespack/.env.example` para `stores/<slug>/.env.example`; troque `STORE_SLUG`, `STORE_PROFILE_PATH`, o banco em `DATABASE_URL`, o número do banco no `REDIS_URL` (ex.: `/1`) e os segredos.
3. **Banco:** `docker compose -f infra/docker/compose.dev.yml exec postgres createdb -U fc fc_<slug>`.
4. **Instância:** `cp stores/<slug>/.env.example apps/backend/.env` e repita o passo 3 da primeira execução. O backend lê um `.env` por vez.
5. **Frontend:** um app próprio em `apps/store-<slug>` (pode partir de `store-yespack`), com nome de pacote próprio, a chave da loja no `.env.local` e o país, o locale e a moeda do perfil em `src/lib/yespack/region-constants.ts`.

**Trocar a moeda de uma loja** exige rodar `pnpm medusa db:migrate` de novo (o índice de busca muda) e ajustar `STORE_CURRENCY` na loja. O seed não converte região nem preços que já existem; em desenvolvimento, o mais simples é começar com um banco novo.

## Produção

O deploy está em [Homologação](#homologação-deploy); a operação, no [`docs/runbook.md`](docs/runbook.md). Defina `NODE_ENV=production` (a variável é obrigatória; só em produção os segredos são validados). As exigências de Mercado Pago, Melhor Envio, e-mail e S3 abaixo valem para as integrações de [`STORE_FEATURES`](#integrações-por-loja-store_features) (ausente, todas). Em produção o backend recusa `REDIS_URL` ausente; CORS com `*` ou em forma de regex; `JWT_SECRET`, `COOKIE_SECRET` e `STORE_SERVER_SECRET` ausentes, curtos (menos de 32 caracteres) ou de exemplo; `STORE_PUBLIC_URL` sem https; `MERCADOPAGO_API_URL` diferente da API oficial; `MELHORENVIO_TOKEN`, `MELHORENVIO_ENVIRONMENT` ou `MELHORENVIO_USER_AGENT` ausentes; `EMAIL_FROM`, `EMAIL_OWNER_TO`, `SES_REGION`, `SES_CONFIGURATION_SET`, `ADMIN_PUBLIC_URL` ou `BACKEND_PUBLIC_URL` ausentes (as duas URLs sem https também); `SES_ENDPOINT` preenchida; e `S3_FILE_BUCKET`, `S3_FILE_URL` ou `S3_REGION` ausentes.

## Homologação (deploy)

O backend e o admin rodam na AWS (`api.yespack.com.br` e `admin.yespack.com.br`) e a loja na Vercel (`homolog.yespack.com.br`), atrás da Cloudflare. Um push no `main` com o CI verde publica o backend (quando a variável `DEPLOY_ENABLED` do repositório está ligada). Criação do ambiente, logs e acesso ao servidor: [`docs/operacao/homologacao.md`](docs/operacao/homologacao.md). Rollback, backup, rotação de segredos e alarmes: [`docs/runbook.md`](docs/runbook.md).

## Problemas comuns

**Porta 6379 ocupada.** Por isso o Redis do projeto usa a **6380** (`REDIS_URL=redis://localhost:6380/0`). Se a 5432 ou a 6380 estiverem ocupadas, pare o outro serviço ou mude a porta em `infra/docker/compose.dev.yml` e no `.env`.

**Porta 8000 ocupada** (a loja não sobe). No ambiente local atual a 8000 é de outro serviço e a loja roda na **8100**:

```bash
pnpm backend:dev
pnpm --filter @facilecommerce/store-yespack exec next dev -p 8100   # em outro terminal
```

Acrescente `http://localhost:8100` a `STORE_CORS` e `AUTH_CORS` no `apps/backend/.env` (reinicie o backend) e ajuste `NEXT_PUBLIC_BASE_URL` no `.env.local`.

**Testes de integração travados.** `DB_HOST` precisa ser `localhost`: com qualquer outro host o test-utils do Medusa liga SSL e o Postgres local não responde. Confira se não há `DB_HOST` exportado no seu shell.

**Loja sem produtos ou erro de chave publicável.** Confira se a chave no `.env.local` é a `store-yespack`, e não a "Default Publishable API Key". Depois de mudar o `.env.local`, reinicie a loja.

**`pnpm build` falha na loja** (`fetch failed` em `/sitemap.xml`). O `next build` consulta a API: deixe `pnpm backend:dev` rodando em outro terminal e use uma chave válida.
