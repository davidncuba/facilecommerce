#!/usr/bin/env bash
# Roda o deploy.sh com docker, aws e curl falsos, que anotam as chamadas.
#   bash infra/host/test/deploy.test.sh
set -euo pipefail

host_dir="$(cd "$(dirname "$0")/.." && pwd)"
repo="$(cd "$host_dir/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

old_sha=1111111111111111111111111111111111111111
new_sha=2222222222222222222222222222222222222222
registry=registry.example/facilecommerce/backend

# Valores falsos, que não podem aparecer na saída nem nas chamadas (argumentos
# e entrada padrão do docker).
secrets=(
  fake-jwt-value fake-cookie-value fake-store-server-value fake-teste-jwt
  fake-origin-value fake-private-key-body fake-outra-key-body
  'fake#master?pass' 'fake%23master%3Fpass'
  'fake#yespack?pass' 'fake%23yespack%3Fpass'
  "fake'teste\\pass" 'fake%27teste%5Cpass'
  'fake outra&pass' 'fake%20outra%26pass'
)

fail() {
  echo "FALHOU: $*" >&2
  echo "--- saída do deploy" >&2
  cat "$work/out" >&2 || true
  echo "--- chamadas" >&2
  cat "$CALLS" >&2 || true
  exit 1
}

mkdir -p "$work/bin"
export CALLS="$work/calls" UPPED="$work/upped" STDIN_DIR="$work/stdin" \
  PSQL_ENV="$work/psql-env"

# store_json <slug> <porta> <zona> <features em JSON>: o deploy.json da yespack
# com outro nome, outra porta e outra zona.
store_json() {
  python3 -I -c '
import json, sys
slug, port, zone, features = sys.argv[2], int(sys.argv[3]), sys.argv[4], json.loads(sys.argv[5])
store = json.load(open(sys.argv[1]))
store.update(
    slug=slug, zone=zone, port=port, database="fc_" + slug,
    domains={"api": slug + "-api." + zone, "admin": slug + "-admin." + zone},
    storefront={"host": None, "origins": []},
    features=features, email=None,
)
json.dump(store, sys.stdout)
' "$repo/stores/yespack/deploy.json" "$@"
}

# Três lojas: a yespack; a teste na mesma zona e sem features (as colunas de
# features e da pasta da borda vazias no stores.tsv); a outra numa zona própria,
# com outro certificado.
mkdir -p "$work/stores/teste" "$work/stores/outra"
cp -R "$repo/stores/yespack" "$work/stores/"
no_features='{"payments": null, "shipping": null, "email": false, "files": "local"}'
store_json teste 9001 yespack.com.br "$no_features" > "$work/stores/teste/deploy.json"
store_json outra 9002 outra.example \
  '{"payments": null, "shipping": null, "email": false, "files": "s3"}' \
  > "$work/stores/outra/deploy.json"
for slug in teste outra; do
  echo '{}' > "$work/stores/$slug/profile.json"
  echo "# loja $slug" > "$work/stores/$slug/host.env"
done
(cd "$repo" && pnpm -s --filter @facilecommerce/infra-stores generate \
  --stores "$work/stores" --out "$work/gen") > /dev/null || fail "gerador"
grep -qP '^teste\t9001\tfc_teste\t/facilecommerce/teste/\tfacilecommerce/db/teste\t\t\t' \
  "$work/gen/stores.tsv" || fail "o stores.tsv não tem a loja teste com as colunas vazias"
# A release no ar hoje é de antes das várias lojas: só a yespack, sem stores.tsv.
(cd "$repo" && pnpm -s --filter @facilecommerce/infra-stores generate \
  --stores "$repo/stores" --out "$work/gen-old") > /dev/null || fail "gerador"
