# Fase 5a: Homologação na AWS e na Vercel (plano de implementação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pôr o backend Medusa (com o admin) numa conta AWS própria e a loja Next.js na Vercel, atrás da Cloudflare. O resultado é um ambiente de homologação com endereço fixo para o webhook do Mercado Pago, que vira a produção no lançamento.

**Architecture:** O AWS CDK cria duas stacks:
- uma compartilhada, `FacileShared`: VPC sem NAT, EC2 t4g.small com Docker, RDS Postgres, ECR, o papel OIDC do GitHub e os alarmes;
- uma por loja, `FacileStore-yespack`: bucket S3 e permissões do caminho SSM.

O backend roda numa imagem arm64 que leva junto a própria configuração de servidor (compose, Caddyfile, script de deploy). O deploy funciona assim:
1. O GitHub Actions envia a imagem ao ECR.
2. O GitHub Actions manda, por SSM, `facile-deploy <sha>`.
3. A EC2 extrai a configuração dessa imagem, migra o banco e troca o serviço.

O rollback é o mesmo comando com um SHA anterior.

Na Cloudflare, um script re-executável configura DNS, certificado de origem, SSL estrito, um cabeçalho secreto de origem e o Access.

**Tech Stack:**
- Medusa 2.25.5, Node 22, pnpm (versão do `packageManager`);
- Next.js 16 (Vercel);
- AWS CDK v2 (TypeScript);
- Docker (arm64, Amazon Linux 2023 na EC2), Docker Compose, Caddy 2, Redis 7;
- GitHub Actions (executor `ubuntu-24.04-arm`);
- API v4 da Cloudflare;
- Vitest (CDK e script da Cloudflare), Jest (backend).

**Spec:** `docs/superpowers/specs/2026-12-30-fase-5a-homologacao-design.md` (aprovado em 2026-12-30).

## Global Constraints

**Conta, região e perfil:**
- Conta AWS `887970540108` (`facilecommerce`), região `us-east-1`.
- Todo comando AWS local usa `AWS_PROFILE=facilecommerce`. Nunca os perfis `default` ou `admin`, nunca a conta do FacilWork (`542672133452`).
- Tag `project=facilecommerce` em todos os recursos AWS. Nomes com o prefixo `facilecommerce`.
- **Não criar recurso pago fora desta lista sem aprovação:**
  - EC2 t4g.small com Elastic IP;
  - RDS db.t4g.micro, 20 GB gp3, Single-AZ;
  - S3, ECR, SSM Parameter Store (tier Standard);
  - um segredo no Secrets Manager (a senha mestre do RDS);
  - CloudWatch Logs (14 dias), uma métrica customizada e até 6 alarmes, SNS.
- Proibidos: NAT Gateway, load balancer, Multi-AZ.

**Endereços:**

| Endereço | Acesso |
|---|---|
| `api.yespack.com.br` | Aberto |
| `admin.yespack.com.br` | Access |
| `homolog.yespack.com.br` | Access, loja na Vercel |

`yespack.com.br` e `www` não são tocados.

**Segredos no SSM, sempre SecureString:**
- `/facilecommerce/yespack/JWT_SECRET`
- `/facilecommerce/yespack/COOKIE_SECRET`
- `/facilecommerce/yespack/STORE_SERVER_SECRET`
- `/facilecommerce/yespack/MERCADOPAGO_ACCESS_TOKEN`
- `/facilecommerce/yespack/MERCADOPAGO_WEBHOOK_SECRET`
- `/facilecommerce/edge/origin-auth-secret`
- `/facilecommerce/edge/origin-cert`
- `/facilecommerce/edge/origin-key`
- `/facilecommerce/cloudflare/api-token`

**Configuração não secreta no SSM (String):**
- `/facilecommerce/config/alarm-email`
- `/facilecommerce/config/access-emails` (lista separada por vírgula)

**Senha do RDS:** Secrets Manager `facilecommerce/rds-master`, gerada pelo CDK.

**Cabeçalhos:**
- `x-facile-origin-auth`: posto pela Cloudflare em toda requisição aos três endereços, conferido pelo Caddy e pelo middleware da loja;
- `x-facile-client-ip` e `x-facile-store-secret`: postos pelo servidor da loja nas chamadas ao backend.

**Variáveis novas do backend:**
- `S3_FILE_BUCKET`, `S3_FILE_URL`, `S3_REGION`;
- `STORE_SERVER_SECRET`, com 32 caracteres ou mais em produção;
- `FACILE_BUILD`, só no `RUN` do build da imagem, nunca em `ENV`;
- `DEMO_SEED_ALLOW_PRODUCTION`, que vale só quando é exatamente `homologacao`.

**Variáveis novas da loja**, só no servidor, nunca `NEXT_PUBLIC_`:
- `STORE_SERVER_SECRET`
- `ORIGIN_AUTH_SECRET`

**Servidor:**

| Item | Valor |
|---|---|
| Imagem | ECR `facilecommerce/backend`, tag = SHA completo do commit, retenção das últimas 10 |
| Projeto compose | `facilecommerce` |
| Serviços | `caddy`, `redis`, `backend-yespack` |
| Backend | escuta só em `127.0.0.1:9000` e na rede interna |
| Comando de deploy | `/opt/facilecommerce/bin/facile-deploy <sha>` |
| Releases | `/opt/facilecommerce/releases/<sha>/` |
| Release ativa | link `/opt/facilecommerce/current` |
| Ambiente | `/etc/facilecommerce/yespack.env`, root, modo 600 |
| Perfil da loja na imagem | `/app/stores/yespack/profile.json` (é o `STORE_PROFILE_PATH`) |
| Banco da loja | `fc_yespack`, na instância RDS |

**Papel do GitHub:**
- `arn:aws:iam::887970540108:role/facilecommerce-github-deploy`, escrito no workflow (ID de conta não é segredo);
- a trust aceita só `repo:davidncuba/facilecommerce:ref:refs/heads/main`.

**Regras de trabalho:**
- Nunca ler, imprimir ou procurar dentro de arquivos `.env*`.
- Nenhum segredo em Git, CDK, imagem, log do Actions ou saída de script. Os scripts nunca imprimem valores do SSM.
- O repositório é público.
- O `tsc` do backend precisa passar também com `apps/backend/.medusa/types` movido para fora.
- Stage de arquivos sempre por caminho.
- Nada em `packages/ui` muda.

**Nada de recurso real nas Tasks 1 a 8:** `cdk deploy`, `cdk bootstrap`, a aplicação do script da Cloudflare e qualquer escrita na AWS, na Cloudflare ou na Vercel só acontecem na Task 9, feita pelo controlador junto com o responsável. Nas Tasks 1 a 8 vale só `cdk synth` e o modo de simulação do script da Cloudflare, que não chama a API.

## Review Focus

