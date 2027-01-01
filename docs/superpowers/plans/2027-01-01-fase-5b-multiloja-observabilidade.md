# Fase 5b — várias lojas na mesma EC2, Sentry, restauração e runbook — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** criar uma loja nova só com uma pasta em `stores/<slug>/`, o script `new-store` e o guia, na mesma EC2 da Yespack, com usuário de banco por loja, Sentry sem dados pessoais, restauração de backup comprovada e runbook.

**Architecture:** um pacote novo `infra/stores` lê e valida `stores/*/deploy.json` e é a única fonte das lojas para o CDK, para o gerador de `compose.yml`/`Caddyfile`/`stores.tsv` (rodado na construção da imagem) e para o `new-store`. O `deploy.sh` da imagem percorre `stores.tsv`. O backend recebe `STORE_FEATURES` e só exige em produção o que a loja usa. O script da Cloudflare passa a trabalhar por zona, com todas as lojas da zona.

**Tech Stack:** TypeScript (zod, vitest, tsx), AWS CDK 2.280, bash + shellcheck, Docker Compose 2.30+, Caddy 2.11, Postgres 16, Medusa 2.25.5, Next.js 16, `@sentry/node`, `@sentry/nextjs`.

**Spec:** [`docs/superpowers/specs/2027-01-01-fase-5b-multiloja-observabilidade-design.md`](../specs/2027-01-01-fase-5b-multiloja-observabilidade-design.md)

## Global Constraints

- Conta `887970540108`, `us-east-1`, tag `project=facilecommerce`. Nada no FacilWork. Subagentes não rodam `aws`, `cdk deploy`/`diff`, `gh`, `git push` nem chamadas de rede reais, e nunca leem arquivos `.env*`.
- Para a Yespack, **nada muda de nome**: pilha `FacileStore-yespack`, bucket `facilecommerce-yespack-files-<conta>`, conjunto do SES `facilecommerce-yespack`, parâmetros `/facilecommerce/yespack/*` e `/facilecommerce/dns/*`, certificado `/facilecommerce/edge/origin-cert`/`origin-key`, grupo de logs `/facilecommerce/yespack`, serviço `backend-yespack`, porta `9000`, banco `fc_yespack`, aplicativos do Access `facilecommerce-admin`, `facilecommerce-homolog`, `facilecommerce-homolog-acme`. O `cdk diff` da Yespack só pode acrescentar ou alterar sem substituir.
- Esses nomes antigos são da zona `yespack.com.br` e ficam num só lugar: `legacyNames()` em `infra/stores/src/names.ts` (Task 1). Nenhum outro arquivo repete o caso especial.
- Segredos nunca no Git, nunca em linha de comando, nunca na saída. Valores pela entrada padrão (`file:///dev/stdin`), como no `init-secrets.sh`.
- O user data da EC2 não reaplica: nada desta fase pode depender de mudar `facile-deploy.sh` ou `health-metric.sh` na instância atual. O `facile-deploy` continua exportando `SSM_PREFIX=/facilecommerce/yespack/`; o `deploy.sh` novo aceita e ignora essa variável.
- Slug: `^[a-z][a-z0-9]{1,19}$` (sem hífen, para caber em nome de banco e de usuário). Banco `fc_<slug>`, usuário `fc_<slug>_app`, segredo `facilecommerce/db/<slug>`.
- Um deploy vale para todas as lojas: se qualquer loja falhar, todas voltam à release anterior, e a mensagem diz qual loja falhou.
- Sentry: só erros (`tracesSampleRate: 0`), `sendDefaultPii: false`, sem DSN fica desligado.
- Textos e comentários em português, no estilo do repositório. Commits com o trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Não editar arquivos existentes de `packages/ui`.
- `tsc` do backend tem de passar também com `apps/backend/.medusa/types` fora do lugar (o CI não tem esses tipos).

## Review Focus

1. **A Yespack depois da mudança:** o `compose.yml` e o `Caddyfile` gerados para a Yespack sozinha têm de ter o mesmo efeito dos arquivos de hoje. Teste de equivalência na Task 4.
2. **Banco que já existe, com tabelas do usuário mestre:** a passagem do `fc_yespack` para `fc_yespack_app` tem de funcionar na primeira vez e não fazer nada na segunda. Teste com Postgres real rodando duas vezes, na Task 5.
3. **Segunda loja que não responde ao `/health`:** o deploy inteiro volta, e a Yespack fica no ar na release anterior. Teste na Task 5.
4. **`deploy.json` com erro** (porta, banco ou domínio repetido, slug com hífen, `email: true` sem `email.domain`): recusado com mensagem clara antes de qualquer efeito. Testes na Task 1.
5. **Dado pessoal escondido no evento do Sentry** (e-mail na mensagem da exceção, CPF num breadcrumb, endereço em `extra`, token na URL): tem de sair. Teste na Task 9.

---

### Task 1: Pacote `infra/stores` e o `deploy.json` da Yespack