rm "$work/gen-old/stores.tsv"

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
echo "aws $*" >> "$CALLS"
case "$*" in
  *get-parameters-by-path*/facilecommerce/yespack/*)
    p=/facilecommerce/yespack
    printf '%s\t%s\n' "$p/JWT_SECRET" fake-jwt-value \
      "$p/COOKIE_SECRET" fake-cookie-value \
      "$p/S3_FILE_BUCKET" fake-bucket
    # Parâmetro colado com espaços e fim de linha do Windows.
    printf '%s\t%s  \r\n\n' "$p/STORE_SERVER_SECRET" fake-store-server-value
    ;;
  *get-parameters-by-path*/facilecommerce/teste/*)
    printf '%s\t%s\n' /facilecommerce/teste/JWT_SECRET fake-teste-jwt
    ;;
  *get-parameters-by-path*/facilecommerce/outra/*) ;;
  *get-secret-value*)
    args="$*"
    id="${args#*--secret-id }"
    id="${id%% *}"
    if [ "$id" = "${MISSING_SECRET:-}" ]; then
      echo "An error occurred (ResourceNotFoundException)" >&2
      exit 254
    fi
    case "$id" in
      facilecommerce/rds-master)
        echo '{"username":"facile_admin","password":"fake#master?pass"}' ;;
      facilecommerce/db/yespack)
        echo '{"username":"fc_yespack_app","password":"fake#yespack?pass"}' ;;
      facilecommerce/db/teste)
        echo '{"username":"fc_teste_app","password":"fake'"'"'teste\\pass"}' ;;
      facilecommerce/db/outra)
        echo '{"username":"fc_outra_app","password":"fake outra&pass"}' ;;
      *) exit 1 ;;
    esac
    ;;
  *origin-auth-secret*) printf 'fake-origin-value \r\n' ;;
  */edge/outra.example/origin-cert*)
    printf -- '-----BEGIN CERTIFICATE-----\noutra\n-----END CERTIFICATE-----\n' ;;
  */edge/outra.example/origin-key*)
    printf -- '-----BEGIN PRIVATE KEY-----\nfake-outra-key-body\n-----END PRIVATE KEY-----\n' ;;
  */edge/origin-cert*) printf -- '-----BEGIN CERTIFICATE-----\r\nabc\r\n-----END CERTIFICATE-----\n' ;;
  */edge/origin-key*) printf -- '-----BEGIN PRIVATE KEY-----\nfake-private-key-body\n-----END PRIVATE KEY-----\n' ;;
  *) exit 1 ;;
esac
FAKE

cat > "$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
if [ "$1" = compose ]; then
  dir="$3"
  image="$(sed -n 's/^IMAGE=//p' "$dir/.env")"
  shift 3
  while [ "$1" = -f ]; do shift 2; done
  echo "compose image=$image $*" >> "$CALLS"
  case "$*" in
    *db:migrate*) [ "$image" != "${FAIL_MIGRATE_IMAGE:-}" ] || exit 1 ;;
    "up "*) echo "$image" > "$UPPED" ;;
  esac
else
  echo "docker $*" >> "$CALLS"
  case " $* " in
    *" psql "*)
      # A entrada e o ambiente ficam fora de CALLS: o teste confere à parte.
      n="$(find "$STDIN_DIR" -type f | wc -l)"
      cat > "$STDIN_DIR/$((n + 1))"
      printf '%s|%s|%s|%s\n' "$PGUSER" "$PGPASSWORD" "${APP_DB_PASSWORD:-}" \
        "$PGHOST" >> "$PSQL_ENV"
      ;;
  esac
fi
FAKE

cat > "$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
echo "curl $*" >> "$CALLS"
if [ "$(cat "$UPPED")" = "${FAIL_HEALTH_IMAGE:-}" ] &&
  [[ "$*" == *":${FAIL_HEALTH_PORT:-}/health"* ]]; then
  printf 503
else
  printf 200
fi
FAKE
chmod +x "$work/bin/"*

