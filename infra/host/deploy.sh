#!/usr/bin/env bash
# Publica a release copiada em /opt/facilecommerce/releases/<sha>/. Roda como
# root na EC2, chamado pelo facile-deploy.
#   deploy.sh <sha> <image-uri>
# Sai 0 só com /health 200. Em falha, volta o ambiente e os containers da
# release apontada por current. As migrações do banco não são desfeitas.
set -euo pipefail
umask 077

sha="${1:?uso: deploy.sh <sha> <image-uri>}"
image="${2:?uso: deploy.sh <sha> <image-uri>}"
: "${AWS_REGION:?}" "${SSM_PREFIX:?}" "${DB_SECRET_ID:?}" "${DB_HOST:?}"
: "${ORIGIN_SECRET_PARAM:?}"
export AWS_REGION

# FACILE_ROOT, FACILE_ETC e HEALTH_TIMEOUT só mudam nos testes.
root="${FACILE_ROOT:-/opt/facilecommerce}"
export FACILE_ETC="${FACILE_ETC:-/etc/facilecommerce}"
health_timeout="${HEALTH_TIMEOUT:-300}"
release="$root/releases/$sha"
database=fc_yespack
managed=(yespack.env caddy.env edge/origin.pem edge/origin-key.pem)

# O IMAGE de cada release vem do .env dela; o do shell teria precedência.
unset IMAGE

log() {
  printf 'deploy %s: %s\n' "${sha:0:12}" "$*"
}

die() {
  log "ERRO: $*" >&2
  exit 1
}

# compose <pasta da release> <comando...>
compose() {
  local dir="$1"
  shift
  docker compose --project-directory "$dir" -f "$dir/compose.yml" "$@" \
    < /dev/null
}

wait_health() {
  local deadline=$((SECONDS + health_timeout)) code
  while true; do
    code="$(curl -s -o /dev/null --max-time 5 -w '%{http_code}' \
      http://127.0.0.1:9000/health || true)"
    [ "$code" = "200" ] && return 0
    [ "$SECONDS" -lt "$deadline" ] || return 1
    sleep 2
  done
}

# Sobe os containers de uma release. Cada passo confere o anterior: dentro de
# um `if`, o `set -e` não vale.
up() {
  compose "$1" up -d --remove-orphans &&
    # O conteúdo do certificado não entra na comparação do compose.
    compose "$1" up -d --no-deps --force-recreate caddy
}