**Files:**
- Create: `infra/stores/package.json` (`@facilecommerce/infra-stores`, `type: module`, scripts `test`, `typecheck`, `generate`, `new-store`), `infra/stores/tsconfig.json`, `infra/stores/src/schema.ts`, `infra/stores/src/load.ts`, `infra/stores/src/names.ts`, `infra/stores/src/index.ts`, `infra/stores/test/load.test.ts`, `infra/stores/test/names.test.ts`
- Create: `stores/yespack/deploy.json`
- Move: `infra/host/yespack.env` → `stores/yespack/host.env` (sem `STORE_SLUG` e sem `NODE_OPTIONS`, que passam a vir do gerador). Atualizar quem cita o caminho antigo (`deploy.sh` é da Task 5; aqui só `docs/` e `README`).
- Modify: `.github/workflows/ci.yml` (passo "Testes da infraestrutura": `pnpm --filter @facilecommerce/infra-stores test`)

**Interfaces:**
- Produces:
  - `StoreDeploySchema` (zod) e `type StoreDeploy` com os campos: `slug`; `zone`; `domains: { api: string; admin: string }`; `storefront: { host: string | null; origins: string[] }`; `port: number` (1024–65535); `database: string` (= `fc_<slug>`); `memLimit: string` (`^\d+m$`); `nodeHeapMb: number`; `features: { payments: "mercadopago" | null; shipping: "melhorenvio" | null; email: boolean; files: "s3" | "local" }`; `email: { domain: string; from: string; ownerTo: string } | null` (obrigatório se `features.email`, proibido se não).
  - `loadStores(storesDir: string): StoreDeploy[]`: lê cada `stores/*/deploy.json` (ignora pastas que começam com `_`), valida, confere `slug` igual ao nome da pasta e que `stores/<slug>/profile.json` e `host.env` existem, e recusa repetição de `port`, `database`, `domains.api`, `domains.admin`, `storefront.host`. Ordena por `slug`. Erros com o caminho do arquivo e do campo, em português.
  - `storesInZone(stores: StoreDeploy[], zone: string): StoreDeploy[]`
  - `legacyNames(store: StoreDeploy)` → `{ logGroup, dnsParameterPrefix, originCertParameter, originKeyParameter, originCertHostnamesParameter, edgeDir, accessAppPrefix }`. Para a zona `yespack.com.br`: `/facilecommerce/yespack`, `/facilecommerce/dns`, `/facilecommerce/edge/origin-cert`, `/facilecommerce/edge/origin-key`, `/facilecommerce/edge/origin-cert-hostnames`, `""` (arquivos em `edge/origin.pem`), `facilecommerce`. Para outra zona: `/facilecommerce/<slug>`, `/facilecommerce/dns/<slug>`, `/facilecommerce/edge/<zone>/origin-cert`, `.../origin-key`, `.../origin-cert-hostnames`, `<zone>`, `facilecommerce-<slug>`. (O grupo de logs e o prefixo de DNS são por loja; certificado e pasta da borda são por zona.) Para uma loja nova **na zona** `yespack.com.br`, o certificado e a pasta da borda são os da zona (os antigos), e o grupo de logs, o prefixo de DNS e o do Access são os da loja.

- [ ] **Step 1: Testes que falham** em `test/load.test.ts`: a pasta real `stores/` carrega e dá a Yespack com `port: 9000`, `database: "fc_yespack"`, `features` todas ligadas; e, com pastas temporárias: porta repetida → erro citando as duas lojas; `slug: "te-ste"` → erro; `features.email: true` com `email: null` → erro; `email` preenchido com `features.email: false` → erro; slug diferente do nome da pasta → erro; pasta `_modelo` ignorada. Em `test/names.test.ts`: os valores de `legacyNames` acima para `yespack`, para `teste` na zona `yespack.com.br` e para `makecub` na zona `makecub.co.uk`.
- [ ] **Step 2:** `pnpm --filter @facilecommerce/infra-stores test` → FAIL (módulos ausentes).
- [ ] **Step 3:** implementar. `stores/yespack/deploy.json`: `zone: "yespack.com.br"`, `domains: { api: "api.yespack.com.br", admin: "admin.yespack.com.br" }`, `storefront: { host: "homolog.yespack.com.br", origins: ["https://homolog.yespack.com.br"] }`, `port: 9000`, `database: "fc_yespack"`, `memLimit: "1400m"`, `nodeHeapMb: 1024`, `features: { payments: "mercadopago", shipping: "melhorenvio", email: true, files: "s3" }`, `email: { domain: "yespack.com.br", from: "pedidos@yespack.com.br", ownerTo: "contato@yespack.com.br" }`.
- [ ] **Step 4:** testes passam; `pnpm --filter @facilecommerce/infra-stores typecheck` OK; `pnpm install` atualiza o lockfile.
- [ ] **Step 5: Commit** `feat(infra): pacote infra-stores com o deploy.json das lojas`.

### Task 2: Backend exige em produção só o que a loja usa

**Files:**
- Modify: `apps/backend/src/lib/config/env.ts`
- Test: o spec unitário existente de `env.ts` em `apps/backend/src/lib/config/__tests__/`