1. **Login do admin atrás de Caddy e Cloudflare:** o cookie de sessão precisa sair `Secure` e o login funcionar em `https://admin.yespack.com.br/app`. O Express usa `trust proxy 1`, e o Caddy é o único salto. Um admin que carrega mas não loga é a falha mais provável. Teste na Task 4: no ensaio de rotas do Caddy, `X-Forwarded-Proto: https` chega ao backend.
2. **Contornar a Cloudflare:** alguém pode apontar uma zona própria da Cloudflare para o IP da EC2, ou acessar a Vercel direto pelo host, e pular o Access. Sem `x-facile-origin-auth` correto, a resposta deve ser 403. Testes na Task 2 (middleware da loja) e na Task 4 (Caddy).
3. **IP do cliente forjado:** quem chama `api` direto e manda `x-facile-client-ip` sem o segredo certo deve ser contado pelo IP real da conexão (o `CF-Connecting-IP`, que o Caddy grava no `X-Forwarded-For`). Teste na Task 2.
4. **Deploy que falha no meio:** se a migração ou o `/health` falhar, a release anterior continua no ar, ou volta, e o job do GitHub termina vermelho. Teste na Task 4: `deploy.sh` com `/health` falhando religa a release anterior, conferido por um teste de shell com comandos falsos.
5. **Imagem com segredo ou `.env`:** um `.env` local copiado para a imagem iria para o ECR. O build da imagem precisa recusar isso. Teste na Task 3: o job confere que a imagem não contém nenhum `.env*` nem `FACILE_BUILD` no ambiente.

---

## Decisões do plano (do autor do plano, para conferência)

- **Cabeçalho secreto de origem (`x-facile-origin-auth`).** O spec proíbe o admin e a loja de teste acessíveis sem o Access. Só restringir a porta 443 às faixas da Cloudflare não basta: qualquer conta da Cloudflare pode apontar para o IP da EC2, e a Vercel atende o domínio para quem a acessar direto. Uma Transform Rule da Cloudflare põe o cabeçalho com o segredo, e o Caddy e o middleware da loja recusam o que vier sem ele. As Transform Rules são grátis. O token da Cloudflare ganha a permissão de editar Transform Rules.
- **IP do cliente com segredo da loja, não `CF-Connecting-IP` direto.** A loja chama o backend pelo servidor da Vercel. Para o Caddy, o `CF-Connecting-IP` dessas chamadas é o IP da Vercel, e não o do cliente. Então:
  - o Caddy grava `X-Forwarded-For` = `CF-Connecting-IP`, o IP de quem conectou na Cloudflare;
  - o backend só aceita `x-facile-client-ip` quando `x-facile-store-secret` confere com `STORE_SERVER_SECRET` (comparação em tempo constante);
  - na loja, o IP do cliente vem de `cf-connecting-ip`, porque a loja também fica atrás da Cloudflare.

  Isso refina o "sobrescreve `X-Forwarded-For` com `CF-Connecting-IP`" do spec.
- **A imagem leva a própria configuração de servidor.** O compose, o Caddyfile e o `deploy.sh` vão dentro da imagem, em `/opt/facile-host`. Um rollback volta código e configuração juntos. Na EC2, o user data só instala o `facile-deploy`, pequeno e estável.
- **Senha do RDS no Secrets Manager** (cerca de US$ 0,40 por mês), gerada pelo CDK. Nenhuma pessoa vê ou digita essa senha. O `deploy.sh` monta o `DATABASE_URL`.
- **Alarme do `/health` com cron na EC2.** O cron envia a métrica `facilecommerce/BackendHealthy` a cada minuto, e o alarme dispara quando ela fica abaixo de 1 ou some por 5 minutos. O Route 53 Health Check e o CloudWatch Synthetics não passam o cabeçalho secreto, ou custam mais.
- **Elastic IP na EC2,** para o DNS não mudar quando a instância parar e voltar.
- **`FACILE_BUILD=1` no build da imagem.** Com ele, o `validateEnv` pula só as checagens de produção. O build passa valores de exemplo no próprio `RUN`.
- **`DEMO_SEED_ALLOW_PRODUCTION=homologacao`.** O spec permite os produtos fictícios na homologação, mas o seed de demonstração recusa `NODE_ENV=production`. A liberação é por variável com o valor exato, posta só no comando único, nunca no ambiente do serviço. Remover na Fase 6: entra no roadmap.
- **Reindexação do `product`** (item da 2c): não se aplica a um banco novo, criado já com a língua certa. Fica anotada no `homologacao.md` para um banco existente.
- **O `seed:store` roda em todo deploy, depois da migração.** Ele é idempotente e garante que a região de produção liste só o Mercado Pago. Isso cobre o M8 da 3b ("conferir que a região não lista `pp_system_default`").
- **O script da Cloudflare** é TypeScript em `infra/cloudflare/`, roda com `tsx`, simula por padrão e só escreve com `--apply`.
- **O pacote do CDK** (`infra/cdk`) e o do script da Cloudflare (`infra/cloudflare`) entram no workspace do pnpm (`infra/*` no `pnpm-workspace.yaml`), com scripts `test` e `typecheck` que o CI já roda pelo turbo.

---

## Mapa de arquivos

**Backend:**
- `apps/backend/src/lib/config/env.ts`: validações novas.
- `apps/backend/src/lib/config/modules.ts`: módulo de arquivos S3.
- `apps/backend/src/lib/rate-limit.ts`: `clientIp`.
- `apps/backend/src/lib/seed/assert-demo-seed-allowed.ts`
- `apps/backend/src/lib/seed/seed-store.ts`: `metadata.profile_slug`.
- `apps/backend/src/scripts/seed-store.ts` (novo).
- `apps/backend/package.json`: script `seed:store`.
- `apps/backend/Dockerfile`
- `.dockerignore`

**Loja:**
- `apps/store-yespack/src/middleware.ts`: cabeçalho de origem.
- `apps/store-yespack/src/lib/yespack/client-ip.ts`
- `apps/store-yespack/src/lib/yespack/backend-headers.ts` (novo): cabeçalhos das chamadas ao backend, usado pelas três chamadas que hoje montam `x-forwarded-for`.

**Servidor:**
- `infra/host/compose.yml`
- `infra/host/Caddyfile`
- `infra/host/deploy.sh`
- `infra/host/yespack.env`: configuração não secreta.
- `infra/host/health-metric.sh`
- `infra/host/test/`

**Infraestrutura e CI:**
- `infra/cdk/`: app, stacks, testes.
- `infra/cloudflare/`: script e testes.
- `infra/iam/facilecommerce-deploy-policy.json`
- `.github/workflows/ci.yml`: jobs `image` e `deploy`.
- `pnpm-workspace.yaml`

**Documentação:**
- `docs/operacao/homologacao.md`
- `docs/operacao/pnpm-audit.md`
- o roadmap

---

### Task 1: Backend pronto para produção (ambiente, S3, seed)

**Files:**
- Modify: `apps/backend/src/lib/config/env.ts`, `apps/backend/src/lib/config/modules.ts`, `apps/backend/src/lib/seed/assert-demo-seed-allowed.ts`, `apps/backend/src/lib/seed/seed-store.ts`, `apps/backend/package.json`, `apps/backend/.env.template` (só nomes, sem valores, por edição com `sed` ou script, sem ler o arquivo para a saída), `apps/backend/integration-tests/setup` ou `test-env.js` (valores só de teste, se as novas exigências quebrarem os testes)
- Create: `apps/backend/src/scripts/seed-store.ts`
- Test: `apps/backend/src/lib/config/__tests__/env.unit.spec.ts` (estender), `apps/backend/src/lib/config/__tests__/modules.unit.spec.ts` (estender ou criar), `apps/backend/src/lib/seed/__tests__/assert-demo-seed-allowed.unit.spec.ts`

