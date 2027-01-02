# Homologação na AWS e na Vercel

Como criar e operar o ambiente de homologação. Decisões: [spec da 5a](../superpowers/specs/2026-12-30-fase-5a-homologacao-design.md) e [spec da 5b](../superpowers/specs/2027-01-01-fase-5b-multiloja-observabilidade-design.md) (várias lojas).

No dia a dia (rollback, backup, rotação de segredos, alarmes): [runbook](../runbook.md). Criar ou remover uma loja: [stores.md](../stores.md).

| Endereço | O que é | Acesso |
|---|---|---|
| `api.yespack.com.br` | backend: Store API, webhooks e `/health` | aberto |
| `admin.yespack.com.br` | admin do Medusa (`/app`) | Cloudflare Access |
| `homolog.yespack.com.br` | loja, na Vercel | Cloudflare Access |
| `homolog.yespack.com.br/.well-known/acme-challenge` | validação do certificado pela Vercel | aberto |

Conta AWS `887970540108` (`facilecommerce`), região `us-east-1`. **Nunca** use os perfis `default` ou `admin` desta máquina, nem a conta do FacilWork. `yespack.com.br` e `www` não são tocados.

## Antes de começar

- O código da 5a no `main`, com o CI verde.
- Na máquina: AWS CLI, [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html), Node e pnpm (veja o [README](../../README.md)), `openssl` e o perfil `facilecommerce` configurado.
- Os comandos partem da raiz do repositório. Em cada terminal novo:

```bash
export AWS_PROFILE=facilecommerce AWS_REGION=us-east-1 AWS_PAGER=""
aws sts get-caller-identity --query Account --output text   # tem que dar 887970540108
pnpm install
```

**Segredos:** nunca cole um segredo no chat, num arquivo ou dentro da linha de comando. Os comandos abaixo rodam dentro do `bash` (no zsh o `read -rs` colado no terminal já gravou valor vazio), usam `read -rsp` (o que você digita não aparece), recusam valor vazio e passam o valor pela entrada padrão. Um parâmetro novo leva a tag do projeto; para **regravar** um que já existe, troque `--tags Key=project,Value=facilecommerce` por `--overwrite` (a AWS não aceita os dois juntos). Sem `--no-cli-pager` (ou `AWS_PAGER=""`), o CLI abre o paginador e o terminal mostra o comando como `suspended`; a gravação já aconteceu.

## Primeira criação, nesta ordem

Cada passo que cria ou muda um recurso real é anunciado antes de rodar.

### 1. Bootstrap do CDK

```bash
(cd infra/cdk && npx cdk bootstrap aws://887970540108/us-east-1)
```

### 2. E-mails e segredos gerados

E-mail que recebe os alarmes e e-mails que podem entrar pelo Access (separados por vírgula, sem espaços; qualquer domínio). Não são segredos, então o valor aparece enquanto você digita. **Um comando por vez.**

```bash
printf 'E-mail dos alarmes: '; read -r V; [ -n "$V" ] && aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/config/alarm-email --type String --value "$V" --overwrite; unset V
printf 'E-mails do Access: '; read -r V; [ -n "$V" ] && aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/config/access-emails --type String --value "$V" --overwrite; unset V
```

Depois, os segredos gerados (`JWT_SECRET`, `COOKIE_SECRET`, `STORE_SERVER_SECRET` e o segredo de origem). O script não sobrescreve o que já existe:

```bash
bash infra/scripts/init-secrets.sh
```

### 3. Stacks

Antes, confira que a conta não tem um provedor OIDC do GitHub (a stack cria um; a lista não pode conter `token.actions.githubusercontent.com`):

```bash
aws iam list-open-id-connect-providers
```

São a `FacileShared` e uma `FacileStore-<slug>` por pasta de `stores/` (hoje, `FacileStore-yespack`, que também cria o segredo `facilecommerce/db/yespack` do usuário de banco da loja). Leia o `diff` antes do `deploy`. A stack da loja cita o papel do servidor pelo nome (`facilecommerce-app-instance`), sem referência entre stacks.

