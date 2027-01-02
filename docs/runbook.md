# Runbook de operação

O que fazer no dia a dia e quando algo quebra. A criação do ambiente e os detalhes de cada serviço estão em [operacao/homologacao.md](operacao/homologacao.md); criar e remover lojas, em [stores.md](stores.md).

Os comandos partem da raiz do repositório. Em cada terminal novo:

```bash
export AWS_PROFILE=facilecommerce AWS_REGION=us-east-1 AWS_PAGER=""
aws sts get-caller-identity --query Account --output text   # tem que dar 887970540108
```

O perfil `facilecommerce` é o usuário de deploy, com permissão mínima. Onde o texto diz **(administrador)**, use o console ou outra credencial **da conta 887970540108**; nunca os perfis `default` ou `admin` desta máquina, nem a conta do FacilWork. **Segredos** nunca vão no chat, num arquivo nem na linha de comando.

## Deploy

Push no `main` com o CI verde (com a variável `DEPLOY_ENABLED` ligada). O log fica na aba **Actions**.

- **Um deploy vale para todas as lojas.** Se uma falhar, todas voltam à release anterior, e o log diz qual loja falhou.
- **As pilhas vêm antes do push.** Quando a release precisa de recurso novo (loja nova, mudança em `infra/cdk`), rode `cdk deploy` antes. O `deploy.sh` para se faltar o segredo `facilecommerce/db/<slug>` de qualquer loja.

  ```bash
  (cd infra/cdk && npx cdk diff FacileShared FacileStore-yespack)
  (cd infra/cdk && npx cdk deploy FacileShared FacileStore-yespack)
  ```

  Inclua `FacileStore-<slug>` de cada loja que mudou.