# Sem espaços, \r ou linhas em branco no fim: o backend compara byte a byte.
trim_end() {
  local value="$1"
  printf '%s' "${value%"${value##*[![:space:]]}"}"
}

ssm_value() {
  local value
  value="$(aws ssm get-parameter --name "$1" --with-decryption \
    --query Parameter.Value --output text)"
  value="$(trim_end "${value//$'\r'/}")"
  [ -n "$value" ] || die "parâmetro vazio: $1"
  printf '%s' "$value"
}

previous=""
if [ -e "$root/current" ]; then
  previous="$(readlink -f "$root/current")"
fi
backup=""
started=""
done_ok=""

restore() {
  local status=$?
  trap - EXIT
  set +e
  if [ -z "$done_ok" ] && [ -n "$backup" ]; then
    [ "$status" != 0 ] || status=1
    log "falhou; voltando para a release anterior" >&2
    local file copy
    for file in "${managed[@]}"; do
      copy="$backup/${file//\//_}"
      if [ -f "$copy" ]; then
        mv -f "$copy" "${FACILE_ETC:?}/${file:?}"
      else
        rm -f "${FACILE_ETC:?}/${file:?}"
      fi
    done
    if [ -z "$previous" ]; then
      log "não há release anterior" >&2
    elif [ -n "$started" ]; then
      if up "$previous" && wait_health; then
        log "release anterior no ar: $previous" >&2
      else
        log "ERRO: a release anterior não respondeu ao /health" >&2
      fi
    fi
  fi
  [ -z "$backup" ] || rm -rf "${backup:?}"
  exit "$status"
}
trap restore EXIT
trap 'exit 1' HUP INT TERM

[ -f "$release/compose.yml" ] || die "release não encontrada: $release"

log "lendo a configuração"
parameters="$(aws ssm get-parameters-by-path --path "$SSM_PREFIX" \
  --with-decryption --query 'Parameters[].[Name,Value]' --output text)"
db_secret="$(aws secretsmanager get-secret-value --secret-id "$DB_SECRET_ID" \
  --query SecretString --output text)"
# Quatro linhas: usuário e senha, crus e codificados para a URL.
mapfile -t db < <(printf '%s' "$db_secret" | python3 -I -c '
import json, sys, urllib.parse
secret = json.load(sys.stdin)
pair = [secret["username"], secret["password"]]
print("\n".join(pair + [urllib.parse.quote(v, safe="") for v in pair]))
')
[ "${#db[@]}" = 4 ] || die "segredo do banco sem usuário ou senha"
origin_secret="$(ssm_value "$ORIGIN_SECRET_PARAM")"
origin_cert="$(ssm_value /facilecommerce/edge/origin-cert)"
origin_key="$(ssm_value /facilecommerce/edge/origin-key)"

# Só printf, que é do próprio shell: nenhum valor vai para a linha de comando.
backend_env() {
  local line name
  grep -vE '^[[:space:]]*(#|$)' "$release/yespack.host.env"
  while IFS= read -r line; do
    line="$(trim_end "$line")"
    [ -n "$line" ] || continue
    name="${line%%$'\t'*}"
    name="${name#"$SSM_PREFIX"}"
    [[ "$line" == *$'\t'* && "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] ||
      die "parâmetro inesperado em $SSM_PREFIX (valor com várias linhas?)"
    printf '%s=%s\n' "$name" "${line#*$'\t'}"
  done <<< "$parameters"
  # O uselibpqcompat mantém o sentido do libpq para sslmode=require (cifra sem
  # conferir a CA do RDS); sem ele o driver do Node exige verify-full.
  printf 'DATABASE_URL=postgres://%s:%s@%s:5432/%s?sslmode=require&uselibpqcompat=true\n' \
    "${db[2]}" "${db[3]}" "$DB_HOST" "$database"
}
# Montado antes de gravar, para uma falha não deixar o arquivo pela metade.
backend_env_content="$(backend_env)"

# install_file <destino>: grava a entrada padrão com modo 600, de uma vez.
install_file() {
  cat > "$1.new"
  chmod 600 "$1.new"
  mv -f "$1.new" "$1"
}

log "gravando o ambiente"
mkdir -p "$FACILE_ETC/edge"
backup="$(mktemp -d "$FACILE_ETC/.backup.XXXXXX")"
for file in "${managed[@]}"; do
  if [ -f "$FACILE_ETC/$file" ]; then
    cp -p "$FACILE_ETC/$file" "$backup/${file//\//_}"
  fi
done
printf '%s\n' "$backend_env_content" | install_file "$FACILE_ETC/yespack.env"
printf 'ORIGIN_AUTH_SECRET=%s\n' "$origin_secret" |
  install_file "$FACILE_ETC/caddy.env"
printf '%s\n' "$origin_cert" | install_file "$FACILE_ETC/edge/origin.pem"
printf '%s\n' "$origin_key" | install_file "$FACILE_ETC/edge/origin-key.pem"
printf 'IMAGE=%s\n' "$image" > "$release/.env"

log "conferindo o Caddyfile e o certificado"
compose "$release" run --rm -T --no-deps caddy \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

pg() {
  PGHOST="$DB_HOST" PGUSER="${db[0]}" PGPASSWORD="${db[1]}" \
    PGDATABASE=postgres PGSSLMODE=require PGCONNECT_TIMEOUT=10 \
    docker run --rm -e PGHOST -e PGUSER -e PGPASSWORD -e PGDATABASE \
    -e PGSSLMODE -e PGCONNECT_TIMEOUT postgres:16-alpine \
    psql -v ON_ERROR_STOP=1 "$@"
}

exists="$(pg -tAc "SELECT 1 FROM pg_database WHERE datname = '$database'")"
if [ "$exists" != "1" ]; then
  log "criando o banco $database"
  pg -qc "CREATE DATABASE $database"
fi

log "migrando o banco"
# Sem terminal: aplica só os links seguros, sem perguntar pelos demais.
compose "$release" run --rm -T backend-yespack \
  npx medusa db:migrate --execute-safe-links
log "configurando a loja"
compose "$release" run --rm -T backend-yespack \
  npx medusa exec ./src/scripts/seed-store.js

log "subindo os containers"
started=1
up "$release"
log "esperando o /health"
wait_health || die "o /health não respondeu 200 em ${health_timeout}s"

ln -sfn "$release" "$root/current.new"
mv -Tf "$root/current.new" "$root/current"
done_ok=1
log "no ar"