Comandos:

```bash
(cd infra/cdk && npx cdk diff)
(cd infra/cdk && npx cdk deploy --all)
```

- **Confirme a assinatura do e-mail de alarme** (chega um e-mail da AWS). Sem isso nenhum alarme chega.
- **O alarme `facilecommerce-backend-health` dispara desde a criação até o primeiro deploy.** É esperado: ainda não há backend.
- A criação não avisa se o preparo do servidor falhar. Confira (como entrar: [Entrar no servidor](#entrar-no-servidor)):

```bash
cloud-init status --wait          # status: done
tail -n 30 /var/log/cloud-init-output.log
docker compose version            # 2.30 ou mais novo
```

### 4. Cloudflare

O script também cuida dos registros de e-mail e lê do SSM os valores que a stack da loja grava (passo 3): sem eles, ele para com `Falta o parâmetro /facilecommerce/dns/...`. Antes de aplicar, leia [E-mails](#e-mails-amazon-ses-e-google-workspace).

1. Ative o **Zero Trust** na conta Cloudflare (plano Free), se ainda não estiver. Sem ele a API responde `access.api.error.not_enabled` e o script acusa falta de permissão do Access.
2. Em **My Profile > API Tokens > Create Token > Create Custom Token**, crie **dois blocos** (policies): um **Zone policy** só para a zona `yespack.com.br` e um **Account policy** só para a sua conta. Antes de criar, confira na aba **JSON Payload** que há duas entradas em `policies` e que a segunda tem em `resources` `com.cloudflare.api.account.<id>` (sem `zone`). As permissões do Access no bloco de zona **não** servem: o script usa as rotas de conta.

   | Escopo | Permissão |
   |---|---|
   | Zona | DNS: Edit |
   | Zona | SSL and Certificates: Edit |
   | Zona | Config Rules: Edit |
   | Zona | Transform Rules: Edit |
   | Conta | Access: Apps and Policies: Edit |
   | Conta | Access: Identity Providers: Edit (antes chamada Access: Organizations, Identity Providers, and Groups) |

   Sem validade (o token só é usado quando o script roda) e sem Analytics/Logs.
3. Grave o token (rode a linha, cole o valor e aperte Enter; deve aparecer `1`):

```bash
bash -c 'read -rsp "Token da Cloudflare: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/cloudflare/api-token --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
```

4. Simule. Nada é alterado. **Leia a lista inteira:** um aplicativo do Access que já exista com o mesmo domínio aparece como `substituir o aplicativo existente <nome>`. Além do admin e da loja, o script cria o `facilecommerce-homolog-acme`, que libera sem login (bypass) só `homolog.yespack.com.br/.well-known/acme-challenge`: sem ele, a Vercel não renova o certificado e a loja passa a responder `526`.

```bash
pnpm --filter @facilecommerce/infra-cloudflare plan
```

5. Aplique:

```bash
pnpm --filter @facilecommerce/infra-cloudflare apply
```

Se faltar permissão, a mensagem diz qual incluir no token. O script pode rodar de novo sem problema.

### 5. Mercado Pago e primeiro deploy

O segredo do webhook só existe depois de cadastrar o webhook. Então, no painel do **vendedor de teste** ([como criar os usuários de teste](mercadopago-sandbox.md)), em **Webhooks** da aplicação:

- URL: `https://api.yespack.com.br/hooks/payment/mercadopago_mercadopago`
- evento: **Order (Mercado Pago)**
- salve e copie a chave secreta.

Grave o token do vendedor de teste (`APP_USR-...`) e o segredo do webhook, **um comando por vez** (cole a linha, rode, cole o valor e aperte Enter; só então passe à próxima):

```bash
bash -c 'read -rsp "Access token MP: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MERCADOPAGO_ACCESS_TOKEN --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
bash -c 'read -rsp "Segredo do webhook MP: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MERCADOPAGO_WEBHOOK_SECRET --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
```

Marque os parâmetros gravados à mão com a tag do projeto:

```bash
for N in config/alarm-email config/access-emails cloudflare/api-token yespack/MERCADOPAGO_ACCESS_TOKEN yespack/MERCADOPAGO_WEBHOOK_SECRET; do
  aws ssm add-tags-to-resource --resource-type Parameter --resource-id "/facilecommerce/$N" --tags Key=project,Value=facilecommerce
done
```

Ligue o deploy no GitHub (sem o `gh`: Settings > Secrets and variables > Actions > Variables > New repository variable, `DEPLOY_ENABLED` = `true`):

```bash
gh variable set DEPLOY_ENABLED --body true --repo davidncuba/facilecommerce
```

No primeiro deploy a imagem ainda não está no ECR, então o `workflow_dispatch` falha. Rode de novo todos os jobs do último CI do `main` (sem o `gh`: Actions > CI > a execução > Re-run all jobs) ou faça um push:

```bash
gh run list --workflow ci.yml --branch main --limit 1
gh run rerun <id-da-execução>
```

Se o job `deploy` aparecer como pulado, faça um push novo no `main`.

Depois, confira no log a linha `Faixas de atacado recalculadas na subida` e `https://api.yespack.com.br/health`.

### 6. Admin, dados de demonstração e chave publicável

Tudo dentro do servidor ([Entrar no servidor](#entrar-no-servidor)).

**Primeiro usuário do admin, por convite.** O `medusa user` não pergunta a senha (o `-i` dele é o id do usuário, não modo interativo), e passar a senha na linha de comando a deixaria visível. Por isso use o convite: a senha é escolhida no navegador.

```bash
cd /opt/facilecommerce/current
. ./.env        # define IMAGE
read -r EMAIL   # digite o seu e-mail
docker run --rm --network facilecommerce_default \
  --env-file /etc/facilecommerce/yespack.env "$IMAGE" \
  npx medusa user -e "$EMAIL" --invite
```

A saída traz `Invite token: ...`. Abra `https://admin.yespack.com.br/app/invite?token=<token>` e escolha a senha. O comando usa `docker run`, e não o compose, para o token não ir para o CloudWatch. Não cole o token no chat. O `yespack.env` traz tudo o que o backend precisa, inclusive o `STORE_PROFILE_PATH`; só o limite de memória do Node (`NODE_OPTIONS`) vem do compose, e o convite não precisa dele. A configuração não secreta da loja está em `stores/yespack/host.env` (o build gera dela o `yespack.host.env`, com o que vem do `deploy.json`).

**Seed de demonstração, uma vez só** (produtos `[FICTÍCIO]`; a liberação vale só para este comando):

```bash
cd /opt/facilecommerce/current
docker compose run --rm -T --no-deps -e DEMO_SEED_ALLOW_PRODUCTION=homologacao backend-yespack \
  npx medusa exec ./src/scripts/seed-demo-products.js
```

**Chave publicável** (não é segredo; vai para a Vercel):

```bash
docker compose run --rm -T --no-deps backend-yespack npx medusa exec ./src/scripts/print-publishable-key.js
```

Antes do primeiro deploy, grave também os valores do [frete](#frete-melhor-envio) e crie os [parâmetros de e-mail](#e-mails-amazon-ses-e-google-workspace) (passo 2 da seção).

### 7. Loja na Vercel

Crie o projeto a partir do repositório, com **Root Directory** `apps/store-yespack`. **Cadastre todas as variáveis antes do primeiro build**, nos ambientes **Production e Preview** (sem elas em Preview, o build dos previews de branch e de PR falha):

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | `https://api.yespack.com.br` |
| `NEXT_PUBLIC_BASE_URL` | `https://homolog.yespack.com.br` |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | a chave do passo 6 |
| `NEXT_PUBLIC_IMAGE_HOSTS` | `https://facilecommerce-yespack-files-887970540108.s3.us-east-1.amazonaws.com` |
| `STORE_SERVER_SECRET` | o mesmo do SSM (**secreta**) |
| `ORIGIN_AUTH_SECRET` | o mesmo do SSM (**secreta**) |

Para o Sentry (opcional; sem DSN fica desligado), nos mesmos ambientes:

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_SENTRY_DSN` | DSN do projeto da loja no Sentry |
| `SENTRY_ENVIRONMENT` | ex.: `homolog` (o padrão quando vazia) |

O build da loja também compila o pacote `@facilecommerce/observability`: o script `build` de `apps/store-yespack` já faz isso. Deixe o **Build Command** da Vercel no padrão, que roda esse script; trocado por `next build`, o build falha.

As duas secretas nunca levam `NEXT_PUBLIC_`. Copie cada uma do SSM direto para a área de transferência, sem mostrar na tela (no WSL; no macOS, troque `clip.exe` por `pbcopy`):

```bash
aws ssm get-parameter --name /facilecommerce/yespack/STORE_SERVER_SECRET --with-decryption --query Parameter.Value --output text | tr -d '\n' | clip.exe
aws ssm get-parameter --name /facilecommerce/edge/origin-auth-secret --with-decryption --query Parameter.Value --output text | tr -d '\n' | clip.exe
```

Depois:

1. **Settings > Deployment Protection:** ligue a **Vercel Authentication** nas URLs `*.vercel.app`, sem bloquear o domínio próprio (Standard Protection). Sem isso, a URL da Vercel contorna o Access.
2. **Settings > Domains:** adicione `homolog.yespack.com.br` à produção.
   - Se a Vercel não conseguir verificar o domínio ou emitir o certificado (o proxy pode atrapalhar), desligue o proxy desse registro na Cloudflare (nuvem cinza) até ficar válido, e rode o `apply` do passo 4 de novo para religar.
   - Se a Vercel pedir um destino diferente de `cname.vercel-dns.com`, avise antes de mudar: o valor está em `infra/cloudflare/src/desired.ts`.
3. Confira que a URL da Vercel não entrega a loja (`401` ou `403`, nunca `200`), tanto a da implantação quanto a `<projeto>.vercel.app`:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://<url>.vercel.app/
curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Next-Action: teste' https://<url>.vercel.app/
```

### 8. Trocar a permissão do usuário de deploy

Só **depois** dos passos anteriores (bootstrap, segredos, stacks). Até aqui o usuário `facilecommerce-deploy` tem `AdministratorAccess`. Agora ele passa a ter só o que está em [`infra/iam/facilecommerce-deploy-policy.json`](../../infra/iam/facilecommerce-deploy-policy.json). A ordem importa: anexar a nova antes de tirar a antiga.

```bash
aws iam create-policy --policy-name facilecommerce-deploy \
  --policy-document file://infra/iam/facilecommerce-deploy-policy.json \
  --tags Key=project,Value=facilecommerce
aws iam attach-user-policy --user-name facilecommerce-deploy \
  --policy-arn arn:aws:iam::887970540108:policy/facilecommerce-deploy
aws iam detach-user-policy --user-name facilecommerce-deploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

Se o `AdministratorAccess` vier de um grupo, tire o usuário do grupo no console. Confira que `(cd infra/cdk && npx cdk diff)` ainda funciona. Depois disso, mudar a própria política só pelo console, com um administrador.

### 9. Aceite

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://api.yespack.com.br/health          # 200
curl -sS -o /dev/null -w '%{http_code}\n' https://api.yespack.com.br/app             # 404
curl -sS -o /dev/null -w '%{http_code}\n' https://api.yespack.com.br/admin/products  # 404
curl -sS -o /dev/null -w '%{http_code}\n' https://admin.yespack.com.br/app           # 302 (login do Access)
curl -sS -o /dev/null -w '%{http_code}\n' https://homolog.yespack.com.br/            # 302 (login do Access)
curl -sS -o /dev/null -w '%{http_code}\n' https://homolog.yespack.com.br/.well-known/acme-challenge/teste  # 404, nunca 302

# Direto no servidor, fora da Cloudflare: os dois têm que estourar o tempo.
IP=$(aws cloudformation describe-stacks --stack-name FacileShared \
  --query "Stacks[0].Outputs[?OutputKey=='AppPublicIp'].OutputValue" --output text)
curl -k --max-time 10 "https://$IP/health"
curl -k --max-time 10 -H 'x-facile-origin-auth: teste' "https://$IP/health"
```

Confira também:

- um e-mail autorizado entra no admin; um não autorizado é recusado;
- uma foto enviada pelo admin aparece na loja e continua lá depois de um deploy;
- o [rollback](#deploy-e-rollback) volta à imagem anterior;
- nenhum segredo no repositório (`git grep`) nem nos logs do GitHub Actions;
- o custo previsto no [AWS Pricing Calculator](https://calculator.aws/) fica perto de US$ 35 por mês;
- no admin, **Settings > Locations & Shipping**, o local de estoque está ligado ao canal de venda e tem a opção de entrega (local mal configurado aparece na loja como "sem estoque").

### 10. Aceite do Mercado Pago

Com o webhook do passo 5, faça os oito itens da [spec da 3b](../superpowers/specs/2026-12-29-fase-3b-mercadopago-design.md), com os cartões de teste do [`mercadopago-sandbox.md`](mercadopago-sandbox.md). O túnel não é usado.

## Frete (Melhor Envio)

O backend só **cota** o frete; a etiqueta é comprada pelo FacilWork. Em produção (`NODE_ENV=production`, como na homologação) ele **não sobe sem os três valores** abaixo: grave-os **antes** do push no `main` que leva a Fase 3c, senão o deploy falha na migração e volta à release anterior.

1. No painel do Melhor Envio do **sandbox** (`sandbox.melhorenvio.com.br`), em **Integrações > Permissões de acesso**, gere um token pessoal só com a permissão `shipping-calculate`. Não é um aplicativo OAuth.
2. Grave, **um comando por vez**. O ambiente é `sandbox` na homologação; o identificador é o nome e um e-mail de contato técnico, no formato `Yespack (email@dominio)`. Para regravar um parâmetro que já existe, troque `--tags Key=project,Value=facilecommerce` por `--overwrite`.

```bash
bash -c 'read -rsp "Token do Melhor Envio: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MELHORENVIO_TOKEN --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
bash -c 'read -rsp "Ambiente (sandbox ou production): " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MELHORENVIO_ENVIRONMENT --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
bash -c 'read -rsp "Identificador, ex. Yespack (email): " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MELHORENVIO_USER_AGENT --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
```

3. O usuário de deploy **lê um parâmetro por vez, pelo nome**, mas não lista nem lê em lote (`DescribeParameters`, `GetParameters` e `GetParametersByPath` são negados). Para conferir que os três existem, sem mostrar os valores, rode o comando abaixo para cada nome. **Não use `--with-decryption`.** Para conferir os valores, use o console da AWS, em **Systems Manager > Parameter Store**.

```bash
aws ssm get-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/MELHORENVIO_TOKEN --query '[Parameter.Name,Parameter.Type,Parameter.Version]'
```
4. Faça o [deploy](#deploy-e-rollback). O `deploy.sh` roda o seed em **todo** deploy, que cria ou atualiza as opções de entrega, apaga a antiga "Entrega de teste [FICTÍCIO]" e reaplica o endereço de origem.

**A origem do frete vem do perfil.** Endereço e serviços estão em `stores/yespack/profile.json` e são reaplicados a cada deploy: uma mudança do endereço do local de estoque feita no admin é sobrescrita. Mude no perfil. Um serviço retirado do perfil deixa de aparecer na loja, mas a opção dele continua no admin até ser apagada lá.

**Frete grátis:** no admin, página **Frete grátis**.

**Produtos de demonstração:** num banco que já tinha o seed de demonstração, rode-o de novo ([passo 6](#6-admin-dados-de-demonstração-e-chave-publicável)) para os produtos `[FICTÍCIO]` ganharem as medidas da folha aberta; produto sem folha ou sem peso e gramatura não é cotado.

O aceite do frete são os oito itens da [spec da 3c](../superpowers/specs/2026-12-30-fase-3c-melhor-envio-design.md#aceite). No sandbox, confira também os ids dos serviços do perfil (1 PAC, 2 SEDEX, 3 .Package, 4 .Com).

## E-mails (Amazon SES e Google Workspace)

Os e-mails do pedido saem pelo SES, de `pedidos@yespack.com.br`, e as respostas chegam à caixa `contato@` no Google Workspace. O que cada e-mail faz: [contrato](../contratos/emails.md).

Em produção (`NODE_ENV=production`, como na homologação) o backend **não sobe sem a configuração de e-mail**. Ela vem da stack da loja, então faça o `cdk deploy` (passo 2) **antes** do push no `main` que leva a Fase 3d; senão o deploy falha e volta à release anterior. Rode o `cdk deploy` de um checkout que já contenha a Fase 3d (o branch da fase, ou o `main` local depois do merge, antes do push): a stack do `main` antigo não cria os parâmetros `EMAIL_*`, e o deploy da homologação falha e volta atrás.

### 1. Google Workspace

No [admin do Google](https://admin.google.com): crie o Workspace do `yespack.com.br`, a caixa `contato@yespack.com.br` e, nela, o apelido `pedidos@yespack.com.br`. A verificação do domínio pede um TXT na Cloudflare; crie-o à mão no painel (o script não mexe nele).

### 2. Recursos na AWS

```bash
(cd infra/cdk && npx cdk diff)
(cd infra/cdk && npx cdk deploy --all)
```

A stack da loja cria:

- a identidade `yespack.com.br` no SES, com Easy DKIM e o MAIL FROM `envio.yespack.com.br`;
- o *configuration set* `facilecommerce-yespack`, com supressão de *bounces* e reclamações;
- a permissão de envio no papel do servidor (só com o remetente `pedidos@`);
- em `/facilecommerce/yespack/`, os parâmetros `EMAIL_FROM`, `EMAIL_OWNER_TO`, `SES_REGION`, `SES_CONFIGURATION_SET`, `ADMIN_PUBLIC_URL` e `BACKEND_PUBLIC_URL` (nada a gravar à mão);
- em `/facilecommerce/dns/`, os valores de DNS do SES (`ses-dkim-{1,2,3}-name` e `-value`, `ses-mail-from`, `ses-mail-from-mx`), que o script da Cloudflare lê.

### 3. DNS

O script da Cloudflare cuida destes registros, e de nenhum outro de e-mail:

| Registro | Valor | Quando |
|---|---|---|
| 3 CNAMEs `*._domainkey` | DKIM do SES | sempre |
| `envio` MX (10) e TXT | `feedback-smtp.us-east-1.amazonses.com` e `v=spf1 include:amazonses.com -all` | sempre |
| raiz TXT (SPF) | `v=spf1 include:_spf.google.com -all` (no lugar de `v=spf1 -all`) | sempre |
| `_dmarc` TXT | `v=DMARC1; p=reject; rua=mailto:contato@yespack.com.br` | sempre |
| raiz MX (1) | `smtp.google.com` (no lugar do MX nulo) | só com `--workspace-ready` |
| `google._domainkey` TXT | DKIM do Google | só com `--google-dkim` |

Os dois parâmetros, **sem** `--` antes deles:

- `--workspace-ready`: o Workspace e a caixa `contato@` já existem. Sem ele, o MX do Google aparece no plano como `pendente` e não é aplicado.
- `--google-dkim "v=DKIM1; k=rsa; p=..."`: o TXT gerado no admin do Google, em **Apps > Google Workspace > Gmail > Autenticar e-mail** (o valor não é segredo). Sem ele, o registro não é tocado.

Simule, leia a lista inteira e só então aplique (com `AWS_PROFILE=facilecommerce` no terminal):

```bash
pnpm --filter @facilecommerce/infra-cloudflare plan --workspace-ready
pnpm --filter @facilecommerce/infra-cloudflare apply --workspace-ready
```

Depois que o TXT do DKIM do Google existir no admin:

```bash
pnpm --filter @facilecommerce/infra-cloudflare plan --workspace-ready --google-dkim "v=DKIM1; k=rsa; p=..."
pnpm --filter @facilecommerce/infra-cloudflare apply --workspace-ready --google-dkim "v=DKIM1; k=rsa; p=..."
```

Em seguida, no admin do Google, clique em **Iniciar autenticação**.

O script para, sem aplicar nada, quando há conflito: um CNAME num nome que precisa de MX ou TXT (fora do raiz), mais de um registro do mesmo assunto ou um MX no raiz que não seja o nulo. Apague o registro indicado no painel da Cloudflare e simule de novo.

No console da AWS, em **SES > Identities > yespack.com.br**, espere o DKIM e o MAIL FROM ficarem verificados (pode levar algumas horas).

### 4. Endereços de teste (sandbox do SES)

A conta começa no **sandbox** do SES: só envia a endereços verificados, com limite baixo. Em **SES > Identities > Create identity > Email address** (região `us-east-1`, tag `project=facilecommerce`), cadastre cada endereço que vai comprar na homologação e clique no link que a AWS manda. Os endereços `@yespack.com.br`, como `contato@`, já valem pela identidade do domínio.

**Verifique o destinatário antes de testar.** No sandbox, o envio a um endereço não verificado volta como `MessageRejected`, e o quadro **E-mails** mostra "O SES recusou o e-mail: endereço inválido ou bloqueado.". Antes de concluir que o endereço está errado, confira se ele está verificado em **SES > Identities**; depois, use **Reenviar**.

Depois do deploy do backend, abra `https://api.yespack.com.br/email/logo` (o logo dos e-mails, público).

### 5. Conferir SPF, DKIM e DMARC

Faça um pedido de teste, abra o e-mail no Gmail e, em **⋮ > Mostrar original**, confira:

- **SPF:** `PASS`, com o domínio `envio.yespack.com.br`;
- **DKIM:** `PASS`, com o domínio `yespack.com.br`;
- **DMARC:** `PASS`;
- o e-mail está na caixa de entrada, não no spam.

Responda o e-mail: a resposta tem que chegar a `contato@`. Mande também um e-mail de `contato@` para um endereço seu e confira os mesmos três (ali o SPF é o do Google, no raiz).

O aceite completo são os itens da [spec da 3d](../superpowers/specs/2026-12-31-fase-3d-emails-ses-design.md#aceite). Um e-mail que falhou aparece no quadro **E-mails** do pedido, com a razão e o botão **Reenviar**. A falha transitória do SES é tentada de novo dentro do envio pelo SDK da AWS (até 3 tentativas); se ainda falhar, só o **Reenviar** manda de novo.

### 6. Acesso de produção do SES (antes do lançamento)

No console, em **SES > Account dashboard > Request production access**: tipo **Transactional**, site `https://yespack.com.br`, e descreva os e-mails (pedido confirmado, envio e cancelamento, só para quem comprou; *bounces* e reclamações entram na lista de supressão). A resposta costuma levar cerca de um dia. Sem esse acesso, o cliente real não recebe nada.

Com o acesso concedido, restrinja a permissão de envio em `infra/cdk/lib/store-stack.ts`: o recurso `identity/*` (exigido pelo sandbox, que autoriza também a identidade de cada destinatário) volta a ser só a identidade `yespack.com.br`; depois, `cdk diff`, `cdk deploy` e um pedido de teste.

## Operação

### Deploy e rollback

- **Deploy:** push no `main` com o CI verde. O log fica na aba Actions (o repositório é público, então o log também). Um deploy vale para todas as lojas: se uma falhar, todas voltam à release anterior.
- **Pilhas antes do push:** quando a release precisa de recurso novo, rode `cdk deploy` antes. A partir da 5b, o `deploy.sh` exige o segredo `facilecommerce/db/<slug>` de cada loja; veja o [primeiro deploy da 5b](../runbook.md#primeiro-deploy-da-fase-5b).
- **Rollback:** rode o workflow com o SHA completo de um commit anterior do `main`. Valem as 10 últimas imagens do ECR.

```bash
gh workflow run ci.yml --ref main -f sha=<sha-de-40-caracteres> --repo davidncuba/facilecommerce
```

O banco **não volta**: as migrações já aplicadas ficam. O deploy de um push só publica se o commit ainda for a ponta do `main`; senão o job termina verde, com o aviso `deploy pulado`, e quem publica é o commit mais novo (se o CI dele falhar, nada é publicado até o próximo). O `workflow_dispatch` publica sempre.

Depois de mudar um segredo ou parâmetro no SSM, é preciso um deploy (o mesmo comando, com o SHA atual) para o servidor ler o valor novo.

`STORE_SERVER_SECRET` e o segredo de origem também existem fora do servidor. Troque nesta ordem, sem intervalo:

1. Grave o valor novo no SSM e faça o deploy no servidor (o comando acima).
2. Se for o segredo de origem, rode o `apply` da Cloudflare (passo 4).
3. Atualize a variável na Vercel (Production e Preview) e **faça um novo deploy na Vercel**: mudar a variável não altera o que já está no ar.

**A loja falha entre o primeiro e o último passo** (o servidor já espera o valor novo e a Vercel ainda manda o antigo). No segredo de origem, `api` e `admin` também falham entre os passos 1 e 2, **inclusive os webhooks do Mercado Pago** (o Caddy espera o valor novo e a Cloudflare ainda manda o antigo; o Mercado Pago reenvia depois). Faça a troca fora do horário de uso.

### Logs

No CloudWatch, grupo `/facilecommerce/yespack` (fluxos `backend-yespack`, `caddy` e `redis`, guardados por 14 dias). Cada outra loja tem o grupo `/facilecommerce/<slug>`; o Caddy e o Redis, que são do servidor, ficam no da Yespack:

```bash
aws logs tail /facilecommerce/yespack --since 1h --follow
aws logs tail /facilecommerce/yespack --since 1h --log-stream-names backend-yespack
```

### Entrar no servidor

Não há SSH nem porta 22.

```bash
ID=$(aws ec2 describe-instances \
  --filters Name=tag:facilecommerce:role,Values=app Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].InstanceId' --output text)
aws ssm start-session --target "$ID" \
  --document-name AWS-StartInteractiveCommand --parameters command="sudo -i"
```

A release no ar é `/opt/facilecommerce/current` (é de onde se roda o `docker compose`). Para publicar à mão: `/opt/facilecommerce/bin/facile-deploy <sha>`.

### Mudanças no preparo do servidor

O user data roda **só quando a instância nasce**. Mudanças nele ou no `facile-deploy` (`infra/cdk/lib/user-data/`) **não chegam à instância existente**, mesmo com `cdk deploy` (que pode parar e ligar o servidor). Ou atualize o arquivo à mão pelo SSM, ou troque a instância (por exemplo, com `userDataCausesReplacement` no CDK) e faça um deploy em seguida. O `deploy.sh`, o compose e o Caddyfile vão dentro da imagem e são atualizados a cada deploy (o compose, o Caddyfile e a lista de lojas são gerados no build, a partir de `stores/*/deploy.json`).

### Faixas de IP da Cloudflare

O servidor só aceita a porta 443 vinda da Cloudflare. De tempos em tempos, compare `infra/cdk/lib/cloudflare-ips.ts` com <https://www.cloudflare.com/ips/>. Se mudou, atualize o arquivo e a data, rode `pnpm --filter @facilecommerce/infra-cdk test`, depois `cdk diff` e `cdk deploy`.

### Busca vazia ou em inglês num banco que já existia

O índice se refaz de hora em hora. Para na hora: no admin, **Settings > Search**, índice `product`, reindexar (depois do `db:migrate`).
