# Lojas: criar e remover

Todas as lojas rodam na mesma EC2 e no mesmo RDS, cada uma com a sua pasta em `stores/<slug>/`, o seu container, o seu banco `fc_<slug>` e a sua pilha `FacileStore-<slug>`. A criação do ambiente (conta, pilhas, token da Cloudflare) está em [operacao/homologacao.md](operacao/homologacao.md); o dia a dia (rollback, backup, segredos, alarmes), no [runbook](runbook.md).

Os comandos partem da raiz do repositório. Em cada terminal novo:

```bash
export AWS_PROFILE=facilecommerce AWS_REGION=us-east-1 AWS_PAGER=""
aws sts get-caller-identity --query Account --output text   # tem que dar 887970540108
pnpm install
```

Nos comandos, troque `<slug>` e `<zona>`. Marcas usadas abaixo: **[custa]** passa a gerar (ou mantém) cobrança; **[apaga]** apaga dados sem volta.

## Antes de criar

- **Memória.** A EC2 é uma `t4g.small`, com 2 GB para todas as lojas, o Caddy e o Redis. Cada loja tem `memLimit` (teto do container) e `nodeHeapMb` (heap do Node) no `deploy.json`. A Yespack tem teto de 1400 MB e uma loja nova nasce com 600 MB: a soma já encosta no total do servidor, e o deploy ainda roda migrações com os containers no ar. Antes da segunda loja, reduza o teto da Yespack ou aumente a instância (**[custa]**).
- **Só endereço do Brasil.** O perfil aceita UF de 2 letras e CEP de 8 dígitos. Uma loja de outro país precisa estender o `StoreProfileSchema` (`apps/backend/src/lib/store-profile.ts`), o que está previsto para a Fase 7.
- **Zona nova** (domínio que não é `yespack.com.br`): a zona precisa existir na Cloudflare, e o token dela precisa das mesmas permissões de zona nesta nova.
- Slug: de 2 a 20 letras minúsculas ou números, começando por letra. `cloudflare`, `edge`, `dns`, `config`, `db` e `host` são reservados.

## Criar

### 1. Gerar a pasta e os segredos

Os endereços precisam ser subdomínios da zona de um nível só (`loja-api.<zona>`, não `api.loja.<zona>`: o certificado universal da Cloudflare não cobre o segundo nível), diferentes entre si e dos de todas as outras lojas. Simule primeiro:

```bash
bash infra/scripts/new-store <slug> --zone <zona> --api <host-da-api> --admin <host-do-admin> --dry-run
```

Depois rode sem `--dry-run`. Com vitrine, acrescente `--storefront <host>` (o script cuida do DNS e do CORS; o aplicativo da loja na Vercel é à parte). Ele grava `deploy.json`, `host.env` e `profile.json` e cria `JWT_SECRET`, `COOKIE_SECRET` e `STORE_SERVER_SECRET` em `/facilecommerce/<slug>/`. Se só os segredos falharem, repita com `bash infra/scripts/init-secrets.sh <slug>`.

O `host.env` dá à loja um banco do Redis só dela: o menor livre de 0 a 15 (`REDIS_URL=.../1`, `/2`...; a Yespack usa o `/0`). Não repita o número se editar à mão: filas e cache têm nomes fixos, e uma loja pegaria os da outra. O gerador recusa número repetido.

### 2. Conferir o perfil e fazer o commit

- `profile.json`: troque tudo o que está `[FICTÍCIO]` (nome e endereço do estoque, CEP) e confira o nome da loja. **Faça isso antes do primeiro deploy**: canal de venda e região são achados pelo nome, e mudar o nome depois cria outros.
- `profile.json`, bloco `mercadoPago` (opcional, só para loja que recebe pelo Mercado Pago): `statementDescriptor` é o texto da fatura do cartão (até 50 caracteres; o emissor mostra uns 10, então comece pela marca), `itemTitle` é o nome do pedido na tela do MP e `categoryId` vai ao antifraude (padrão `others`). Sem o bloco, a fatura sai sem texto da loja e o título é `Pedido <storeName>`.
- `deploy.json`: a loja nasce sem pagamento, frete, e-mail e S3. Com `"files": "local"` **as fotos enviadas pelo admin ficam em `/app/static`, dentro do container, sem volume**: sobrevivem a um reinício do container, mas somem em todo deploy (cada deploy cria o container de novo, com outra imagem) e sempre que o container for recriado. Serve só para experimentar; loja de verdade usa `"files": "s3"` (**[custa]** o armazenamento). Mude antes de cadastrar produtos. Pagamento, frete e e-mail pedem também os parâmetros deles no SSM e no `host.env`.

```bash
git add stores/<slug>
git commit -m "feat(lojas): loja <slug>"
```

**Não faça o push ainda**: o deploy falha, para todas as lojas, se o segredo do banco da loja nova não existir.

### 3. Pilha da loja (**[custa]**)

Cria o segredo `facilecommerce/db/<slug>`, o grupo de logs `/facilecommerce/<slug>` e, conforme o `deploy.json`, o balde S3 e o SES. O segredo é cobrado por mês. Leia o `diff` antes; a pilha `FacileShared` vai junto se tiver mudado.

```bash
(cd infra/cdk && npx cdk diff FacileStore-<slug>)
(cd infra/cdk && npx cdk deploy FacileStore-<slug>)
```

### 4. Cloudflare

Cria os registros DNS, o certificado de origem, as regras e o aplicativo do Access da loja. Leia o plano inteiro antes de aplicar.

```bash
pnpm --filter @facilecommerce/infra-cloudflare plan --zone <zona>
pnpm --filter @facilecommerce/infra-cloudflare apply --zone <zona>
```

