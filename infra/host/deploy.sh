#!/usr/bin/env bash
# Publica a release copiada em /opt/facilecommerce/releases/<sha>/, com todas
# as lojas do stores.tsv dela. Roda como root na EC2, chamado pelo facile-deploy.
#   deploy.sh <sha> <image-uri>
# Sai 0 só com o /health 200 de todas as lojas. Se uma falhar, volta o ambiente
# e os containers de todas para a release apontada por current. As migrações e
# os usuários de banco não são desfeitos.
set -euo pipefail
umask 077

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
. "$here/db-lib.sh"

sha="${1:?uso: deploy.sh <sha> <image-uri>}"
image="${2:?uso: deploy.sh <sha> <image-uri>}"
# DB_SECRET_ID é o segredo do mestre do RDS. O SSM_PREFIX que o facile-deploy
# da instância ainda exporta é ignorado: cada loja tem o seu no stores.tsv.
: "${AWS_REGION:?}" "${DB_SECRET_ID:?}" "${DB_HOST:?}" "${ORIGIN_SECRET_PARAM:?}"
export AWS_REGION DB_HOST

# FACILE_ROOT, FACILE_ETC e HEALTH_TIMEOUT só mudam nos testes.
root="${FACILE_ROOT:-/opt/facilecommerce}"
export FACILE_ETC="${FACILE_ETC:-/etc/facilecommerce}"
health_timeout="${HEALTH_TIMEOUT:-300}"
release="$root/releases/$sha"

# O IMAGE de cada release vem do .env dela; o do shell teria precedência.
unset IMAGE APP_DB_PASSWORD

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

# wait_health <porta>: espera até HEALTH_TIMEOUT segundos por esta loja.
wait_health() {
  local deadline=$((SECONDS + health_timeout)) code
  while true; do
    code="$(curl -s -o /dev/null --max-time 5 -w '%{http_code}' \
      "http://127.0.0.1:$1/health" || true)"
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
    --query Parameter.Value --output text)" || die "não consegui ler $1"
  value="$(trim_end "${value//$'\r'/}")"
  [ -n "$value" ] || die "parâmetro vazio: $1"
  printf '%s' "$value"
}

# Pasta do certificado de uma zona em $FACILE_ETC; a zona antiga fica na raiz.
edge_path() {
  if [ -n "$1" ]; then printf 'edge/%s' "$1"; else printf 'edge'; fi
}

[ -f "$release/compose.yml" ] || die "release não encontrada: $release"
[ -f "$release/stores.tsv" ] || die "release sem stores.tsv: $release"