**Interfaces:**
- **Produces:**
  - `AppEnv.files?: { bucket: string; fileUrl: string; region: string }`, presente quando `S3_FILE_BUCKET` existe;
  - `AppEnv.storeServerSecret?: string`;
  - o script `pnpm run seed:store` (`medusa exec ./src/scripts/seed-store.ts`), idempotente, que imprime os pagamentos da região;
  - `assertDemoSeedAllowed(nodeEnv, allowProduction?: string)`.

- [ ] **Step 1: Write the failing tests** em `env.unit.spec.ts`, cada um com a mensagem esperada:
  - `NODE_ENV` ausente → erro `NODE_ENV: é obrigatória`.
  - Produção com `STORE_CORS=/.*/` (forma de regex) → erro citando `STORE_CORS` e regex. Uma origem `https://homolog.yespack.com.br` passa.
  - Produção com `MERCADOPAGO_API_URL=http://127.0.0.1:9877` → erro. Ausente ou `https://api.mercadopago.com` passa.
  - Produção com `STORE_PUBLIC_URL=http://homolog.yespack.com.br` → erro "precisa ser https".
  - Produção sem `S3_FILE_BUCKET`, `S3_FILE_URL` ou `S3_REGION` → erro para cada um.
  - Produção com `STORE_SERVER_SECRET` com menos de 32 caracteres ou com marcador público → erro.
  - `NODE_ENV=production` com `FACILE_BUILD=1` e valores de exemplo (`change-me…`) passa. O mesmo sem `FACILE_BUILD` falha.
  - Fora de produção, sem S3, `files` fica `undefined`. Com os três, `files` é `{ bucket, fileUrl, region }`.

  Em `modules.unit.spec.ts`:
  - com `files`, a lista inclui `{ resolve: "@medusajs/medusa/file", options: { providers: [{ resolve: "@medusajs/medusa/file-s3", id: "s3", options: { bucket, file_url, region, authentication_method: "s3-iam-role" } }] } }`;
  - sem `files`, não inclui o módulo `file`.

  Em `assert-demo-seed-allowed.unit.spec.ts`:
  - `production` sem a liberação → lança;
  - `production` com `"homologacao"` → não lança;
  - `production` com `"sim"` → lança.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `cd apps/backend && npm run test:unit -- src/lib/config src/lib/seed`
  Expected: FAIL nos casos novos.

- [ ] **Step 3: Implementar.**
  - **No `env.ts`:**
    - `NODE_ENV` vira obrigatória.
    - Em `productionIssues`:
      - CORS em forma de regex, isto é, uma origem que começa e termina com `/`;
      - a URL do Mercado Pago;
      - `https` do `STORE_PUBLIC_URL`;
      - as três de S3;
      - `STORE_SERVER_SECRET`, pela mesma regra de `JWT_SECRET`.
    - `FACILE_BUILD === "1"` pula `productionIssues` e nada mais.
  - **Atualizar os ambientes que já existem para `NODE_ENV` obrigatória:**
    - `NODE_ENV: test` no `env` do job `ci` do `.github/workflows/ci.yml`. O comentário "NODE_ENV fica indefinido" sai.
    - O `test-env.js` dos testes, se ainda não define.
    - O nome no `.env.template` do backend.
  - **No `modules.ts`:** o módulo de arquivos quando há `files`. Confira as opções no `AGENTS.md` ou nos tipos de `@medusajs/file-s3` 2.25.5. Os nomes `authentication_method: "s3-iam-role"`, `file_url`, `bucket` e `region` estão no `s3-file.js` instalado.
  - **No `seed-store.ts`:** a loja (entidade `store`) é procurada primeiro por `metadata.profile_slug === profile.slug`, depois pelo nome. Quando falta, grava `metadata.profile_slug`.
  - **No `scripts/seed-store.ts`:** valida o ambiente, carrega o perfil, roda `seedStore` e imprime `Pagamentos da região: <lista>`.
  - **`seed-demo-products.ts`** passa `process.env.DEMO_SEED_ALLOW_PRODUCTION`.

- [ ] **Step 4: Rodar tudo.**
  Run:
  - `cd apps/backend && npm run test:unit && npm run test:integration:http -- integration-tests/http/seed* 2>/dev/null; npm run typecheck`;
  - o `tsc` sem `.medusa/types`: mover para o scratchpad, rodar `npm run typecheck`, devolver.

  Expected: tudo passa. Se uma spec HTTP do seed existir, ela passa. Se não existir, a integração completa roda na Task 8.

- [ ] **Step 5: Commit.**
  ```bash
  git add apps/backend/src/lib/config apps/backend/src/lib/seed apps/backend/src/scripts/seed-store.ts apps/backend/src/scripts/seed-demo-products.ts apps/backend/package.json apps/backend/.env.template .github/workflows/ci.yml
  git commit -m "feat(backend): ambiente de produção, arquivos no S3 e seed:store"
  ```

### Task 2: IP do cliente e cabeçalho de origem (backend e loja)

**Files:**
- Modify: `apps/backend/src/lib/rate-limit.ts`, `apps/store-yespack/src/lib/yespack/client-ip.ts`, `apps/store-yespack/src/middleware.ts`, as três chamadas que montam `x-forwarded-for` (`apps/store-yespack/src/modules/yespack/checkout/actions.ts:300`, `apps/store-yespack/src/lib/data/mercadopago.ts:27`, `apps/store-yespack/src/lib/yespack/quote.ts:44`), `apps/store-yespack/.env.template` (só nomes)
- Create: `apps/store-yespack/src/lib/yespack/backend-headers.ts`
- Test: `apps/backend/src/lib/__tests__/rate-limit.unit.spec.ts` (estender ou criar), `apps/store-yespack/src/lib/yespack/__tests__/backend-headers.test.ts`, `apps/store-yespack/src/__tests__/middleware.test.ts`

**Interfaces:**
- **Consumes:** `AppEnv.storeServerSecret` (Task 1).
- **Produces:**
  - Backend: `clientIp(req: MedusaRequest): string | undefined`.
  - Loja:
    - `clientIp(): Promise<string | null>`, que lê `cf-connecting-ip`, depois o primeiro `x-forwarded-for`, depois `x-real-ip`;
    - `backendHeaders(ip: string | null): Record<string, string>`, que devolve `{ "x-facile-client-ip": ip, "x-facile-store-secret": STORE_SERVER_SECRET }` quando há IP e segredo, e `{}` quando falta um dos dois.

- [ ] **Step 1: Write the failing tests.**
  - **Backend:**
    - com `STORE_SERVER_SECRET=s` e `x-facile-store-secret: s`, `x-facile-client-ip: 203.0.113.9` → `203.0.113.9`;
    - com o segredo errado ou ausente → o primeiro valor de `x-forwarded-for` (`198.51.100.7`);
    - sem nenhum cabeçalho → `req.ip`;
    - sem `STORE_SERVER_SECRET` configurado, `x-facile-client-ip` é ignorado.
  - **Loja, `backendHeaders`:**
    - com `STORE_SERVER_SECRET` e IP → os dois cabeçalhos;
    - sem segredo → `{}`.
  - **Loja, `clientIp`:** prefere `cf-connecting-ip`.
  - **Loja, middleware:**
    - com `ORIGIN_AUTH_SECRET=o` e sem `x-facile-origin-auth` → resposta 403 com corpo `Forbidden`;
    - com o valor certo → segue o fluxo atual do middleware;
    - sem `ORIGIN_AUTH_SECRET` (dev e testes) → segue sem conferir;
    - `/_next/static/...` e `/_next/image` não passam pela conferência (ficam fora do matcher ou da checagem).

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `cd apps/backend && npm run test:unit -- src/lib/__tests__/rate-limit` e `pnpm --filter @facilecommerce/store-yespack test -- backend-headers middleware`
  Expected: FAIL.

