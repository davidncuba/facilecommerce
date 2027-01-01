# shellcheck shell=bash
# Acesso ao banco que o deploy.sh e o drop-store.sh dividem. Carregado com `.`;
# quem carrega exporta AWS_REGION e DB_HOST.

# db_credentials <id do segredo>: quatro linhas, usuário e senha crus e
# codificados para a URL. Sai com erro se o segredo faltar ou vier sem os dois.
db_credentials() {
  local secret
  secret="$(aws secretsmanager get-secret-value --secret-id "$1" \
    --query SecretString --output text)" || return 1
  printf '%s' "$secret" | python3 -I -c '
import json, sys, urllib.parse
secret = json.load(sys.stdin)
pair = [secret.get("username"), secret.get("password")]
# Uma quebra de linha mudaria o número de linhas da saída.
if not all(isinstance(v, str) and v and "\n" not in v and "\r" not in v for v in pair):
    sys.exit(1)
print("\n".join(pair + [urllib.parse.quote(v, safe="") for v in pair]))
'
}

# psql_as <usuário> <senha> [opções do psql]: psql no banco postgres do RDS,
# com o SQL pela entrada padrão. As senhas vão pelo ambiente, e o docker só
# recebe o nome das variáveis (-e NOME): nada na linha de comando. Repassa
# APP_DB_PASSWORD, a senha do usuário da loja, se definida.
psql_as() {
  local user="$1" password="$2"
  shift 2
  PGHOST="$DB_HOST" PGUSER="$user" PGPASSWORD="$password" \
    PGDATABASE=postgres PGSSLMODE=require PGCONNECT_TIMEOUT=10 \
    docker run --rm -i -e PGHOST -e PGUSER -e PGPASSWORD -e PGDATABASE \
    -e PGSSLMODE -e PGCONNECT_TIMEOUT -e APP_DB_PASSWORD postgres:16-alpine \
    psql -X -q -v ON_ERROR_STOP=1 "$@"
}