- Depois de mudar um parâmetro ou segredo, o servidor só lê o valor novo com um deploy: rode o workflow com o [SHA que está no ar](#qual-sha-está-no-ar) (o mesmo comando do rollback).

### Qual SHA está no ar

A release em uso é o link `/opt/facilecommerce/current`, que aponta para `/opt/facilecommerce/releases/<sha>`. No servidor, `readlink -f /opt/facilecommerce/current`; daqui, pelo SSM:

```bash
ID=$(aws ec2 describe-instances \
  --filters Name=tag:facilecommerce:role,Values=app Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].InstanceId' --output text)
CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
  --comment "sha no ar" --parameters 'commands=readlink -f /opt/facilecommerce/current' \
  --query Command.CommandId --output text)
sleep 5
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" \
  --query StandardOutputContent --output text
```

O SHA é o fim do caminho (40 caracteres). Não use o último commit do `main`: ele pode não ter chegado ao ar (deploy falho ou rollback).

### Primeiro deploy da Fase 5b

Cada loja passa a ter o seu usuário de banco. No primeiro deploy, o banco `fc_yespack` e o que há nele passam do usuário mestre para `fc_yespack_app`. Faça fora do horário de uso: a troca trava as tabelas por instantes (se não conseguir a trava em 60 s, o deploy falha e volta; rode de novo).

1. Antes do push: `cdk deploy FacileShared FacileStore-yespack` (comandos acima).
2. Faça o push e espere o deploy verde.
3. [Entre no servidor](operacao/homologacao.md#entrar-no-servidor) e confira:

```bash
# Só o usuário, sem a senha: postgres://fc_yespack_app
grep -o '^DATABASE_URL=postgres://[^:]*' /etc/facilecommerce/yespack.env

bash <<'EOF'
export AWS_REGION=us-east-1
. /etc/facilecommerce/host.env
export DB_HOST
. /opt/facilecommerce/current/db-lib.sh
mapfile -t master < <(db_credentials facilecommerce/rds-master)
psql_as "${master[0]}" "${master[1]}" -d fc_yespack <<'SQL'
SELECT pg_get_userbyid(datdba) AS dono_do_banco FROM pg_database WHERE datname = 'fc_yespack';
SELECT tableowner, count(*) FROM pg_tables WHERE schemaname = 'public' GROUP BY 1;
SQL
EOF
```

O dono do banco e de todas as tabelas tem que ser `fc_yespack_app`. Confira também o `/health`, o admin e um pedido de teste.

A posse não volta num rollback, e não precisa: o mestre é membro do papel da loja, então uma release anterior à 5b, que conecta como mestre, continua lendo e gravando.

## Rollback

Rode o workflow com o SHA completo de um commit anterior do `main` (valem as 10 últimas imagens do ECR). Sem o `gh`: **Actions > CI > Run workflow**.

```bash
git log --format='%H %s' -10 origin/main
gh workflow run ci.yml --ref main -f sha=<sha-de-40-caracteres> --repo davidncuba/facilecommerce
```

- Volta **o código e a configuração de todas as lojas** daquela release.
- **O banco não volta:** migrações e usuários de banco ficam como estão.
- Uma release anterior à criação de uma loja **tira o container dessa loja** do ar.

## Restauração do backup

O RDS guarda 7 dias de backup. Este roteiro restaura para uma instância **nova e temporária**, compara com o banco no ar e a apaga. O banco no ar não é tocado. **[custa]** enquanto a instância existir: apague no mesmo dia.

Precisa da permissão `RestauracaoDeTeste` de [`infra/iam/facilecommerce-deploy-policy.json`](../infra/iam/facilecommerce-deploy-policy.json). Se a política já está na conta, publique a versão nova uma vez **(administrador)**:

```bash
aws iam create-policy-version --profile <perfil-administrador> \
  --policy-arn arn:aws:iam::887970540108:policy/facilecommerce-deploy \
  --policy-document file://infra/iam/facilecommerce-deploy-policy.json \
  --set-as-default
```

A AWS guarda no máximo 5 versões; se recusar, apague uma antiga no console.

### 1. Restaurar

Mesmo grupo de sub-redes e de segurança do banco no ar, sem acesso público.

```bash
RESTORE=facilecommerce-restore-$(date +%Y%m%d)
read -r SUBNET SG < <(aws rds describe-db-instances --db-instance-identifier facilecommerce \
  --query 'DBInstances[0].[DBSubnetGroup.DBSubnetGroupName,VpcSecurityGroups[0].VpcSecurityGroupId]' \
  --output text)
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier facilecommerce \
  --target-db-instance-identifier "$RESTORE" \
  --use-latest-restorable-time \
  --db-subnet-group-name "$SUBNET" \
  --vpc-security-group-ids "$SG" \
  --db-instance-class db.t4g.micro \
  --no-publicly-accessible --no-multi-az --no-deletion-protection \
  --tags Key=project,Value=facilecommerce \
  --query 'DBInstance.DBInstanceStatus' --output text
aws rds wait db-instance-available --db-instance-identifier "$RESTORE"   # demora vários minutos
```

Se o `wait` estourar o tempo, rode-o de novo.

### 2. Conferir pela EC2

No mesmo terminal. O script roda no servidor, que alcança as duas instâncias e lê a senha do mestre (a restaurada tem a mesma), e conta pedidos e tabelas em `fc_yespack` no banco no ar e na cópia.

Ele carrega o `db-lib.sh` da release no ar, que só existe da Fase 5b em diante: com uma release anterior no ar (depois de um rollback, por exemplo), o `.` falha com "No such file". Confira o [SHA no ar](#qual-sha-está-no-ar) antes.

```bash
HOST=$(aws rds describe-db-instances --db-instance-identifier "$RESTORE" \
  --query 'DBInstances[0].Endpoint.Address' --output text)
ARQ=$(mktemp)
cat > "$ARQ" <<'EOF'
set -euo pipefail
export AWS_REGION=us-east-1
. /etc/facilecommerce/host.env
. /opt/facilecommerce/current/db-lib.sh
mapfile -t master < <(db_credentials facilecommerce/rds-master)
for DB_HOST in "$DB_HOST" RESTORE_HOST; do
  export DB_HOST
  echo "== $DB_HOST"
  psql_as "${master[0]}" "${master[1]}" -d fc_yespack <<'SQL'
SELECT count(*) AS pedidos, max(created_at) AS ultimo_pedido FROM "order";
SELECT count(*) AS tabelas FROM information_schema.tables WHERE table_schema = 'public';
SQL
done
EOF
B64=$(sed "s/RESTORE_HOST/$HOST/" "$ARQ" | base64 | tr -d '\n')
rm -f "$ARQ"
ID=$(aws ec2 describe-instances \
  --filters Name=tag:facilecommerce:role,Values=app Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].InstanceId' --output text)
CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
  --comment "conferir restauracao" \
  --parameters "{\"commands\":[\"echo $B64 | base64 -d | bash\"]}" \
  --query Command.CommandId --output text)
sleep 45
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" \
  --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
```

Esperado: `Success`, o **mesmo número de tabelas** nos dois e, na cópia, pedidos iguais ou um pouco abaixo dos do banco no ar (a restauração vai até cerca de 5 minutos atrás). Se vier `InProgress`, repita o último comando. Anote a data e o resultado.

### 3. Apagar a cópia (**apaga**)

Confira o nome: tem que começar por `facilecommerce-restore-`.

```bash
echo "$RESTORE"
aws rds delete-db-instance --db-instance-identifier "$RESTORE" \
  --skip-final-snapshot --delete-automated-backups \
  --query 'DBInstance.DBInstanceStatus' --output text
aws rds wait db-instance-deleted --db-instance-identifier "$RESTORE"
```

### Perda de dados de verdade

O roteiro acima é o ensaio. Trocar o banco no ar pela cópia **não foi ensaiado** e é tarefa de **(administrador)**: o servidor usa o endereço da instância `facilecommerce`, então a troca passa por renomear a atual e dar esse nome à restaurada, com o backend parado, e depois conferir o `cdk diff`. Não apague a original antes de conferir os dados.

## Rotação de segredos

Depois de cada troca no SSM ou no Secrets Manager, **faça um deploy** (workflow com o [SHA no ar](#qual-sha-está-no-ar)). Parâmetros de outra loja: troque `yespack` pelo slug.

### JWT e cookie

As sessões do admin caem e os convites pendentes deixam de valer.

```bash
bash -c 'V=$(openssl rand -hex 32) && printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/JWT_SECRET --type SecureString --value file:///dev/stdin --overwrite --query Version --output text'
bash -c 'V=$(openssl rand -hex 32) && printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/COOKIE_SECRET --type SecureString --value file:///dev/stdin --overwrite --query Version --output text'
```

### Segredo da loja e segredo de origem

Existem também na Vercel e, o de origem, na Cloudflare: siga a ordem de [Deploy e rollback](operacao/homologacao.md#deploy-e-rollback), fora do horário de uso. Para gerar o valor novo, o mesmo comando acima com o nome:

- loja: `/facilecommerce/yespack/STORE_SERVER_SECRET`;
- origem: `/facilecommerce/edge/origin-auth-secret`. Vale para **todas** as lojas: rode o `apply` da Cloudflare em cada zona (`--zone <zona>`) e atualize cada projeto da Vercel.

### Mercado Pago e Melhor Envio

Gere a credencial no painel do serviço e grave por cima. São os comandos de [homologacao.md](operacao/homologacao.md#5-mercado-pago-e-primeiro-deploy) e de [Frete](operacao/homologacao.md#frete-melhor-envio), trocando `--tags Key=project,Value=facilecommerce` por `--overwrite`:

- `/facilecommerce/yespack/MERCADOPAGO_ACCESS_TOKEN`
- `/facilecommerce/yespack/MERCADOPAGO_WEBHOOK_SECRET` (entre a troca no painel e o deploy os avisos são recusados; o Mercado Pago reenvia)
- `/facilecommerce/yespack/MELHORENVIO_TOKEN`

Revogue a credencial antiga depois de conferir.

### Token da Cloudflare

Não precisa de deploy: só o script da Cloudflare o lê. Crie o token novo com as [mesmas permissões](operacao/homologacao.md#4-cloudflare), grave, simule e só então apague o antigo no painel.

```bash
bash -c 'read -rsp "Token da Cloudflare: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/cloudflare/api-token --type SecureString --value file:///dev/stdin --overwrite --query Version --output text'
pnpm --filter @facilecommerce/infra-cloudflare plan
```

### Senha do usuário de banco de uma loja (administrador)

Grave uma senha nova no segredo `facilecommerce/db/<slug>` e faça um deploy: o `db-user.sql` a aplica no Postgres. O usuário continua `fc_<slug>_app`.

```bash
bash -c 'P=$(openssl rand -hex 24) && printf "{\"username\":\"fc_<slug>_app\",\"password\":\"%s\"}" "$P" | aws secretsmanager put-secret-value --profile <perfil-administrador> --region us-east-1 --secret-id facilecommerce/db/<slug> --secret-string file:///dev/stdin --query VersionId --output text'
```

**Faça o deploy logo em seguida.** Durante ele, a loja pode falhar por instantes. Se o deploy falhar depois de trocar a senha no banco, o ambiente restaurado ainda tem a senha antiga e a loja não conecta: corrija a causa e rode o deploy de novo.

### Senha do mestre do RDS (administrador)

Só o deploy, o `drop-store.sh` e a conferência da restauração a usam; as lojas não. Ela precisa mudar nos dois lugares, e o deploy falha enquanto estiverem diferentes. Pelo console, para a senha não passar pelo terminal:

1. Gere uma senha longa, só com letras e números.
2. **RDS > Databases > facilecommerce > Modify > New master password**, aplicando imediatamente.
3. **Secrets Manager > facilecommerce/rds-master > Retrieve secret value > Edit**: troque só o campo `password`.
4. Faça um deploy para conferir.

## Alarmes

Chegam por e-mail (`facilecommerce-alarms`); sem a assinatura confirmada, nada chega. Estado e histórico no console, em **CloudWatch > Alarms**. Para os passos no servidor, [entre nele](operacao/homologacao.md#entrar-no-servidor).

### `facilecommerce-backend-health`

O `/health` da **Yespack** (porta 9000) falhou por 5 minutos, ou o servidor parou de enviar a métrica. As outras lojas não são conferidas.

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://api.yespack.com.br/health
aws logs tail /facilecommerce/yespack --since 30m
```

No servidor:

```bash
cd /opt/facilecommerce/current
docker compose ps
free -m; df -h /
systemctl status facile-health.timer
docker compose restart backend-yespack   # se o container estiver travado
```

Começou logo depois de um deploy: faça o [rollback](#rollback). `curl` 200 e alarme aceso: o problema é o envio da métrica (`journalctl -u facile-health.service`).

### `facilecommerce-ec2-status`

A AWS não alcança a instância. No console **(administrador)**, **EC2 > Instances > facilecommerce-app > Status checks**: reinicie; se continuar, pare e ligue (o IP fixo se mantém). Os containers sobem sozinhos; confira o `/health`.

### `facilecommerce-rds-storage`

Menos de 2 GB livres nos 20 GB do banco. Veja em **RDS > facilecommerce > Monitoring** desde quando cresce. Para aumentar (**[custa]**, e o RDS não deixa diminuir depois), suba `allocatedStorage` em `infra/cdk/lib/shared-stack.ts`, rode `cdk diff` e `cdk deploy FacileShared` e faça o commit.

### `facilecommerce-rds-cpu`

CPU do banco acima de 80% por 15 minutos. Veja o pico em **Monitoring** e o que rodava no log (`aws logs tail /facilecommerce/yespack --since 1h`): importação de produtos, reindexação ou tráfego anormal. Pico curto que passa sozinho não pede ação; se for constante, a saída é uma instância maior (**[custa]**).

## Sentry

Recebe só erros, sem dados pessoais e sem tracing. Sem DSN fica desligado. São dois projetos no Sentry (backend e loja).

| Onde | Variável | O quê |
|---|---|---|
| SSM `/facilecommerce/<slug>/` | `SENTRY_DSN` | DSN do backend |
| SSM `/facilecommerce/<slug>/` | `SENTRY_ENVIRONMENT` | opcional; vazio vale `homolog` |
| Vercel (Production e Preview) | `NEXT_PUBLIC_SENTRY_DSN` | DSN da loja |
| Vercel (Production e Preview) | `SENTRY_ENVIRONMENT` | opcional; vazio vale `homolog` |

Backend: grave o DSN e faça um deploy. Para trocar um que já existe, use `--overwrite` no lugar de `--tags ...`.

```bash
bash -c 'read -rsp "DSN do backend: " V; echo; [ -n "$V" ] || { echo "vazio, nada gravado"; exit 1; }; printf "%s" "$V" | aws ssm put-parameter --profile facilecommerce --no-cli-pager --name /facilecommerce/yespack/SENTRY_DSN --type SecureString --value file:///dev/stdin --tags Key=project,Value=facilecommerce --query Version --output text'
```

Loja: cadastre na Vercel e **faça um novo deploy na Vercel** (o valor entra no build). Não crie `NEXT_PUBLIC_SENTRY_ENVIRONMENT`: o build a preenche a partir de `SENTRY_ENVIRONMENT`.

Para desligar, apague o parâmetro **(administrador)** ou a variável, e publique de novo. Erros capturados dentro do webhook do Mercado Pago, dos jobs e dos subscribers ficam **só no log**: não espere vê-los no Sentry.

## Nova loja

Siga [stores.md](stores.md), na ordem: pasta e segredos, `cdk deploy`, Cloudflare e só então o push.