- [ ] **Step 3: Implementar.**
  - **Backend:** comparar com `crypto.timingSafeEqual`, tratando tamanhos diferentes. Atualizar o comentário do `clientIp`.
  - **Loja:** as três chamadas passam a usar `backendHeaders(await clientIp())` no lugar do `x-forwarded-for` montado à mão. O middleware confere o cabeçalho antes da lógica atual e mantém o matcher atual, salvo as exclusões acima.

- [ ] **Step 4: Rodar tudo.**
  Run: `cd apps/backend && npm run test:unit && npm run typecheck`; `pnpm --filter @facilecommerce/store-yespack test && cd apps/store-yespack && npx tsc --noEmit && pnpm lint`
  Expected: tudo passa. O teste instável conhecido (`quote-form`/`buy-box`) pode precisar de uma segunda rodada.

- [ ] **Step 5: Commit.**
  ```bash
  git add apps/backend/src/lib/rate-limit.ts apps/backend/src/lib/__tests__ apps/store-yespack/src/lib/yespack apps/store-yespack/src/middleware.ts apps/store-yespack/src/__tests__ apps/store-yespack/src/modules/yespack/checkout/actions.ts apps/store-yespack/src/lib/data/mercadopago.ts apps/store-yespack/.env.template
  git commit -m "feat: IP do cliente pela loja com segredo e cabeçalho de origem da Cloudflare"
  ```

### Task 3: Imagem Docker arm64 do backend e job `image` no CI

**Files:**
- Create: `apps/backend/Dockerfile`, `.dockerignore`, `infra/host/.gitkeep` (a pasta passa a existir; a Task 4 preenche)
- Modify: `.github/workflows/ci.yml` (job `image`)
- Test: o próprio job `image` (smoke test), mais `infra/host/test/image-hygiene.sh`

**Interfaces:**
- **Consumes:**
  - `FACILE_BUILD` (Task 1);
  - o script `seed:store` (Task 1).
- **Produces:**
  - **Imagem:**
    - `WORKDIR /app`, que contém o servidor de `.medusa/server` com as dependências de produção;
    - `ENV NODE_ENV=production STORE_PROFILE_PATH=/app/stores/yespack/profile.json`;
    - `CMD ["npx","medusa","start"]`, que escuta na porta 9000;
    - `/opt/facile-host/`, cópia de `infra/host/`;
    - usuário não root;
    - `medusa db:migrate` e `pnpm run seed:store`, ou o equivalente `npx medusa exec ./src/scripts/seed-store.js`, rodam dentro dela.
  - **Job `image`:** roda em push e em PR, no executor `ubuntu-24.04-arm`. Só faz push ao ECR em push no `main` (é a Task 6 que liga o push).

- [ ] **Step 1: Write the failing test.** `infra/host/test/image-hygiene.sh <imagem>` falha:
  - se `docker run --rm --entrypoint sh <imagem> -c 'find / -name ".env*" -not -path "/proc/*" 2>/dev/null'` listar qualquer arquivo;
  - se `docker inspect` mostrar `FACILE_BUILD` no `Config.Env`;
  - se o usuário for root;
  - se faltar `/app/stores/yespack/profile.json` ou `/opt/facile-host`.

- [ ] **Step 2: Rodar contra uma imagem inexistente e ver falhar.**
  Run: `bash infra/host/test/image-hygiene.sh facile-backend:none`
  Expected: sai com código diferente de 0 e mensagem clara.

- [ ] **Step 3: Implementar o Dockerfile e o `.dockerignore`.**
  - **Dockerfile:**
    - multi-stage, base `node:22-bookworm-slim` na versão do `.nvmrc`;
    - pnpm pela versão do `packageManager` (corepack);
    - instala com `--frozen-lockfile`, filtrando o backend;
    - o build roda `FACILE_BUILD=1 NODE_ENV=production <variáveis obrigatórias com valores de exemplo> pnpm exec medusa build` num único `RUN`;
    - o estágio final instala só as dependências de produção dentro de `.medusa/server`;
    - copia `stores/yespack/profile.json` e `infra/host/`.
  - **`.dockerignore`:** exclui `**/.env*` (exceto nada), `**/node_modules`, `**/.medusa`, `.git`, `apps/store-yespack`, `.superpowers`, `docs`.
  - **Execução local:** se o Docker local for x86, o build local usa `--platform linux/arm64` só se o QEMU existir. Senão, valide com uma build x86 local e deixe o arm64 para o CI.

- [ ] **Step 4: Job `image` no CI.**
  - `runs-on: ubuntu-24.04-arm`, com serviços Postgres 16 e Redis 7, como no job `ci`.
  - **Passos:**
    1. Build da imagem.
    2. `image-hygiene.sh`.
    3. `docker run` da imagem com `--network host`, `NODE_ENV=production` e valores só de CI, longos e sem marcador, inclusive S3 de exemplo, Mercado Pago de exemplo e `STORE_PUBLIC_URL=https://homolog.example`. Nesse container rodam `medusa db:migrate`, o `seed:store` e o `medusa start` em segundo plano.
    4. `curl` em `http://127.0.0.1:9000/health` até 200, com limite de 120 segundos.
    5. Os logs do container são impressos só em caso de falha.
  - Isso cobre o item da Fase 1: "job de CI que sobe `medusa start` a partir do build com `NODE_ENV=production`".

- [ ] **Step 5: Verificar.**
  - Run local: `docker build -f apps/backend/Dockerfile -t facile-backend:test . && bash infra/host/test/image-hygiene.sh facile-backend:test`
  - Run local: `docker run` de smoke igual ao do CI, contra o Postgres e o Redis de dev (portas 5432 e 6380, banco temporário `fc_image_smoke`, criado e apagado pelo teste).
  - Expected: `/health` 200 e higiene OK.
  - O job do CI é verificado no primeiro push (Task 8).

- [ ] **Step 6: Commit.**
  ```bash
  git add apps/backend/Dockerfile .dockerignore infra/host/test/image-hygiene.sh infra/host/.gitkeep .github/workflows/ci.yml
  git commit -m "feat(infra): imagem arm64 do backend e smoke test em produção no CI"
  ```

### Task 4: Configuração do servidor (compose, Caddy, deploy, métrica de saúde)

**Files:**
- Create: `infra/host/compose.yml`, `infra/host/Caddyfile`, `infra/host/yespack.env`, `infra/host/deploy.sh`, `infra/host/health-metric.sh`, `infra/host/test/caddy-routes.sh`, `infra/host/test/caddy-compose.test.yml`, `infra/host/test/deploy.test.sh`
- Modify: `.github/workflows/ci.yml` (passo que roda os testes de `infra/host/test`)