**Interfaces:**
- Produces: variável `STORE_FEATURES`: lista separada por vírgula de `payments`, `shipping`, `email`, `files`; **ausente = todas** (a Yespack e o CI continuam estritos); vazia (`STORE_FEATURES=`) = nenhuma. Valor desconhecido → erro. `AppEnv.features: { payments: boolean; shipping: boolean; email: boolean; files: boolean }`.
- Regras em produção: sem `payments`, o Mercado Pago não é exigido (e, se o token vier, continua validado como hoje); sem `shipping`, idem Melhor Envio; sem `email`, nada de `EMAIL_*`/`SES_*`/`*_PUBLIC_URL` do e-mail é exigido; sem `files`, `S3_*` não é exigido. `STORE_PUBLIC_URL` só é exigido com `payments` ou `email`.

- [ ] **Step 1: Testes que falham:** produção com `STORE_FEATURES=` e só as variáveis base (`STORE_SLUG`, `STORE_PROFILE_PATH`, `DATABASE_URL`, `REDIS_URL`, segredos, CORS) → válido, `features` todas `false`, `mercadopago` `undefined`, `melhorenvio` `null`, `email` `null`, `files` ausente; produção sem `STORE_FEATURES` e sem o Mercado Pago → continua dando o erro de hoje; `STORE_FEATURES=payments,foo` → erro citando `foo`; `STORE_FEATURES=files` sem `S3_FILE_BUCKET` → erro de hoje.
- [ ] **Step 2:** `cd apps/backend && pnpm test:unit -- env` → FAIL.
- [ ] **Step 3:** implementar em `env.ts` (`parseFeatures(value: string | undefined)`; `productionIssues`, `mercadoPagoIssues`, `melhorEnvioIssues` e o bloco de e-mail passam a receber as `features`).
- [ ] **Step 4:** unit inteiro, `pnpm typecheck` (com e sem `.medusa/types`), lint → verdes.
- [ ] **Step 5: Commit** `feat(backend): produção exige só o que a loja declara em STORE_FEATURES`.

### Task 3: Marca dos e-mails vem do perfil

**Files:**
- Modify: `apps/backend/src/lib/store-profile.ts` (campo `email`), `stores/yespack/profile.json`, `apps/backend/src/lib/email/templates/layout.tsx`, `apps/backend/src/lib/email/send-order-email.ts`, `apps/backend/src/modules/ses-notification/service.ts`, a rota que serve `/email/logo` e `apps/backend/src/lib/email/logo-png.ts`
- Create: `stores/yespack/email-logo.png` (o PNG de hoje, de `apps/backend/src/assets/email/yespack-logo.png`)
- Test: specs unitários de e-mail existentes

**Interfaces:**
- Produces: no perfil, `email?: { brandName: string; footer: string; logoFile: string; logoWidth: number; logoHeight: number }` (opcional: loja sem e-mail não precisa). Yespack: `brandName: "Yespack"`, `footer: "Yespack · Botucatu/SP"`, `logoFile: "email-logo.png"`, `139` × `32`.
- O logo passa a ser lido em tempo de execução de `dirname(STORE_PROFILE_PATH)/<logoFile>` (a imagem vai copiar `stores/` inteira para `/app/stores`, Task 4). Sem `email` no perfil, `/email/logo` responde 404. O `logo-png.ts` gerado sai.
- `fromName` do SES e o `ownerTo` padrão deixam de ter "Yespack" fixo: vêm de `profile.email.brandName` e de `EMAIL_OWNER_TO`.

- [ ] **Step 1: Testes que falham:** o HTML e o texto do e-mail de confirmação da Yespack renderizados com o perfil real são **idênticos** aos de antes da mudança (gravar a saída atual num fixture antes de mexer); um perfil falso com `brandName: "Loja Teste"` e `footer: "Loja Teste · Lisboa"` aparece no HTML e no `alt` do logo; `/email/logo` serve os bytes de `stores/yespack/email-logo.png` com `image/png`; perfil sem `email` → 404.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** unit, a suíte HTTP `order-emails`, typecheck e lint → verdes.
- [ ] **Step 5: Commit** `feat(backend): nome, rodapé e logo dos e-mails vêm do perfil da loja`.

### Task 4: Gerador de `compose.yml`, `Caddyfile` e `stores.tsv`, rodado na imagem

**Files:**
- Create: `infra/stores/src/generate.ts`, `infra/stores/src/cli.ts` (`generate --stores <dir> --out <dir>`), `infra/stores/test/generate.test.ts`, `infra/stores/test/fixtures/yespack-compose.yml` e `yespack-Caddyfile` (cópias exatas dos arquivos de hoje)
- Delete: `infra/host/compose.yml`, `infra/host/Caddyfile` (passam a ser gerados)
- Modify: `apps/backend/Dockerfile`, `infra/host/test/caddy-routes.sh`, `infra/host/test/caddy-compose.test.yml`, `infra/host/test/image-hygiene.sh` se citar os arquivos