### 5. Deploy

```bash
git push   # no main
```

O CI constrói a imagem e publica. Um deploy vale para todas as lojas: se a nova falhar, todas voltam à versão anterior, e o log diz qual falhou.

### 6. Usuário do admin

Por convite, para a senha ser escolhida no navegador e não passar por linha de comando. Entre no servidor ([como entrar](operacao/homologacao.md#entrar-no-servidor)) e rode:

```bash
cd /opt/facilecommerce/current
. ./.env        # define IMAGE
read -r EMAIL   # digite o e-mail do usuário
docker run --rm --network facilecommerce_default \
  --env-file /etc/facilecommerce/<slug>.env "$IMAGE" \
  npx medusa user -e "$EMAIL" --invite
```

A saída traz `Invite token: ...`. Abra `https://<host-do-admin>/app/invite?token=<token>` e escolha a senha. O comando usa `docker run`, e não o compose, para o token não ir para o CloudWatch; não o cole no chat. Ele sobe mais um processo do Medusa por instantes: faça fora do horário de uso.

O e-mail precisa estar em `/facilecommerce/config/access-emails` para passar pelo Cloudflare Access.

### 7. Conferir

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://<host-da-api>/health      # 200
```

- **Admin:** entre em `https://<host-do-admin>/app`.
- **Store API:** copie a chave publicável no admin (Settings > Publishable API Keys, `store-<slug>`) e rode. Deve vir a região da loja.

```bash
read -r PK   # cole a chave publicável
curl -s -H "x-publishable-api-key: $PK" https://<host-da-api>/store/regions
```

- **Logs:** `aws logs tail /facilecommerce/<slug> --since 1h`.

## Remover

Não vale para a `yespack`. Siga a ordem: a pilha sai enquanto a pasta ainda existe (o CDK só conhece as lojas de `stores/`), e o banco só é apagado depois do deploy sem a loja (antes disso, um deploy o recriaria). Se for preciso guardar os dados, exporte ou tire um snapshot do RDS (**[custa]**) antes.

### 1. Pilha da loja (**[apaga]** o SES e os parâmetros gerados pelo CDK)

```bash
(cd infra/cdk && npx cdk destroy FacileStore-<slug>)
```

A loja perde o acesso ao S3 e ao SES na hora. O segredo do banco, o grupo de logs e o balde de arquivos **ficam** e continuam cobrados até serem apagados (passo 4). Faça o passo 2 em seguida: até lá, um deploy falharia para todas as lojas.

### 2. Tirar a pasta e publicar

Anote antes o número do banco do Redis da loja (o fim de `REDIS_URL` em `stores/<slug>/host.env`).

```bash
git rm -r stores/<slug>
git commit -m "chore(lojas): remove a loja <slug>"
git push   # no main
```

Espere o deploy terminar verde: o `docker compose up --remove-orphans` tira o container da loja.

Depois, no servidor, limpe o banco do Redis dela (**[apaga]** as filas e o cache da loja). Confira o número: o `0` é o da Yespack.

```bash
cd /opt/facilecommerce/current
docker compose exec redis redis-cli -n <número> flushdb
```

### 3. Banco e usuário do banco (**[apaga]** o banco com todos os dados)

Confira o slug antes de rodar. Não há volta.

```bash
ID=$(aws ec2 describe-instances \
  --filters Name=tag:facilecommerce:role,Values=app Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].InstanceId' --output text)
CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
  --comment "drop-store <slug>" \
  --parameters 'commands=/opt/facilecommerce/current/drop-store.sh <slug> fc_<slug> fc_<slug>_app' \
  --query Command.CommandId --output text)
sleep 30
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" \
  --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
```

### 4. O que ficou na AWS (**[apaga]**)

O usuário de deploy (`facilecommerce`) não tem permissão para apagar: use o console, ou outra credencial **da conta 887970540108** (nunca a do FacilWork).

- Segredo `facilecommerce/db/<slug>`. Por padrão a AWS o guarda por uns dias antes de apagar, e nesse prazo o nome fica ocupado. Apagar na hora, sem recuperação, é escolha de quem opera:

  ```bash
  aws secretsmanager delete-secret --secret-id facilecommerce/db/<slug>   # com --force-delete-without-recovery, apaga já
  ```

- Grupo de logs:

  ```bash
  aws logs delete-log-group --log-group-name /facilecommerce/<slug>
  ```

- Parâmetros `/facilecommerce/<slug>/*`:

  ```bash
  aws ssm get-parameters-by-path --path /facilecommerce/<slug>/ --query 'Parameters[].Name' --output text
  aws ssm delete-parameters --names <os nomes listados>   # até 10 por vez
  ```

- Se a loja usava S3: o balde `facilecommerce-<slug>-files-887970540108` (esvazie e apague).

### 5. Cloudflare, à mão (**[apaga]**)

O script nunca apaga. No painel:

- os registros A de `<host-da-api>` e `<host-do-admin>` (e o CNAME da vitrine, os registros de e-mail e o projeto na Vercel, se houver);
- o aplicativo do Access `facilecommerce-<slug>-admin` (com vitrine, também `facilecommerce-<slug>-storefront` e `facilecommerce-<slug>-storefront-acme`).

Depois, se sobrou alguma loja na zona, rode o `plan` e o `apply` (passo 4 da criação) para tirar os endereços das regras. Como a lista de endereços mudou, o `apply` reemite o certificado de origem na hora e o grava no SSM; o novo chega ao Caddy no próximo deploy. O antigo continua válido até lá (e depois) e pode ser revogado no painel da Cloudflare (SSL/TLS > Origin Server) depois desse deploy.