**Interfaces:**
- **Consumes:** a imagem da Task 3, com `/opt/facile-host`.
- **Produces:**
  - **`deploy.sh <sha> <image-uri>`:**
    - roda como root na EC2, a partir de `/opt/facilecommerce/releases/<sha>/`;
    - sai 0 só com `/health` 200;
    - em caso de falha, sai diferente de 0 e deixa no ar a release apontada por `/opt/facilecommerce/current`.
  - **Variáveis lidas pelo `deploy.sh`,** postas pelo `facile-deploy` da Task 5:
    - `AWS_REGION=us-east-1`;
    - `SSM_PREFIX=/facilecommerce/yespack/`;
    - `DB_SECRET_ID=facilecommerce/rds-master`;
    - `DB_HOST`;
    - `ORIGIN_SECRET_PARAM=/facilecommerce/edge/origin-auth-secret`.
  - **`yespack.env`, não secreto:**
    - `STORE_SLUG=yespack`;
    - `STORE_CORS=https://homolog.yespack.com.br`;
    - `ADMIN_CORS=https://admin.yespack.com.br`;
    - `AUTH_CORS=https://homolog.yespack.com.br,https://admin.yespack.com.br`;
    - `STORE_PUBLIC_URL=https://homolog.yespack.com.br`;
    - `REDIS_URL=redis://redis:6379/0`;
    - `MEDUSA_WORKER_MODE=shared`;
    - `NODE_OPTIONS=--max-old-space-size=1024`;
    - `S3_REGION=us-east-1`;
    - `MEDUSA_DISABLE_TELEMETRY=true`.

    O bucket e a URL vêm do SSM (`/facilecommerce/yespack/S3_FILE_BUCKET`, `/facilecommerce/yespack/S3_FILE_URL`, tipo String), gravados pela Task 6.

- [ ] **Step 1: Write the failing tests.**
  - **`caddy-routes.sh`** sobe `caddy-compose.test.yml`, com o Caddy real (`caddy:2` com tag fixa), um backend falso (`traefik/whoami` ou `hashicorp/http-echo`, que devolve os cabeçalhos recebidos), um certificado autoassinado e o segredo de origem `test-origin`. Confere com `curl --resolve`:
    - **Sem `x-facile-origin-auth`:** 403 em qualquer host.
    - **Host `api`:** com o cabeçalho certo, `/health` → 200; `/hooks/payment/mercadopago_mercadopago` → 200 (chega ao backend); `/app`, `/app/x`, `/admin/orders`, `/auth/user/emailpass` → 404.
    - **Host `admin`:** com o cabeçalho, `/app` → 200 e `/admin/orders` → 200; `/store/products` e `/hooks/x` → 404.
    - **Cabeçalhos repassados ao backend** (lidos na resposta do echo):
      - `X-Forwarded-For` igual ao `CF-Connecting-IP` enviado (`203.0.113.5`), mesmo quando o cliente manda `X-Forwarded-For: 1.2.3.4`;
      - `X-Forwarded-Proto: https`;
      - `x-facile-origin-auth` não chega ao backend (removido).
    - **Host desconhecido:** recusado.
  - **`deploy.test.sh`** roda o `deploy.sh` com `PATH` apontando para comandos falsos (`docker`, `aws`, `curl`) que gravam as chamadas num arquivo. Confere:
    - **Caso feliz:**
      - migrate, depois seed, depois `up`, depois o health;
      - o link `current` aponta para a release nova;
      - o arquivo de ambiente é criado com modo 600;
      - nenhum valor de segredo aparece na saída.
    - **`/health` falhando:** sai diferente de 0, o compose da release anterior é religado e `current` continua na anterior.
    - **Migração falhando:** sai diferente de 0 e não chama `up` com a imagem nova.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `bash infra/host/test/caddy-routes.sh; bash infra/host/test/deploy.test.sh`
  Expected: FAIL (arquivos ausentes).

- [ ] **Step 3: Implementar.**
  - **`compose.yml`:**
    - **`caddy`:** portas 443 e 80; o 80 só redireciona. Monta o certificado de `/etc/facilecommerce/edge/`.
    - **`redis`:** `redis:7-alpine` com `--maxmemory 128mb --maxmemory-policy noeviction`, sem porta publicada.
    - **`backend-yespack`:** imagem por variável `IMAGE`, `env_file` `/etc/facilecommerce/yespack.env`, `127.0.0.1:9000:9000`, `mem_limit: 1400m`, `restart: unless-stopped`.
    - **Logs:** todos com `logging.driver: awslogs`, `awslogs-group: /facilecommerce/yespack` e `awslogs-stream` por serviço.
  - **`Caddyfile`:**
    - certificado de origem em `/etc/facilecommerce/edge/origin.pem` e `origin-key.pem`;
    - um matcher que recusa sem `x-facile-origin-auth == {env.ORIGIN_AUTH_SECRET}`;
    - `request_header -x-facile-origin-auth`;
    - `header_up X-Forwarded-For {http.request.header.CF-Connecting-IP}`;
    - as rotas acima, com `trusted_proxies` vazio.
  - **`deploy.sh`:** `set -euo pipefail`.
    1. Ler os parâmetros do SSM com `aws ssm get-parameters-by-path --with-decryption` e a senha do RDS com `aws secretsmanager get-secret-value`.
    2. Gravar o ambiente: `yespack.env`, os segredos e `DATABASE_URL=postgres://...@$DB_HOST:5432/fc_yespack?sslmode=require`. Usar `umask 077`, nunca `echo` de valores.
    3. Gravar o certificado e a chave da Cloudflare, lidos do SSM, em `/etc/facilecommerce/edge/` (600).
    4. Criar o banco `fc_yespack` se faltar, com `docker run --rm postgres:16-alpine psql`.
    5. Rodar `docker compose run --rm backend-yespack` para a migração, depois para o seed.
    6. Rodar `docker compose up -d` e esperar `/health` em `127.0.0.1:9000` por até 120 segundos.
    7. Se der certo, trocar o link `current`. Se falhar, religar `current` e sair 1.
  - **`health-metric.sh`:** faz `curl` em `/health` e roda `aws cloudwatch put-metric-data --namespace facilecommerce --metric-name BackendHealthy --value 1|0`.
  - **No CI:** um passo, no job `image`, que roda `caddy-routes.sh` e `deploy.test.sh`. O `shellcheck` dos `.sh` vai no job `ci`.

- [ ] **Step 4: Rodar e ver passar.**
  Run: `bash infra/host/test/caddy-routes.sh && bash infra/host/test/deploy.test.sh && shellcheck infra/host/*.sh infra/host/test/*.sh`
  Expected: PASS. Se o `shellcheck` não estiver instalado localmente, use a imagem `koalaman/shellcheck`.

- [ ] **Step 5: Commit.**
  ```bash
  git add infra/host .github/workflows/ci.yml
  git commit -m "feat(infra): compose, Caddy com cabeçalho de origem e deploy com volta automática"
  ```

### Task 5: CDK, stack compartilhada (rede, EC2, RDS, ECR, OIDC, alarmes)

**Files:**
- Create: `infra/cdk/package.json` (`@facilecommerce/infra-cdk`, scripts `synth`, `test`, `typecheck`), `infra/cdk/cdk.json`, `infra/cdk/tsconfig.json`, `infra/cdk/bin/app.ts`, `infra/cdk/lib/shared-stack.ts`, `infra/cdk/lib/cloudflare-ips.ts`, `infra/cdk/lib/user-data/facile-deploy.sh`, `infra/cdk/test/shared-stack.test.ts`
- Modify: `pnpm-workspace.yaml` (`"infra/*"`), `pnpm-lock.yaml`

