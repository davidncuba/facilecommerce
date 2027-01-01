#!/usr/bin/env bash
# Roda o deploy.sh com docker, aws e curl falsos, que anotam as chamadas.
#   bash infra/host/test/deploy.test.sh
set -euo pipefail

host_dir="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

old_sha=1111111111111111111111111111111111111111
new_sha=2222222222222222222222222222222222222222
registry=registry.example/facilecommerce/backend

# Valores falsos, que não podem aparecer na saída nem na linha de comando.
secrets=(
  fake-jwt-value fake-cookie-value fake-store-server-value
  fake-origin-value 'fake%23db%3Fpass' 'fake#db?pass' fake-private-key-body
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
export CALLS="$work/calls" UPPED="$work/upped"

# A release tem os arquivos que o gerador grava na imagem.
(cd "$host_dir/../.." && pnpm -s --filter @facilecommerce/infra-stores generate \
  --stores "$PWD/stores" --out "$work/gen") > /dev/null || fail "gerador"

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
echo "aws $*" >> "$CALLS"
case "$*" in
  *get-parameters-by-path*)
    p=/facilecommerce/yespack
    printf '%s\t%s\n' "$p/JWT_SECRET" fake-jwt-value \
      "$p/COOKIE_SECRET" fake-cookie-value \
      "$p/S3_FILE_BUCKET" fake-bucket
    # Parâmetro colado com espaços e fim de linha do Windows.
    printf '%s\t%s  \r\n\n' "$p/STORE_SERVER_SECRET" fake-store-server-value
    ;;
  *get-secret-value*)
    echo '{"username":"fc_admin","password":"fake#db?pass"}'
    ;;
  *origin-auth-secret*) printf 'fake-origin-value \r\n' ;;
  *origin-cert*) printf -- '-----BEGIN CERTIFICATE-----\r\nabc\r\n-----END CERTIFICATE-----\n' ;;
  *origin-key*) printf -- '-----BEGIN PRIVATE KEY-----\nfake-private-key-body\n-----END PRIVATE KEY-----\n' ;;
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
  # O banco ainda não existe: o SELECT não devolve nada.
fi
FAKE

cat > "$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
echo "curl $*" >> "$CALLS"
if [ "$(cat "$UPPED")" = "${FAIL_HEALTH_IMAGE:-}" ]; then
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
  for sha in "$old_sha" "$new_sha"; do
    mkdir -p "$root/releases/$sha"
    cp "$work/gen/"* "$host_dir/deploy.sh" "$root/releases/$sha/"
  done
  echo "IMAGE=$registry:$old_sha" > "$root/releases/$old_sha/.env"
  ln -s "$root/releases/$old_sha" "$root/current"
  mkdir -p "$etc/edge"
  echo "ANTIGO=1" > "$etc/yespack.env"
}

deploy() {
  status=0
  env PATH="$work/bin:$PATH" \
    FACILE_ROOT="$root" FACILE_ETC="$etc" HEALTH_TIMEOUT=2 \
    AWS_REGION=us-east-1 SSM_PREFIX=/facilecommerce/yespack/ \
    DB_SECRET_ID=facilecommerce/rds-master DB_HOST=db.example \
    ORIGIN_SECRET_PARAM=/facilecommerce/edge/origin-auth-secret \
    FAIL_MIGRATE_IMAGE="${FAIL_MIGRATE_IMAGE:-}" \
    FAIL_HEALTH_IMAGE="${FAIL_HEALTH_IMAGE:-}" \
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
    if grep -qF -- "$secret" "$work/out" "$CALLS"; then
      fail "segredo na saída ou na linha de comando: $secret"
    fi
  done
}

# Caso feliz.
setup ok
deploy
[ "$status" = 0 ] || fail "o deploy saiu $status"
previous=0
for step in \
  'CREATE DATABASE fc_yespack' \
  "image=$registry:$new_sha run .*medusa db:migrate" \
  "image=$registry:$new_sha run .*seed-store\.js" \
  "image=$registry:$new_sha up -d" \
  '^curl .*127\.0\.0\.1:9000/health'; do
  line="$(line_of "$step")"
  [ -n "$line" ] || fail "faltou a chamada: $step"
  [ "$line" -gt "$previous" ] || fail "fora de ordem: $step"
  previous="$line"
done
[ "$(readlink "$root/current")" = "$root/releases/$new_sha" ] ||
  fail "current não aponta para a release nova"
for file in yespack.env caddy.env edge/origin.pem edge/origin-key.pem; do
  [ "$(stat -c %a "$etc/$file")" = 600 ] || fail "$file sem modo 600"
done
for line in \
  STORE_SLUG=yespack \
  STORE_PROFILE_PATH=/app/stores/yespack/profile.json \
  STORE_FEATURES=payments,shipping,email,files \
  JWT_SECRET=fake-jwt-value \
  STORE_SERVER_SECRET=fake-store-server-value \
  S3_FILE_BUCKET=fake-bucket \
  'DATABASE_URL=postgres://fc_admin:fake%23db%3Fpass@db.example:5432/fc_yespack?sslmode=require&uselibpqcompat=true'; do
  grep -qxF -- "$line" "$etc/yespack.env" ||
    fail "yespack.env sem a linha exata de ${line%%=*}"
done
grep -qxF "ORIGIN_AUTH_SECRET=fake-origin-value" "$etc/caddy.env" ||
  fail "caddy.env sem o segredo exato"
if grep -q ORIGIN_AUTH "$etc/yespack.env"; then
  fail "o segredo de origem foi para o ambiente do backend"
fi
if grep -qE $'\r|[[:space:]]$' "$etc/yespack.env" "$etc/caddy.env" "$etc/edge/"*; then
  fail "espaço no fim de linha ou \\r nos arquivos gravados"
fi
no_leak

# /health falhando: volta para a anterior.
setup health
FAIL_HEALTH_IMAGE="$registry:$new_sha" deploy
[ "$status" != 0 ] || fail "o deploy com /health falhando saiu 0"
[ "$(cat "$UPPED")" = "$registry:$old_sha" ] ||
  fail "a release anterior não foi religada"
[ "$(readlink "$root/current")" = "$root/releases/$old_sha" ] ||
  fail "current mudou com /health falhando"
[ "$(cat "$etc/yespack.env")" = "ANTIGO=1" ] ||
  fail "o ambiente anterior não foi restaurado"
[ ! -e "$etc/caddy.env" ] || fail "sobrou um arquivo que não existia"
no_leak

# Migração falhando: a imagem nova nunca sobe.
setup migrate
FAIL_MIGRATE_IMAGE="$registry:$new_sha" deploy
[ "$status" != 0 ] || fail "o deploy com migração falhando saiu 0"
if grep -q "image=$registry:$new_sha up" "$CALLS"; then
  fail "up com a imagem nova apesar da migração falhar"
fi
[ "$(readlink "$root/current")" = "$root/releases/$old_sha" ] ||
  fail "current mudou com a migração falhando"
[ "$(cat "$etc/yespack.env")" = "ANTIGO=1" ] ||
  fail "o ambiente anterior não foi restaurado"
no_leak

# Boot frio do Medusa numa t4g.small: a espera padrão é de 300 s.
# As aspas simples são de propósito: procura o texto, sem expandir.
# shellcheck disable=SC2016
grep -qF 'health_timeout="${HEALTH_TIMEOUT:-300}"' "$host_dir/deploy.sh" ||
  fail "a espera padrão do /health não é de 300 s"

echo "OK: deploy.sh"