**Interfaces:**
- Consumes: `loadStores`, `legacyNames` (Task 1).
- Produces:
  - `renderCompose(stores: StoreDeploy[]): string`: `caddy` e `redis` como hoje; por loja, `backend-<slug>` com `image: ${IMAGE:?IMAGE não definida}`, `init: true`, `mem_limit: <memLimit>`, `env_file` `${FACILE_ETC:-/etc/facilecommerce}/<slug>.env` (`format: raw`), `environment: { NODE_OPTIONS: "--max-old-space-size=<nodeHeapMb>" }`, `ports: ["127.0.0.1:<port>:9000"]`, `depends_on: [redis]`, logs no `logGroup` de `legacyNames` com stream `backend-<slug>`. Caddy e Redis mantêm o grupo `/facilecommerce/yespack`.
  - `renderCaddyfile(stores: StoreDeploy[]): string`: o bloco global, `origin_guard` e as regras de caminho de api/admin de hoje, um snippet `backend_<slug>` por loja e, por loja, os blocos `domains.api` e `domains.admin` com o `tls` da pasta da borda da zona (`/etc/facilecommerce/edge/origin.pem` na zona antiga, `/etc/facilecommerce/edge/<zone>/origin.pem` nas outras); o redirecionamento da porta 80 lista todos os hosts.
  - `renderStoresTsv(stores: StoreDeploy[]): string`: uma linha por loja, colunas separadas por tab e nesta ordem: `slug`, `port`, `database`, `ssmPrefix` (`/facilecommerce/<slug>/`), `dbSecretId` (`facilecommerce/db/<slug>`), `features` (no formato de `STORE_FEATURES`), `edgeDir` (`""` ou `<zone>`), `originCertParameter`, `originKeyParameter`.
  - O gerador também copia `stores/<slug>/host.env` para `<out>/<slug>.host.env`, acrescentando `STORE_SLUG=<slug>`, `STORE_PROFILE_PATH=/app/stores/<slug>/profile.json` e `STORE_FEATURES=<features>`.
  - Dockerfile: no estágio `build`, instalar também `@facilecommerce/infra-stores...`, copiar `stores/` e `infra/stores`, rodar `pnpm --filter @facilecommerce/infra-stores generate --stores /repo/stores --out /repo/host-gen`; na imagem final, `COPY stores /app/stores` (no lugar de só o perfil da Yespack), `COPY infra/host /opt/facile-host` e `COPY --from=build /repo/host-gen/ /opt/facile-host/`. `ENV STORE_PROFILE_PATH` sai do Dockerfile (vem do `<slug>.env`); o `medusa build` continua com os valores de exemplo da Yespack.

- [ ] **Step 1: Testes que falham:** `renderCompose([yespack])` e `renderCaddyfile([yespack])` iguais aos fixtures, exceto pelas diferenças abaixo, que o teste lista de forma explícita: `NODE_OPTIONS` passa do env para `environment` e o `env_file` é o mesmo caminho. Com `[yespack, teste]` (teste na zona `yespack.com.br`, porta 9001, sem features): dois serviços com portas 9000 e 9001; `teste-api.yespack.com.br` e `teste-admin.yespack.com.br` com o tls antigo; `stores.tsv` com as duas linhas e as colunas acima; `teste.host.env` com `STORE_FEATURES=`. Com `makecub` na zona `makecub.co.uk`: tls em `/etc/facilecommerce/edge/makecub.co.uk/`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar. `caddy-routes.sh` passa a gerar o Caddyfile (yespack + uma loja `teste` de fixture) numa pasta temporária e acrescenta casos para `teste-api`/`teste-admin`, com o whoami como `backend-teste`.
- [ ] **Step 4:** `pnpm --filter @facilecommerce/infra-stores test`; `bash infra/host/test/caddy-routes.sh`; `docker build -f apps/backend/Dockerfile -t facile-backend:local .` e `bash infra/host/test/image-hygiene.sh facile-backend:local`; conferir que `/opt/facile-host` da imagem tem `compose.yml`, `Caddyfile`, `stores.tsv`, `yespack.host.env`, `deploy.sh`; shellcheck.
- [ ] **Step 5: Commit** `feat(infra): compose, Caddyfile e lista de lojas gerados na imagem`.

### Task 5: `deploy.sh` para várias lojas, com usuário de banco por loja

**Files:**
- Modify: `infra/host/deploy.sh`, `infra/host/test/deploy.test.sh`
- Create: `infra/host/db-user.sql`, `infra/host/drop-store.sh`, `infra/host/test/db-user.test.sh`, `infra/host/test/drop-store.test.sh`
- Modify: `.github/workflows/ci.yml` (rodar `db-user.test.sh` no job `ci`, contra o Postgres do serviço, e os dois testes novos no passo "Testes da configuração do servidor"; shellcheck já cobre `infra/host/*.sh`)