# Um servidor com a release antiga no ar e a nova já copiada.
setup() {
  root="$work/$1/opt"
  etc="$work/$1/etc"
  : > "$CALLS"
  : > "$UPPED"
  : > "$PSQL_ENV"
  rm -rf "$STDIN_DIR"
  mkdir -p "$STDIN_DIR" "$root/releases/$old_sha" "$root/releases/$new_sha"
  cp "$work/gen-old/"* "$host_dir/"*.sh "$host_dir/db-user.sql" "$root/releases/$old_sha/"
  cp "$work/gen/"* "$host_dir/"*.sh "$host_dir/db-user.sql" "$root/releases/$new_sha/"
  echo "IMAGE=$registry:$old_sha" > "$root/releases/$old_sha/.env"
  ln -s "$root/releases/$old_sha" "$root/current"
  mkdir -p "$etc/edge"
  echo "ANTIGO=1" > "$etc/yespack.env"
  echo "CERTIFICADO ANTIGO" > "$etc/edge/origin.pem"
}

# As variáveis de hoje; o facile-deploy também exporta SSM_PREFIX, que o
# deploy.sh ignora. Um caso roda sem ela.
deploy() {
  status=0
  env PATH="$work/bin:$PATH" \
    FACILE_ROOT="$root" FACILE_ETC="$etc" HEALTH_TIMEOUT=2 \
    AWS_REGION=us-east-1 \
    DB_SECRET_ID=facilecommerce/rds-master DB_HOST=db.example \
    ORIGIN_SECRET_PARAM=/facilecommerce/edge/origin-auth-secret \
    FAIL_MIGRATE_IMAGE="${FAIL_MIGRATE_IMAGE:-}" \
    FAIL_HEALTH_IMAGE="${FAIL_HEALTH_IMAGE:-}" \
    FAIL_HEALTH_PORT="${FAIL_HEALTH_PORT:-}" \
    MISSING_SECRET="${MISSING_SECRET:-}" \
    "$@" \
    bash "$root/releases/$new_sha/deploy.sh" "$new_sha" "$registry:$new_sha" \
    > "$work/out" 2>&1 || status=$?
}

# Número da primeira chamada que casa com o padrão.
line_of() {
  grep -nE -- "$1" "$CALLS" | head -n 1 | cut -d: -f1
}

no_leak() {
  local secret
  for secret in "${secrets[@]}"; do
    if grep -rqF -- "$secret" "$work/out" "$CALLS" "$STDIN_DIR"; then
      fail "segredo na saída, na linha de comando ou na entrada do psql: $secret"
    fi
  done
}

# O ambiente anterior voltou: o que existia igual, o que não existia apagado.
restored() {
  [ "$(cat "$etc/yespack.env")" = "ANTIGO=1" ] ||
    fail "$1: o yespack.env anterior não foi restaurado"
  [ "$(cat "$etc/edge/origin.pem")" = "CERTIFICADO ANTIGO" ] ||
    fail "$1: o certificado anterior não foi restaurado"
  local file
  for file in teste.env outra.env caddy.env edge/origin-key.pem \
    edge/outra.example/origin.pem edge/outra.example/origin-key.pem; do
    [ ! -e "$etc/$file" ] || fail "$1: sobrou $file, que não existia"
  done
  [ "$(readlink "$root/current")" = "$root/releases/$old_sha" ] ||
    fail "$1: current mudou"
}