# O stores.tsv vem do gerador (infra/stores), uma loja por linha, nove colunas
# separadas por tab: slug, porta, banco, prefixo do SSM, segredo do banco,
# features, pasta da borda e os parâmetros do certificado. Features e pasta da
# borda podem vir vazias; o `read` com IFS=$'\t' juntaria os tabs seguidos e
# deslocaria as colunas, então a linha é dividida à mão.
slugs=()
edge_dirs=()
declare -A port database ssm_prefix db_secret edge_cert_param edge_key_param
while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  fields=()
  rest="$line"
  while [[ "$rest" == *$'\t'* ]]; do
    fields+=("${rest%%$'\t'*}")
    rest="${rest#*$'\t'}"
  done
  fields+=("$rest")
  slug="${fields[0]}"
  [ "${#fields[@]}" = 9 ] ||
    die "stores.tsv: esperava 9 colunas na loja $slug, vieram ${#fields[@]}"
  [[ "$slug" =~ ^[a-z][a-z0-9]{1,19}$ ]] || die "stores.tsv: slug inválido: $slug"
  [ -z "${port[$slug]:-}" ] || die "stores.tsv: loja $slug repetida"
  [[ "${fields[1]}" =~ ^[1-9][0-9]{3,4}$ ]] || die "loja $slug: porta inválida"
  [ "${fields[2]}" = "fc_$slug" ] || die "loja $slug: o banco precisa ser fc_$slug"
  [[ "${fields[3]}" =~ ^/[A-Za-z0-9_./-]+/$ ]] || die "loja $slug: prefixo do SSM inválido"
  [ -n "${fields[4]}" ] || die "loja $slug: sem o segredo do banco"
  dir="${fields[6]}"
  [[ -z "$dir" || "$dir" =~ ^([a-z0-9-]+\.)+[a-z]{2,}$ ]] ||
    die "loja $slug: pasta da borda inválida: $dir"
  [[ "${fields[7]}" == /* && "${fields[8]}" == /* ]] ||
    die "loja $slug: parâmetros do certificado inválidos"
  [ -f "$release/$slug.host.env" ] || die "loja $slug: falta $slug.host.env na release"
  for other in "${slugs[@]}"; do
    [ "${port[$other]}" != "${fields[1]}" ] ||
      die "loja $slug: porta ${fields[1]} repetida com a loja $other"
  done
  slugs+=("$slug")
  port[$slug]="${fields[1]}"
  database[$slug]="${fields[2]}"
  ssm_prefix[$slug]="${fields[3]}"
  db_secret[$slug]="${fields[4]}"
  # Cada zona tem um certificado só; a chave do mapa não pode ser vazia.
  if [ -z "${edge_cert_param["d:$dir"]:-}" ]; then
    edge_dirs+=("$dir")
    edge_cert_param["d:$dir"]="${fields[7]}"
    edge_key_param["d:$dir"]="${fields[8]}"
  elif [ "${edge_cert_param["d:$dir"]}" != "${fields[7]}" ] ||
    [ "${edge_key_param["d:$dir"]}" != "${fields[8]}" ]; then
    die "loja $slug: certificado diferente do das outras lojas da pasta '$dir'"
  fi
done < "$release/stores.tsv"
[ "${#slugs[@]}" -gt 0 ] || die "stores.tsv sem lojas"

# Tudo o que o deploy grava em $FACILE_ETC, para a volta em falha restaurar.
managed=(caddy.env)
for slug in "${slugs[@]}"; do
  managed+=("$slug.env")
done
for dir in "${edge_dirs[@]}"; do
  managed+=("$(edge_path "$dir")/origin.pem" "$(edge_path "$dir")/origin-key.pem")
done

previous=""
if [ -e "$root/current" ]; then
  previous="$(readlink -f "$root/current")"
fi
backup=""
started=""
done_ok=""

# As lojas da release anterior, "slug porta" por linha. A de antes das várias
# lojas não tem stores.tsv: só a Yespack, na 9000.
previous_stores() {
  if [ -f "$previous/stores.tsv" ]; then
    awk -F'\t' 'NF >= 2 { print $1, $2 }' "$previous/stores.tsv"
  else
    echo "yespack 9000"
  fi
}

previous_healthy() {
  local entries entry
  mapfile -t entries < <(previous_stores)
  for entry in "${entries[@]}"; do
    if ! wait_health "${entry#* }"; then
      log "ERRO: loja ${entry%% *}: a release anterior não respondeu ao /health" >&2
      return 1
    fi
  done
}

restore() {
  local status=$?
  trap - EXIT
  set +e
  if [ -z "$done_ok" ] && [ -n "$backup" ]; then
    [ "$status" != 0 ] || status=1
    log "falhou; voltando todas as lojas para a release anterior" >&2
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
      if up "$previous" && previous_healthy; then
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

# Só printf, que é do próprio shell: nenhum valor vai para a linha de comando.
#   backend_env <slug> <parâmetros do SSM> <usuário e senha codificados>
backend_env() {
  local slug="$1" parameters="$2" user="$3" password="$4"
  local prefix="${ssm_prefix[$1]}" line name
  grep -vE '^[[:space:]]*(#|$)' "$release/$slug.host.env"
  while IFS= read -r line; do
    line="$(trim_end "$line")"
    [ -n "$line" ] || continue
    name="${line%%$'\t'*}"
    name="${name#"$prefix"}"
    [[ "$line" == *$'\t'* && "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] ||
      die "loja $slug: parâmetro inesperado em $prefix (valor com várias linhas?)"
    printf '%s=%s\n' "$name" "${line#*$'\t'}"
  done <<< "$parameters"
  # O uselibpqcompat mantém o sentido do libpq para sslmode=require (cifra sem
  # conferir a CA do RDS); sem ele o driver do Node exige verify-full.
  printf 'DATABASE_URL=postgres://%s:%s@%s:5432/%s?sslmode=require&uselibpqcompat=true\n' \
    "$user" "$password" "$DB_HOST" "${database[$slug]}"
}

# Tudo é lido antes de gravar: um segredo faltando não deixa nada pela metade.
log "lendo a configuração"
mapfile -t master < <(db_credentials "$DB_SECRET_ID")
[ "${#master[@]}" = 4 ] ||
  die "não consegui ler o segredo do mestre $DB_SECRET_ID (username e password)"
origin_secret="$(ssm_value "$ORIGIN_SECRET_PARAM")"

declare -A env_content app_user app_password
for slug in "${slugs[@]}"; do
  secret_id="${db_secret[$slug]}"
  mapfile -t creds < <(db_credentials "$secret_id")
  [ "${#creds[@]}" = 4 ] ||
    die "loja $slug: não consegui ler o segredo do banco $secret_id (username e password)"
  [ "${creds[0]}" = "fc_${slug}_app" ] ||
    die "loja $slug: o usuário em $secret_id precisa ser fc_${slug}_app"
  app_user[$slug]="${creds[0]}"
  app_password[$slug]="${creds[1]}"
  parameters="$(aws ssm get-parameters-by-path --path "${ssm_prefix[$slug]}" \
    --with-decryption --query 'Parameters[].[Name,Value]' --output text)" ||
    die "loja $slug: não consegui ler os parâmetros em ${ssm_prefix[$slug]}"
  env_content[$slug]="$(backend_env "$slug" "$parameters" "${creds[2]}" "${creds[3]}")"
done
unset creds parameters

declare -A edge_cert edge_key
for dir in "${edge_dirs[@]}"; do
  edge_cert["d:$dir"]="$(ssm_value "${edge_cert_param["d:$dir"]}")"
  edge_key["d:$dir"]="$(ssm_value "${edge_key_param["d:$dir"]}")"
done

# install_file <destino>: grava a entrada padrão com modo 600, de uma vez.
install_file() {
  cat > "$1.new"
  chmod 600 "$1.new"
  mv -f "$1.new" "$1"
}

log "gravando o ambiente"
for dir in "${edge_dirs[@]}"; do
  mkdir -p "$FACILE_ETC/$(edge_path "$dir")"
done
backup="$(mktemp -d "$FACILE_ETC/.backup.XXXXXX")"
for file in "${managed[@]}"; do
  if [ -f "$FACILE_ETC/$file" ]; then
    cp -p "$FACILE_ETC/$file" "$backup/${file//\//_}"
  fi
done
for slug in "${slugs[@]}"; do
  printf '%s\n' "${env_content[$slug]}" | install_file "$FACILE_ETC/$slug.env"
done
printf 'ORIGIN_AUTH_SECRET=%s\n' "$origin_secret" |
  install_file "$FACILE_ETC/caddy.env"
for dir in "${edge_dirs[@]}"; do
  printf '%s\n' "${edge_cert["d:$dir"]}" |
    install_file "$FACILE_ETC/$(edge_path "$dir")/origin.pem"
  printf '%s\n' "${edge_key["d:$dir"]}" |
    install_file "$FACILE_ETC/$(edge_path "$dir")/origin-key.pem"
done
printf 'IMAGE=%s\n' "$image" > "$release/.env"

log "conferindo o Caddyfile e os certificados"
compose "$release" run --rm -T --no-deps caddy \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

for slug in "${slugs[@]}"; do
  log "loja $slug: usuário e banco ${database[$slug]}"
  # A senha da loja vai pelo ambiente; o db-user.sql lê com \getenv.
  APP_DB_PASSWORD="${app_password[$slug]}" \
    psql_as "${master[0]}" "${master[1]}" \
    -v db="${database[$slug]}" -v app_user="${app_user[$slug]}" \
    < "$release/db-user.sql" ||
    die "loja $slug: não consegui preparar o banco ${database[$slug]}"
  log "loja $slug: migrando o banco"
  # Sem terminal: aplica só os links seguros, sem perguntar pelos demais.
  compose "$release" run --rm -T "backend-$slug" \
    npx medusa db:migrate --execute-safe-links ||
    die "loja $slug: a migração falhou"
  log "loja $slug: configurando a loja"
  compose "$release" run --rm -T "backend-$slug" \
    npx medusa exec ./src/scripts/seed-store.js ||
    die "loja $slug: a configuração da loja (seed-store) falhou"
done

log "subindo os containers"
started=1
up "$release" || die "o docker compose up falhou"
for slug in "${slugs[@]}"; do
  log "loja $slug: esperando o /health na porta ${port[$slug]}"
  wait_health "${port[$slug]}" ||
    die "loja $slug: o /health não respondeu 200 em ${health_timeout}s"
done

ln -sfn "$release" "$root/current.new"
mv -Tf "$root/current.new" "$root/current"
done_ok=1
log "no ar: ${slugs[*]}"
