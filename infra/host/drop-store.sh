#!/usr/bin/env bash
# Remove do servidor uma loja que saiu: container, ambiente, banco e usuário do
# banco. Roda como root na EC2, pelo SSM, de dentro da release no ar:
#   /opt/facilecommerce/current/drop-store.sh <slug> <banco> <usuário do banco>
# Não desfaz nada: o banco some com os dados. O certificado da zona fica, porque
# outra loja pode usar.
set -euo pipefail
umask 077

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
. "$here/db-lib.sh"

usage="uso: drop-store.sh <slug> <banco> <usuário do banco>"
slug="${1:?$usage}"
database="${2:?$usage}"
app_user="${3:?$usage}"

die() {
  printf 'drop-store %s: ERRO: %s\n' "$slug" "$*" >&2
  exit 1
}

log() {
  printf 'drop-store %s: %s\n' "$slug" "$*"
}

[ "$slug" != yespack ] || die "a loja yespack não é removida por este script"
[[ "$slug" =~ ^[a-z][a-z0-9]{1,19}$ ]] || die "slug inválido"
# Os nomes seguem o slug: um erro de digitação não apaga o banco de outra loja.
[ "$database" = "fc_$slug" ] || die "o banco da loja $slug é fc_$slug, não $database"
[ "$app_user" = "fc_${slug}_app" ] ||
  die "o usuário da loja $slug é fc_${slug}_app, não $app_user"

# FACILE_ETC só muda nos testes. O DB_HOST vem do host.env do user data, como
# no facile-deploy; a região e o segredo do mestre são os dele.
export FACILE_ETC="${FACILE_ETC:-/etc/facilecommerce}"
if [ -z "${DB_HOST:-}" ] && [ -f "$FACILE_ETC/host.env" ]; then
  # shellcheck source=/dev/null
  . "$FACILE_ETC/host.env"
fi
export DB_HOST="${DB_HOST:?DB_HOST ausente em $FACILE_ETC/host.env}"
export AWS_REGION="${AWS_REGION:-us-east-1}"
DB_SECRET_ID="${DB_SECRET_ID:-facilecommerce/rds-master}"

mapfile -t master < <(db_credentials "$DB_SECRET_ID")
[ "${#master[@]}" = 4 ] || die "não consegui ler o segredo do mestre $DB_SECRET_ID"

# Pelo rótulo do compose: o nome do container tem o do projeto na frente.
mapfile -t containers < <(docker ps -aq \
  --filter label=com.docker.compose.project=facilecommerce \
  --filter "label=com.docker.compose.service=backend-$slug")
if [ "${#containers[@]}" -gt 0 ]; then
  log "removendo o container backend-$slug"
  docker rm -f "${containers[@]}" > /dev/null
fi

log "apagando o banco $database e o usuário $app_user"
# Os nomes já passaram pela conferência acima: só letras, números e _.
psql_as "${master[0]}" "${master[1]}" <<SQL
DROP DATABASE IF EXISTS "$database" WITH (FORCE);
DROP ROLE IF EXISTS "$app_user";
SQL

rm -f "${FACILE_ETC:?}/$slug.env"
log "removida"