**Interfaces:**
- Consumes: `stores.tsv` e `<slug>.host.env` da release (Task 4).
- Produces:
  - `deploy.sh <sha> <image-uri>`: mantém as exigências de hoje (`AWS_REGION`, `DB_SECRET_ID` do mestre, `DB_HOST`, `ORIGIN_SECRET_PARAM`); `SSM_PREFIX` passa a ser opcional e ignorado. Para cada linha de `stores.tsv`: lê `ssmPrefix` por `get-parameters-by-path`, lê o segredo `dbSecretId` (`username`/`password`), monta `<slug>.env` = `<slug>.host.env` + parâmetros + `DATABASE_URL` com o **usuário da loja** e o `database`. Certificados: grava cada par distinto de `originCertParameter`/`originKeyParameter` em `edge/<edgeDir>/origin.pem` e `origin-key.pem` (`edge/origin.pem` na zona antiga). `managed` passa a ser calculado da lista, para a volta em falha restaurar tudo.
  - Banco, como mestre, para cada loja: `psql -v db=<database> -v app_user=<usuário> -v app_password=<senha> -f db-user.sql` (a senha pela variável do psql lida da entrada, nunca na linha de comando do host; o teste confere). Depois `migrate` e `seed` em `compose run backend-<slug>`, já com o usuário da loja.
  - `db-user.sql`, idempotente: cria o papel com `LOGIN` se faltar, senão `ALTER ROLE ... PASSWORD` (suporta rotação); `GRANT <app_user> TO CURRENT_USER` (no RDS, o mestre precisa ser membro para passar a posse); cria o banco com `OWNER <app_user>` se faltar, senão `ALTER DATABASE ... OWNER TO`; `REVOKE CONNECT ... FROM PUBLIC` e `GRANT CONNECT ... TO <app_user>`; no banco da loja (`\connect`), passa para o novo dono o schema `public` e cada tabela, sequência, view, view materializada, função e tipo **que pertençam ao mestre**, com `ALTER ... OWNER TO` num bloco `DO`. **Não usar `REASSIGN OWNED`**: ele troca também o dono de bancos inteiros de outras lojas.
  - Subida: `up` e depois `wait_health` em `127.0.0.1:<port>` de **cada** loja; a primeira que não responder em `HEALTH_TIMEOUT` → `die "loja <slug>: o /health não respondeu 200 em ...s"`, e o `restore` de hoje volta arquivos e containers de todas.
  - `drop-store.sh <slug> <database> <app_user>` (roda na EC2 como root, pelo SSM): para e remove o container `backend-<slug>` se existir, apaga `<slug>.env`, como mestre `DROP DATABASE IF EXISTS ... WITH (FORCE)` e `DROP ROLE IF EXISTS`. Recusa `yespack` (mensagem: "a loja yespack não é removida por este script").

- [ ] **Step 1: Testes que falham** em `deploy.test.sh` (docker, aws e curl falsos, como hoje), com uma release de duas lojas (`yespack` 9000, `teste` 9001): os dois `.env` têm o `DATABASE_URL` com o usuário e o banco de cada loja; o psql é chamado duas vezes com `db-user.sql`; migrate e seed rodam em `backend-yespack` e `backend-teste`; nenhum segredo falso aparece na saída nem nas chamadas; `/health` da 9001 falhando → saída contém `loja teste`, os dois `.env` e os certificados voltam ao que eram e a release anterior sobe de novo; `SSM_PREFIX` ausente não quebra. Em `db-user.test.sh` (Postgres real): criar como mestre o banco `fc_yespack` com uma tabela, uma sequência e uma view; rodar `db-user.sql` **duas vezes**; conferir que `fc_yespack_app` é dono do banco e dos objetos, que consegue criar tabela, que não conecta num segundo banco `fc_outro` e que a senha nova da segunda rodada vale. Em `drop-store.test.sh`: recusa `yespack`; com `teste`, chama o `DROP DATABASE` e o `DROP ROLE` certos.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `bash infra/host/test/deploy.test.sh`, `bash infra/host/test/drop-store.test.sh`, `db-user.test.sh` contra o Postgres local (`facilecommerce-dev-postgres`, porta 5432) e shellcheck → verdes.
- [ ] **Step 5: Commit** `feat(infra): deploy de várias lojas, cada uma com o seu usuário de banco`.

### Task 6: CDK por loja

**Files:**
- Modify: `infra/cdk/bin/app.ts`, `infra/cdk/lib/store-stack.ts`, `infra/cdk/lib/shared-stack.ts`, `infra/cdk/package.json` (dependência `@facilecommerce/infra-stores`: `workspace:*`)
- Test: `infra/cdk/test/store-stack.test.ts`, `infra/cdk/test/shared-stack.test.ts`