**Interfaces:**
- **Produces:**
  - `class SharedStack extends Stack`, com as props públicas `vpc`, `instance`, `instanceRole`, `appSecurityGroup`, `database`, `dbSecret`, `repository`, `alarmTopic`;
  - nome CloudFormation `FacileShared`;
  - o `env` vem fixo de `{ account: "887970540108", region: "us-east-1" }` em `bin/app.ts`;
  - a instância tem a tag `facilecommerce:role=app`;
  - `facile-deploy <sha>` instalado em `/opt/facilecommerce/bin/`.

- [ ] **Step 1: Write the failing tests** (`aws-cdk-lib/assertions`, Vitest) em `shared-stack.test.ts`:
  - **Rede:** nenhum `AWS::EC2::NatGateway`. Uma VPC com sub-redes públicas e isoladas.
  - **Security group da app:** ingress só na porta 443 TCP, e só das faixas de `CLOUDFLARE_IPV4` e `CLOUDFLARE_IPV6`. Nenhuma regra na porta 22. Nenhuma `0.0.0.0/0` no ingress.
  - **Instância:**
    - `t4g.small`, AMI Amazon Linux 2023 arm64;
    - `MetadataOptions.HttpTokens: required` e `HttpPutResponseHopLimit: 2`;
    - disco gp3 criptografado de 30 GB;
    - uma `AWS::EC2::EIP` associada.
  - **Papel da instância:**
    - `AmazonSSMManagedInstanceCore`;
    - leitura de `ssm:GetParametersByPath` e `ssm:GetParameter` só em `arn:aws:ssm:us-east-1:887970540108:parameter/facilecommerce/*`;
    - `secretsmanager:GetSecretValue` só no segredo do RDS;
    - pull do ECR só do repositório;
    - `cloudwatch:PutMetricData` com condição `cloudwatch:namespace = facilecommerce`;
    - escrita nos logs `/facilecommerce/*`.
  - **RDS:**
    - `db.t4g.micro`, postgres 16, 20 GB gp3;
    - `StorageEncrypted: true`, `PubliclyAccessible: false`, `MultiAZ: false`;
    - `BackupRetentionPeriod: 7`, `DeletionProtection: true`;
    - ingress 5432 só do security group da app;
    - segredo de nome `facilecommerce/rds-master`.
  - **ECR:** `facilecommerce/backend`, com regra de ciclo de vida que mantém 10 imagens e scan no push.
  - **Logs:** grupo `/facilecommerce/yespack`, com retenção de 14 dias.
  - **Papel do GitHub:**
    - `facilecommerce-github-deploy`, com federação `token.actions.githubusercontent.com`;
    - condição `sub` = `repo:davidncuba/facilecommerce:ref:refs/heads/main` e `aud` = `sts.amazonaws.com`;
    - permissões: push ao repositório ECR, `ecr:GetAuthorizationToken`;
    - `ssm:SendCommand`, só com o documento `AWS-RunShellScript` e só em instâncias com a tag `facilecommerce:role=app`;
    - `ssm:GetCommandInvocation`, `ssm:ListCommandInvocations`, `ec2:DescribeInstances`.
  - **Alarmes e SNS:**
    - tópico SNS com assinatura de e-mail cujo endpoint é a referência dinâmica `{{resolve:ssm:/facilecommerce/config/alarm-email}}`;
    - alarmes: status check da EC2; `FreeStorageSpace` do RDS abaixo de 2 GB; CPU do RDS acima de 80% por 15 minutos; `facilecommerce/BackendHealthy` abaixo de 1 por 5 minutos, com `TreatMissingData: breaching`.
  - **Tags:** todo recurso que aceita tag tem `project=facilecommerce`. Conferir no template.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `pnpm install && pnpm --filter @facilecommerce/infra-cdk test`
  Expected: FAIL.

- [ ] **Step 3: Implementar.**
  - **`cloudflare-ips.ts`:** exporta as listas IPv4 e IPv6 de `https://www.cloudflare.com/ips-v4` e `ips-v6`, buscadas na hora da implementação, com a data num comentário.
  - **User data:**
    - `dnf install docker`;
    - o plugin do compose v2, de versão fixa, baixado do GitHub Releases com checagem de `sha256`;
    - habilitar o Docker;
    - instalar `facile-deploy`;
    - instalar um timer do systemd que roda `health-metric.sh` a cada minuto, a partir de `/opt/facilecommerce/current/health-metric.sh`.
  - **`facile-deploy <sha>`:**
    1. Faz login no ECR e o pull de `887970540108.dkr.ecr.us-east-1.amazonaws.com/facilecommerce/backend:<sha>`.
    2. Cria um container temporário e copia `/opt/facile-host` para `/opt/facilecommerce/releases/<sha>/`.
    3. Exporta as variáveis da interface da Task 4. O `DB_HOST` é gravado pelo user data a partir do endpoint do RDS.
    4. Roda `deploy.sh <sha> <image-uri>`.
    5. Mantém as 5 releases mais novas.

- [ ] **Step 4: Rodar e ver passar.**
  Run: `pnpm --filter @facilecommerce/infra-cdk test && pnpm --filter @facilecommerce/infra-cdk typecheck && cd infra/cdk && npx cdk synth FacileShared > /dev/null`
  Expected: PASS. O `synth` não toca na AWS; se pedir lookup, use `env` fixo e nenhum `fromLookup`.

- [ ] **Step 5: Commit.**
  ```bash
  git add infra/cdk pnpm-workspace.yaml pnpm-lock.yaml
  git commit -m "feat(infra): stack compartilhada do CDK (rede, EC2, RDS, ECR, OIDC e alarmes)"
  ```

### Task 6: CDK, stack da loja, segredos iniciais e job `deploy`

**Files:**
- Create: `infra/cdk/lib/store-stack.ts`, `infra/cdk/test/store-stack.test.ts`, `infra/scripts/init-secrets.sh`, `infra/iam/facilecommerce-deploy-policy.json`, `infra/scripts/test/init-secrets.test.sh`
- Modify: `infra/cdk/bin/app.ts`, `.github/workflows/ci.yml` (push ao ECR no job `image` e job `deploy`)

**Interfaces:**
- **Consumes:** `SharedStack` (Task 5), `facile-deploy` (Task 5), `deploy.sh` (Task 4).
- **Produces:**
  - **`StoreStack`,** com as props `{ shared: SharedStack; slug: "yespack" }` e nome `FacileStore-yespack`. Cria:
    - o bucket `facilecommerce-yespack-files-887970540108`;
    - os parâmetros String `/facilecommerce/yespack/S3_FILE_BUCKET` e `/facilecommerce/yespack/S3_FILE_URL` (`https://<bucket>.s3.us-east-1.amazonaws.com`);
    - a permissão de `s3:PutObject`, `s3:GetObject` e `s3:DeleteObject` no bucket para o papel da instância.
  - **`init-secrets.sh`:** cria, se faltarem, `JWT_SECRET`, `COOKIE_SECRET`, `STORE_SERVER_SECRET` e `/facilecommerce/edge/origin-auth-secret`, com `openssl rand -hex 32` e `--type SecureString`. Nunca sobrescreve, nunca imprime valores. Imprime só "criado" ou "já existia" por nome.