# As lojas vão na ordem do stores.tsv (alfabética).
# Caso feliz, com o SSM_PREFIX que o facile-deploy exporta.
setup ok
deploy SSM_PREFIX=/facilecommerce/yespack/
[ "$status" = 0 ] || fail "o deploy saiu $status"
previous=0
for step in \
  "image=$registry:$new_sha run .*caddy validate" \
  '^docker run .* psql .*-v db=fc_outra -v app_user=fc_outra_app' \
  "image=$registry:$new_sha run .*backend-outra npx medusa db:migrate" \
  "image=$registry:$new_sha run .*backend-outra .*seed-store\.js" \
  '^docker run .* psql .*-v db=fc_teste -v app_user=fc_teste_app' \
  "image=$registry:$new_sha run .*backend-teste npx medusa db:migrate" \
  "image=$registry:$new_sha run .*backend-teste .*seed-store\.js" \
  '^docker run .* psql .*-v db=fc_yespack -v app_user=fc_yespack_app' \
  "image=$registry:$new_sha run .*backend-yespack npx medusa db:migrate" \
  "image=$registry:$new_sha run .*backend-yespack .*seed-store\.js" \
  "image=$registry:$new_sha up -d" \
  '^curl .*127\.0\.0\.1:9002/health' \
  '^curl .*127\.0\.0\.1:9001/health' \
  '^curl .*127\.0\.0\.1:9000/health'; do
  line="$(line_of "$step")"
  [ -n "$line" ] || fail "faltou a chamada: $step"
  [ "$line" -gt "$previous" ] || fail "fora de ordem: $step"
  previous="$line"
done
[ "$(readlink "$root/current")" = "$root/releases/$new_sha" ] ||
  fail "current não aponta para a release nova"