**Interfaces:**
- Consumes: `loadStores`, `legacyNames`.
- Produces:
  - `app.ts`: `for (const store of loadStores(<raiz>/stores)) new StoreStack(app, \`FacileStore-${store.slug}\`, { env, shared, store })`.
  - `StoreStackProps.store: StoreDeploy` (no lugar de `slug: "yespack"`). Domínios, origens do CORS e e-mail saem do `deploy.json`. Com `features.files === "s3"`: bucket e `FilesAccess` como hoje. Com `features.email`: identidade, conjunto e `EmailAccess` como hoje, e os parâmetros de DNS em `legacyNames().dnsParameterPrefix`. `ADMIN_PUBLIC_URL`/`BACKEND_PUBLIC_URL` sempre; `S3_*` só com s3; `EMAIL_*`/`SES_*` só com e-mail. Novo em toda loja: `secretsmanager.Secret` `facilecommerce/db/<slug>` (`{"username":"fc_<slug>_app","password":<40 caracteres, sem pontuação>}`) e uma política `facilecommerce-<slug>-db` no papel da instância com `secretsmanager:GetSecretValue` nele. Loja fora da zona antiga: `logs.LogGroup` `/facilecommerce/<slug>` (duas semanas, `RETAIN_ON_UPDATE_OR_DELETE`).
  - `SharedStack`, papel da instância: o `Allow` de SSM passa de `/facilecommerce/yespack*` para `parameter/facilecommerce/*`; o `Deny` com `notResources` passa a `parameter/facilecommerce/*`; e um `Deny` novo, explícito, em `parameter/facilecommerce/cloudflare/*`. O grupo de logs da Yespack fica onde está.

- [ ] **Step 1: Testes que falham:** para a Yespack, o template tem os mesmos IDs lógicos e nomes físicos de antes (bucket, conjunto do SES, identidade, cada `AWS::SSM::Parameter` com o mesmo `Name`; conferir por lista explícita) e ganha só o segredo e a política de banco; para `teste` (sem features, zona `yespack.com.br`): sem bucket, sem SES, com segredo, com grupo de logs `/facilecommerce/teste`; no papel da instância, o `Deny` em `parameter/facilecommerce/cloudflare/*` existe e o `Allow` não cita `yespack`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `pnpm --filter @facilecommerce/infra-cdk test`, typecheck e `pnpm --filter @facilecommerce/infra-cdk synth` (sem credencial: só síntese; a conta está fixa em `app.ts`) → verdes.
- [ ] **Step 5: Commit** `feat(infra): uma pilha do CDK por loja, com o segredo do usuário de banco`.

### Task 7: Script da Cloudflare por zona

**Files:**
- Modify: `infra/cloudflare/src/desired.ts`, `main.ts`, `secrets.ts`, `plan.ts` e `api.ts` no que for preciso; `infra/cloudflare/package.json` (dependência `@facilecommerce/infra-stores`)
- Test: os testes existentes de `infra/cloudflare/test/`

**Interfaces:**
- Consumes: `loadStores`, `storesInZone`, `legacyNames`.
- Produces:
  - `--zone <zona>` (padrão `yespack.com.br`: o comando de hoje continua igual). `desiredState` recebe as lojas da zona. Registros A para `api` e `admin` de cada loja; CNAME da Vercel e os aplicativos `homolog`/`homolog-acme` só para lojas com `storefront.host`; aplicativo do admin `<accessAppPrefix>-admin` por loja; e-mail (SES, MX e SPF do Google, DMARC) só para lojas com `features.email`, lendo o DNS do SES em `dnsParameterPrefix`. As regras de SSL e do cabeçalho de origem listam todos os hosts da zona.
  - Certificado de origem por zona: hostnames = `api` e `admin` de todas as lojas da zona. A lista emitida fica em `originCertHostnamesParameter`; se o parâmetro não existir e o certificado existir, vale `[api.yespack.com.br, admin.yespack.com.br]`. Lista diferente → ação nova `reissue-origin-cert`: emite um certificado novo e grava cert, chave e lista no SSM (`--overwrite`), avisando que o antigo continua válido e pode ser revogado no painel. A simulação mostra a ação sem emitir.
  - Com `--zone yespack.com.br` e só a Yespack em `stores/`, o plano contra o estado atual mostra "Nada a fazer" (o teste reproduz o estado atual).

- [ ] **Step 1: Testes que falham:** o estado desejado da Yespack sozinha é igual ao de hoje (comparar com o objeto atual); com `teste` na mesma zona, aparecem os registros e o aplicativo do admin do teste, as regras listam os quatro hosts e o plano tem `reissue-origin-cert` com os quatro nomes; uma zona sem lojas → erro "nenhuma loja na zona ..."; `teste` sem e-mail não gera registro de e-mail.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `pnpm --filter @facilecommerce/infra-cloudflare test` e typecheck → verdes.
- [ ] **Step 5: Commit** `feat(infra): script da Cloudflare por zona, com o certificado de todas as lojas dela`.

### Task 8: `new-store`, `init-secrets` por loja e `docs/stores.md`

**Files:**
- Create: `infra/stores/src/new-store.ts`, `infra/stores/templates/profile.json`, `infra/stores/templates/host.env`, `infra/stores/test/new-store.test.ts`, `infra/scripts/new-store` (bash, chama `pnpm --filter @facilecommerce/infra-stores new-store -- "$@"`), `docs/stores.md`
- Modify: `infra/scripts/init-secrets.sh` (argumento opcional `<slug>`, padrão `yespack`; o segredo de origem continua), `infra/scripts/test/init-secrets.test.sh`