- [ ] **Step 1: Write the failing tests.**
  - **`store-stack.test.ts`:**
    - o bucket tem `BucketEncryption` S3 gerenciada, `PublicAccessBlockConfiguration` com `BlockPublicPolicy: false` e `RestrictPublicBuckets: false`, mas `BlockPublicAcls: true` e `IgnorePublicAcls: true`;
    - a bucket policy permite `s3:GetObject` para `*` em `arn:aws:s3:::<bucket>/*` e nada de `s3:ListBucket` público;
    - `OwnershipControls` `BucketOwnerEnforced`;
    - CORS que permite `GET` de `https://homolog.yespack.com.br` e `https://admin.yespack.com.br`;
    - `RemovalPolicy` `RETAIN`;
    - os dois parâmetros SSM com os valores esperados;
    - a política do papel da instância cita só esse bucket.
  - **`init-secrets.test.sh`,** com um `aws` falso:
    - cria os quatro quando faltam;
    - não chama `put-parameter` para os que já existem;
    - a saída não contém nenhum valor gerado.
  - **`facilecommerce-deploy-policy.json`:** um teste em `store-stack.test.ts` lê o JSON e confere três coisas: `sts:AssumeRole` só em `arn:aws:iam::887970540108:role/cdk-hnb659fds-*`; `ssm:GetParameter` em `/facilecommerce/*`; `ssm:StartSession` e `ssm:SendCommand` com condição de tag `facilecommerce:role=app`. Os dois últimos também valem em `arn:aws:ssm:us-east-1::document/AWS-RunShellScript` e `AWS-StartInteractiveCommand`. Também confere `logs:FilterLogEvents` e `logs:GetLogEvents` em `/facilecommerce/*`, e que não há `*:*`.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `pnpm --filter @facilecommerce/infra-cdk test && bash infra/scripts/test/init-secrets.test.sh`
  Expected: FAIL.

- [ ] **Step 3: Implementar `StoreStack`, `init-secrets.sh` e a política.**

- [ ] **Step 4: Ligar o deploy no CI.**
  - **Job `image`:** em push no `main`, com `permissions: id-token: write, contents: read`:
    - `aws-actions/configure-aws-credentials`, de versão fixa, com `role-to-assume: arn:aws:iam::887970540108:role/facilecommerce-github-deploy`;
    - login no ECR e push com a tag `${{ github.sha }}`.
  - **Job `deploy`:** `needs: [ci, image]`. Roda em push no `main` e em `workflow_dispatch` com o input `sha`, de 40 caracteres, conferido por regex. Usa `concurrency: deploy-yespack` com `cancel-in-progress: false`.
    1. Confere que a imagem do SHA existe no ECR.
    2. Acha a instância pela tag.
    3. Manda `aws ssm send-command --document-name AWS-RunShellScript` com `/opt/facilecommerce/bin/facile-deploy <sha>`.
    4. Espera, consultando `get-command-invocation` por até 15 minutos.
    5. Imprime a saída e falha se o status não for `Success`.
  - **No `workflow_dispatch`,** os jobs `ci` e `image` não rodam de novo: `deploy` usa `if:` para aceitar `needs` pulados quando o evento é `workflow_dispatch`.
  - **Antes da Task 9 a AWS não existe:** o push no `main` faria o `image` falhar no login. Por isso o push ao ECR e o `deploy` ficam condicionados à variável de repositório `vars.DEPLOY_ENABLED == 'true'`. O responsável liga essa variável na Task 9, e até lá os dois passos são pulados.

- [ ] **Step 5: Verificar.**
  Run: `pnpm --filter @facilecommerce/infra-cdk test && pnpm --filter @facilecommerce/infra-cdk typecheck && bash infra/scripts/test/init-secrets.test.sh && cd infra/cdk && npx cdk synth > /dev/null && npx --yes actionlint ../../.github/workflows/ci.yml`
  Expected: PASS. Se o `actionlint` não rodar por `npx`, use a imagem `rhysd/actionlint`.

- [ ] **Step 6: Commit.**
  ```bash
  git add infra/cdk infra/scripts infra/iam .github/workflows/ci.yml
  git commit -m "feat(infra): stack da loja, segredos iniciais e deploy pelo GitHub Actions"
  ```

### Task 7: Script da Cloudflare

**Files:**
- Create: `infra/cloudflare/package.json` (`@facilecommerce/infra-cloudflare`, scripts `plan`, `apply`, `test`, `typecheck`), `infra/cloudflare/tsconfig.json`, `infra/cloudflare/src/desired.ts`, `infra/cloudflare/src/plan.ts`, `infra/cloudflare/src/api.ts`, `infra/cloudflare/src/secrets.ts`, `infra/cloudflare/src/main.ts`, `infra/cloudflare/test/plan.test.ts`
- Modify: `pnpm-lock.yaml`

**Interfaces:**
- **Consumes:**
  - os parâmetros SSM `/facilecommerce/cloudflare/api-token`, `/facilecommerce/edge/origin-auth-secret` e `/facilecommerce/config/access-emails`;
  - o Elastic IP, lido do output `AppPublicIp` da `FacileShared` (Task 5 precisa exportá-lo; adicione o `CfnOutput` se faltar).
- **Produces:**
  - `desiredState({ appIp, accessEmails }): Desired`;
  - `plan(desired: Desired, current: Current): Action[]`, pura;
  - `main --apply | (padrão) simulação`. Na simulação imprime as ações sem segredos e sem chamar endpoints de escrita.

- [ ] **Step 1: Write the failing tests** (`plan.test.ts`, com o estado atual em objetos):
  - **Zona vazia:**
    - cria A `api` → `appIp` (proxied);
    - cria A `admin` → `appIp` (proxied);
    - cria CNAME `homolog` → `cname.vercel-dns.com` (proxied).
  - **Registros já certos:** nenhuma ação. Com IP diferente: atualiza.
  - **Registros de `yespack.com.br` e `www`:** nunca aparecem nas ações, mesmo quando o estado atual tem registros neles.
  - **Configuration Rule:** uma regra com SSL `strict` para os três hosts. Já existente e igual: nenhuma ação.
  - **Transform Rule de cabeçalho de requisição:** põe `x-facile-origin-auth` nos três hosts. O valor do segredo nunca aparece em `describe(action)`.
  - **Certificado de origem:**
    - pedido só quando `/facilecommerce/edge/origin-cert` não existe no SSM;
    - hosts `api.yespack.com.br`, `admin.yespack.com.br`, validade de 5475 dias, chave ECDSA;
    - o resultado vai para o SSM, cert e chave, nunca para a saída.
  - **Access:**
    - provedor de login por código de uso único (OTP), garantido;
    - aplicativos `facilecommerce-admin` (`admin.yespack.com.br`) e `facilecommerce-homolog` (`homolog.yespack.com.br`), sessão de 24 h;
    - política `allow` com os e-mails do SSM;
    - mudar a lista de e-mails atualiza a política.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `pnpm install && pnpm --filter @facilecommerce/infra-cloudflare test`
  Expected: FAIL.