# O psql roda três vezes, uma por loja, com o db-user.sql na entrada; a senha
# do mestre e a da loja vão pelo ambiente do container.
[ "$(grep -c ' psql ' "$CALLS")" = 3 ] || fail "esperava três chamadas do psql"
for file in "$STDIN_DIR"/*; do
  cmp -s "$file" "$host_dir/db-user.sql" || fail "o psql não recebeu o db-user.sql"
done
if grep -E '^docker run ' "$CALLS" | grep -v -- '-e APP_DB_PASSWORD' > /dev/null; then
  fail "a senha da loja não vai pelo ambiente (-e APP_DB_PASSWORD)"
fi
for line in \
  'facile_admin|fake#master?pass|fake#yespack?pass|db.example' \
  "facile_admin|fake#master?pass|fake'teste\\pass|db.example" \
  'facile_admin|fake#master?pass|fake outra&pass|db.example'; do
  grep -qxF -- "$line" "$PSQL_ENV" || fail "o psql não recebeu as senhas certas: ${line%%|*}"
done
[ "$(wc -l < "$PSQL_ENV")" = 3 ] || fail "o psql rodou mais vezes do que o esperado"

for file in yespack.env teste.env outra.env caddy.env edge/origin.pem \
  edge/origin-key.pem edge/outra.example/origin.pem edge/outra.example/origin-key.pem; do
  [ "$(stat -c %a "$etc/$file")" = 600 ] || fail "$file sem modo 600"
done
for line in \
  STORE_SLUG=yespack \
  STORE_PROFILE_PATH=/app/stores/yespack/profile.json \
  STORE_FEATURES=payments,shipping,email,files \
  JWT_SECRET=fake-jwt-value \
  STORE_SERVER_SECRET=fake-store-server-value \
  S3_FILE_BUCKET=fake-bucket \
  'DATABASE_URL=postgres://fc_yespack_app:fake%23yespack%3Fpass@db.example:5432/fc_yespack?sslmode=require&uselibpqcompat=true'; do
  grep -qxF -- "$line" "$etc/yespack.env" ||
    fail "yespack.env sem a linha exata de ${line%%=*}"
done
# Vazia quer dizer "nenhuma feature": a linha não pode sumir.
for line in \
  STORE_SLUG=teste \
  STORE_FEATURES= \
  JWT_SECRET=fake-teste-jwt \
  'DATABASE_URL=postgres://fc_teste_app:fake%27teste%5Cpass@db.example:5432/fc_teste?sslmode=require&uselibpqcompat=true'; do
  grep -qxF -- "$line" "$etc/teste.env" ||
    fail "teste.env sem a linha exata de ${line%%=*}"
done
for line in \
  STORE_SLUG=outra \
  STORE_FEATURES=files \
  'DATABASE_URL=postgres://fc_outra_app:fake%20outra%26pass@db.example:5432/fc_outra?sslmode=require&uselibpqcompat=true'; do
  grep -qxF -- "$line" "$etc/outra.env" ||
    fail "outra.env sem a linha exata de ${line%%=*}"
done
if grep -q 'JWT_SECRET=fake-jwt-value' "$etc/teste.env" "$etc/outra.env"; then
  fail "parâmetro da yespack no ambiente de outra loja"
fi
grep -qxF "ORIGIN_AUTH_SECRET=fake-origin-value" "$etc/caddy.env" ||
  fail "caddy.env sem o segredo exato"
if grep -q ORIGIN_AUTH "$etc/yespack.env" "$etc/teste.env" "$etc/outra.env"; then
  fail "o segredo de origem foi para o ambiente do backend"
fi
grep -qx abc "$etc/edge/origin.pem" || fail "edge/origin.pem não é o certificado da zona antiga"
grep -qx outra "$etc/edge/outra.example/origin.pem" ||
  fail "edge/outra.example/origin.pem não é o certificado da zona outra.example"
grep -qx fake-outra-key-body "$etc/edge/outra.example/origin-key.pem" ||
  fail "edge/outra.example/origin-key.pem não é a chave da zona outra.example"
[ "$(grep -c 'edge/origin-cert' "$CALLS")" = 1 ] ||
  fail "o certificado da zona antiga foi lido mais de uma vez"
if grep -rqE $'\r|[[:space:]]$' "$etc/"*.env "$etc/edge/"; then
  fail "espaço no fim de linha ou \\r nos arquivos gravados"
fi
no_leak

# /health da loja teste falhando: todas voltam para a anterior.
setup health
FAIL_HEALTH_IMAGE="$registry:$new_sha" FAIL_HEALTH_PORT=9001 deploy
[ "$status" != 0 ] || fail "o deploy com /health falhando saiu 0"
grep -q 'loja teste: o /health não respondeu 200 em 2s' "$work/out" ||
  fail "a mensagem não diz qual loja falhou"
[ "$(cat "$UPPED")" = "$registry:$old_sha" ] ||
  fail "a release anterior não foi religada"
# A release anterior não tem stores.tsv: só a yespack, na 9000.
last_curl="$(grep '^curl ' "$CALLS" | tail -n 1)"
[[ "$last_curl" == *"127.0.0.1:9000/health"* ]] ||
  fail "a volta não esperou o /health da release anterior"
grep -q 'release anterior no ar' "$work/out" || fail "a volta não confirmou a release anterior"
restored "/health falhando"
no_leak

# Migração falhando: a imagem nova nunca sobe.
setup migrate
FAIL_MIGRATE_IMAGE="$registry:$new_sha" deploy
[ "$status" != 0 ] || fail "o deploy com migração falhando saiu 0"
grep -q 'loja outra: ' "$work/out" || fail "a mensagem não diz qual loja falhou na migração"
if grep -q "image=$registry:$new_sha up" "$CALLS"; then
  fail "up com a imagem nova apesar da migração falhar"
fi
restored "migração falhando"
no_leak

# Sem o segredo do banco de uma loja: nada muda e a mensagem diz qual.
setup secret
MISSING_SECRET=facilecommerce/db/teste deploy
[ "$status" != 0 ] || fail "o deploy sem o segredo da loja saiu 0"
grep -q 'loja teste: .*facilecommerce/db/teste' "$work/out" ||
  fail "a mensagem não diz qual loja está sem segredo"
if grep -qE ' psql |compose .* (run|up) ' "$CALLS"; then
  fail "o deploy seguiu sem o segredo de uma loja"
fi
restored "segredo ausente"
no_leak

# Boot frio do Medusa numa t4g.small: a espera padrão é de 300 s, por loja.
# As aspas simples são de propósito: procura o texto, sem expandir.
# shellcheck disable=SC2016
grep -qF 'health_timeout="${HEALTH_TIMEOUT:-300}"' "$host_dir/deploy.sh" ||
  fail "a espera padrão do /health não é de 300 s"

echo "OK: deploy.sh"