**Interfaces:**
- Consumes: `loadStores`, `StoreDeploySchema`.
- Produces:
  - `new-store <slug> --zone <zona> --api <host> --admin <host> [--storefront <host>]`: recusa slug existente ou inválido; escolhe `port` = maior porta + 1 e `database` = `fc_<slug>`; `memLimit: "600m"`, `nodeHeapMb: 400`; `features` todas desligadas e `email: null`; grava `stores/<slug>/deploy.json`, `host.env` (CORS a partir dos hosts) e `profile.json` do modelo (com `slug`, `storeName` e `publishableKeyTitle` preenchidos); valida tudo com `loadStores` antes de gravar; depois roda `bash infra/scripts/init-secrets.sh <slug>` e imprime os próximos passos do `docs/stores.md`. Com `--dry-run`, só mostra o que gravaria.
  - `docs/stores.md`: criar (o `new-store`; conferir e editar o perfil; commit da pasta; `cdk deploy FacileStore-<slug>`; `pnpm --filter @facilecommerce/infra-cloudflare apply --zone <zona>`; push para o main, que faz o deploy; criar o usuário do admin com `medusa user` pelo SSM; conferir `/health`, Store API e admin) e remover (`cdk destroy FacileStore-<slug>`; apagar `/facilecommerce/<slug>/*`; `drop-store.sh` pelo SSM; apagar a pasta e dar push; na Cloudflare, apagar à mão os registros A e o aplicativo do Access da loja, porque o script não apaga). Também: o perfil ainda só aceita endereço do Brasil (UF de 2 letras e CEP de 8 dígitos): uma loja de outro país precisa estender `StoreProfileSchema` (Fase 7).

- [ ] **Step 1: Testes que falham:** `new-store teste --zone yespack.com.br --api teste-api.yespack.com.br --admin teste-admin.yespack.com.br` numa cópia temporária de `stores/` grava os três arquivos, com `port: 9001` e `database: "fc_teste"`, e `loadStores` aceita o resultado; `new-store yespack ...` → erro; `--dry-run` não grava; `init-secrets.test.sh` cobre o slug (cria `/facilecommerce/teste/JWT_SECRET` etc. no aws falso).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** testes, typecheck, shellcheck → verdes.
- [ ] **Step 5: Commit** `feat(infra): script new-store e guia de lojas`.

### Task 9: Sentry sem dados pessoais e logs sem dados pessoais

**Files:**
- Create: `packages/observability/` (`@facilecommerce/observability`: `src/scrub.ts`, `src/index.ts`, `test/scrub.test.ts`, vitest)
- Modify: `apps/backend/instrumentation.ts`, `apps/backend/src/api/middlewares.ts` (`errorHandler`), `apps/backend/package.json` (`@sentry/node`, `@facilecommerce/observability`)
- Modify: `apps/store-yespack` (`@sentry/nextjs`: `instrumentation.ts`, `instrumentation-client.ts`, `next.config.js` com `withSentryConfig` **sem envio de source maps**, `src/app/global-error.tsx` capturando o erro)
- Create: `apps/backend/src/lib/log/safe-error.ts` e o teste
- Modify: `apps/backend/src/api/**/mercadopago-webhook*`, `apps/backend/src/**/sync-option-attributes.ts`, `apps/backend/src/**/recalculate-wholesale-on-price-change.ts` e o que o levantamento achar
- Modify: `.github/workflows/ci.yml` (`pnpm --filter @facilecommerce/observability test`)

**Interfaces:**
- Produces:
  - `scrubEvent<T extends SentryLikeEvent>(event: T): T`: apaga `user`, `request.cookies`, `request.headers`, `request.data`, `request.query_string`; tira a query das URLs (`request.url`, breadcrumbs); troca por `[removido]` e-mail, CPF/CNPJ (com e sem pontuação), telefone brasileiro, CEP e tokens longos (≥ 24 caracteres alfanuméricos) em mensagens, valores de exceção, breadcrumbs, `extra` e `contexts`, em qualquer profundidade; chaves com nome sensível (`email`, `cpf`, `document`, `phone`, `address*`, `postal_code`, `token`, `secret`, `password`, `authorization`) têm o valor removido.
  - Backend: `Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.SENTRY_ENVIRONMENT ?? "homolog", tracesSampleRate: 0, sendDefaultPii: false, beforeSend: scrubEvent, beforeBreadcrumb })` só com `SENTRY_DSN`; o `errorHandler` captura erros de status ≥ 500 (ou sem status) e delega ao `errorHandler` padrão do Medusa. Conferir no `AGENTS.md` do `@medusajs/framework` instalado como `instrumentation.ts` e `errorHandler` funcionam nesta versão. `SENTRY_DSN` e `SENTRY_ENVIRONMENT` entram em `env.ts` como opcionais.
  - Loja: `NEXT_PUBLIC_SENTRY_DSN` e `SENTRY_ENVIRONMENT`, mesmo `beforeSend`, sem replay e sem tracing.
  - `describeExternalError(error: unknown): string`: só `name`, `code` e `status`/`statusCode` quando existem (ex. `"MercadoPagoError code=invalid_token status=401"`), nunca `message` nem corpo.
  - Levantamento: `rg -n "logger\.(info|warn|error|debug)" apps/backend/src` e revisão de cada chamada que interpola e-mail, documento, telefone, endereço, `error.message` de serviço externo ou objeto inteiro de pedido/cliente. Registrar no relatório da task a lista do que foi trocado.