- [ ] **Step 3: Implementar.**
  - `api.ts`: um cliente `fetch` mínimo da API v4. Zona achada pelo nome `yespack.com.br`; conta, pela zona.
  - `secrets.ts`: o AWS SDK v3 (SSM) com o perfil do ambiente.
  - `main.ts`: lê, planeja e aplica, na ordem: certificado, DNS, regras, Access. Antes de aplicar, confere as permissões do token com o verify do token e uma leitura de cada recurso. Quando falta alguma, a mensagem diz qual permissão do token pedir.
  - Nenhum log com cabeçalho `Authorization` ou corpo de resposta que contenha a chave privada.

- [ ] **Step 4: Rodar e ver passar.**
  Run: `pnpm --filter @facilecommerce/infra-cloudflare test && pnpm --filter @facilecommerce/infra-cloudflare typecheck`
  Expected: PASS.

- [ ] **Step 5: Commit.**
  ```bash
  git add infra/cloudflare pnpm-lock.yaml
  git commit -m "feat(infra): script da Cloudflare (DNS, SSL estrito, cabeçalho de origem e Access)"
  ```

### Task 8: Documentação, triagem do `pnpm audit` e suítes completas

**Files:**
- Create: `docs/operacao/homologacao.md`, `docs/operacao/pnpm-audit.md`
- Modify: `docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md`, `docs/operacao/mercadopago-sandbox.md` (o webhook agora em `api.yespack.com.br`; o túnel fica só como alternativa local), `README.md` (seção curta de deploy com link)

- [ ] **Step 1: `homologacao.md`.**
  - A sequência exata da Task 9, numerada, com os comandos.
  - Os comandos que o responsável roda para gravar os segredos, todos com `read -s`, sem o valor na linha de comando:
    ```bash
    read -rs V && aws ssm put-parameter --profile facilecommerce --name /facilecommerce/yespack/MERCADOPAGO_ACCESS_TOKEN --type SecureString --value "$V" --overwrite && unset V
    ```
    O mesmo para o segredo do webhook e para o token da Cloudflare, e `--type String` para `alarm-email` e `access-emails`.
  - O deploy, o rollback (`workflow_dispatch` com o SHA) e onde ver os logs (CloudWatch `/facilecommerce/yespack`).
  - Como entrar no servidor: `aws ssm start-session`.
  - O primeiro usuário do admin: `docker compose run --rm backend-yespack npx medusa user -e <email> -i`, se suportado, ou com senha digitada.
  - O seed de demonstração único.
  - As variáveis da Vercel: root `apps/store-yespack`, as quatro públicas mais `STORE_SERVER_SECRET` e `ORIGIN_AUTH_SECRET` (copiados do SSM pelo próprio responsável), e a proteção das URLs `*.vercel.app`.
  - A atualização das faixas de IP da Cloudflare.
  - A reindexação do `product` para um banco existente.
  - A troca da política do `facilecommerce-deploy` pelo `infra/iam/facilecommerce-deploy-policy.json`.

- [ ] **Step 2: Triagem do `pnpm audit`.**
  - Rode `pnpm audit --prod --json` e registre em `pnpm-audit.md`: pacote, gravidade, se chega ao servidor ou à loja em produção, decisão (corrigido ou aceito, e por quê).
  - Corrija só com `pnpm.overrides` de patch ou minor, quando houver. Nenhum upgrade de Medusa ou Next.
  - Rode as suítes depois de qualquer override.

- [ ] **Step 3: Roadmap.**
  - Marcar como feitos os itens herdados da Fase 1, da 2b, da 2c e da 3b (M8, M9) que a 5a resolveu.
  - Registrar na Fase 6 a remoção de `DEMO_SEED_ALLOW_PRODUCTION` e o "zerar o banco".
  - Anotar "Feito: parte 5a", com a ressalva de que a criação real é a Task 9.

- [ ] **Step 4: Suítes completas.**
  Run:
  - `cd apps/backend && npm run test:unit && npm run test:integration:modules && npm run test:integration:http && npm run typecheck && npm run lint`;
  - o `tsc` sem `.medusa/types`;
  - `pnpm --filter @facilecommerce/store-yespack test`, mais o build da loja;
  - `pnpm --filter @facilecommerce/infra-cdk test`;
  - `pnpm --filter @facilecommerce/infra-cloudflare test`;
  - `bash infra/host/test/*.sh`.

  Expected: tudo passa. O teste instável da loja pode precisar de uma segunda rodada.

- [ ] **Step 5: Commit.**
  ```bash
  git add docs/operacao docs/superpowers/plans/2026-12-28-roadmap-ate-producao.md README.md package.json pnpm-lock.yaml
  git commit -m "docs: operação da homologação, triagem do pnpm audit e roadmap"
  ```

### Task 9: Criação real e aceite (controlador com o responsável, sem subagente)

Feita depois do merge da 5a no `main`. Cada passo que cria ou muda recurso real é anunciado ao responsável antes de rodar. O custo foi aprovado no spec.

- [ ] **Step 1:** `cd infra/cdk && AWS_PROFILE=facilecommerce npx cdk bootstrap aws://887970540108/us-east-1`.
- [ ] **Step 2:** O responsável grava `alarm-email` e `access-emails` no SSM (comandos do `homologacao.md`). Depois, `AWS_PROFILE=facilecommerce bash infra/scripts/init-secrets.sh`.
- [ ] **Step 3:** `npx cdk diff` e depois `npx cdk deploy --all`, com o diff mostrado ao responsável antes. O responsável confirma a assinatura do e-mail de alarme (chega um e-mail da AWS).
- [ ] **Step 4:** O responsável cria o token da Cloudflare (passo a passo no `homologacao.md`) e grava no SSM. Depois, `pnpm --filter @facilecommerce/infra-cloudflare plan`, que é a simulação, mostrada ao responsável. Por fim, `apply`.
- [ ] **Step 5:** O responsável grava os segredos do Mercado Pago no SSM e cria a variável de repositório `DEPLOY_ENABLED=true` no GitHub. Depois, `workflow_dispatch` do deploy com o SHA do `main`, ou um push.
- [ ] **Step 6:** Criar o primeiro usuário do admin, com a senha digitada pelo responsável. Rodar o seed de demonstração único. Pegar a publishable key com `print-publishable-key` por SSM.
- [ ] **Step 7:** O responsável cria o projeto na Vercel com as variáveis do `homologacao.md` e liga a proteção das URLs `*.vercel.app`. Depois, ligar o domínio `homolog.yespack.com.br` ao projeto.
- [ ] **Step 8:** O responsável troca a política do `facilecommerce-deploy` pela do `infra/iam/`. Conferir que `cdk diff` ainda funciona com ela.
- [ ] **Step 9: Aceite da 5a** (itens 1 a 7 do spec):
  - `curl` nas rotas, com e sem o cabeçalho, inclusive direto no IP da EC2;
  - login no admin por um e-mail autorizado e recusa de um não autorizado;
  - foto pelo admin, que sobrevive a um deploy;
  - rollback por `workflow_dispatch`;
  - `git grep` e conferência dos logs do Actions sem segredos;
  - custo no AWS Pricing Calculator.
  - conferir a configuração do local de estoque (item da 2b: um local mal configurado aparece como "sem estoque").
- [ ] **Step 10:** Cadastrar o webhook no painel do Mercado Pago em `https://api.yespack.com.br/hooks/payment/mercadopago_mercadopago` e fazer o aceite da 3b (item 8), seguindo o `mercadopago-sandbox.md`.