- [ ] **Step 1: Testes que falham:** `scrubEvent` num evento com `user.email`, exceção `"Falha para joao@ex.com CPF 123.456.789-09"`, breadcrumb com URL `?token=abc...`, `extra.address.address_1` e `contexts.customer.phone` → nenhum desses valores aparece em `JSON.stringify(resultado)`, e a estrutura do evento continua; `describeExternalError` num erro com `message` contendo um e-mail → sem o e-mail; um teste HTTP do backend em que uma rota de teste lança erro 500 com `SENTRY_DSN` de transporte falso → um evento capturado, já limpo.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** unit e HTTP do backend, testes e build da loja, testes do pacote, typecheck, lint → verdes.
- [ ] **Step 5: Commit** (dois commits: Sentry; logs) `feat: Sentry sem dados pessoais no backend e na loja` e `fix(backend): logs sem mensagem crua de serviço externo`.

### Task 10: Runbook, permissão de restauração e documentação

**Files:**
- Create: `docs/runbook.md`
- Modify: `infra/iam/facilecommerce-deploy-policy.json` (Sid novo `RestauracaoDeTeste`), `docs/operacao/homologacao.md`, `docs/architecture.md`, `README.md`, `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`

**Interfaces:**
- Produces:
  - `RestauracaoDeTeste`: `rds:RestoreDBInstanceToPointInTime` em `db:facilecommerce` e `db:facilecommerce-restore-*` e nos recursos `subgrp:*`, `og:*`, `pg:*`; `rds:AddTagsToResource` e `rds:DeleteDBInstance` só em `db:facilecommerce-restore-*`; `rds:DescribeDBInstances` e `rds:DescribeDBSubnetGroups` sem escopo. Nenhuma outra permissão muda. O responsável aplica a política.
  - `docs/runbook.md`: deploy; rollback (`workflow_dispatch` com o SHA); restauração do backup (comandos `aws rds restore-db-instance-to-point-in-time` para `facilecommerce-restore-<AAAAMMDD>`, com o mesmo grupo de sub-redes e de segurança do RDS, classe `db.t4g.micro`, sem acesso público e com a tag `project=facilecommerce`; conferência pela EC2 via `ssm send-command` com `psql` contando pedidos e tabelas em `fc_yespack`, comparando com o banco no ar; `aws rds delete-db-instance --skip-final-snapshot --delete-automated-backups`); rotação de JWT, cookie, segredo da loja, segredo de origem, Mercado Pago, Melhor Envio, token da Cloudflare, senha do mestre do RDS e de cada usuário de loja (gerar nova no Secrets Manager e fazer deploy: o `db-user.sql` aplica); nova loja (aponta para `docs/stores.md`); o que fazer em cada alarme; e o Sentry (onde ficam os DSN, como trocar). Aponta para `homologacao.md` em vez de repetir.
  - Roadmap: 5b feita no código, com aceite pendente; a pendência "usuário de banco só da loja" sai da Fase 6 (feita aqui); o `health-metric.sh` e o alarme só cobrem a Yespack (pendência menor: o user data não reaplica).

- [ ] **Step 1:** escrever. Conferir que todo comando do runbook cita nomes que existem no código (pilhas, parâmetros, segredos, scripts). `python3 -m json.tool infra/iam/facilecommerce-deploy-policy.json` passa.
- [ ] **Step 2: Commit** `docs: runbook, guia de lojas e permissão para restaurar o backup`.

### Task 11 (controlador, com o responsável, depois do merge): aceite na homologação

Cada passo pago, de IAM, de serviço externo ou de publicação só com aprovação explícita.

1. Responsável aplica a política de IAM nova (Task 10).
2. `cdk diff` de `FacileShared` e `FacileStore-yespack`: só acréscimos e alterações sem substituição. Com aprovação, `cdk deploy` dos dois.
3. Push do main → deploy. Conferir no banco que `fc_yespack` e os objetos pertencem a `fc_yespack_app`, e repetir um pedido de teste `APRO` de ponta a ponta (e-mail incluído).
4. Sentry: responsável cria a conta e os dois projetos; DSN no SSM (`/facilecommerce/yespack/SENTRY_DSN`) e no Vercel; erro forçado no backend e na loja aparece sem dado pessoal.
5. Medir a memória da Yespack (`docker stats`). Se não couber com a loja `teste` (600m), baixar `memLimit`/`nodeHeapMb` da Yespack em `stores/yespack/deploy.json` num commit à parte **antes** do teste (ajuste de memória, não parte da criação da loja).
6. Loja `teste`: `new-store teste --zone yespack.com.br --api teste-api.yespack.com.br --admin teste-admin.yespack.com.br`; seguir o `docs/stores.md` até `/health`, Store API e admin responderem, com a Yespack no ar ao lado. Depois remover pelo guia.
7. Restauração do backup pelo runbook; conferir; apagar a instância temporária no mesmo dia.
8. Registrar o aceite no roadmap; merge, push e próxima fase pela regra de sempre.
