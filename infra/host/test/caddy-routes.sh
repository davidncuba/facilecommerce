#!/usr/bin/env bash
# Ensaia as rotas do Caddyfile com o Caddy real e um backend falso.
#   bash infra/host/test/caddy-routes.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
project="fc-caddy-test-$$"
export CERT_DIR="$work"

compose() {
  docker compose -p "$project" -f "$here/caddy-compose.test.yml" "$@"
}

cleanup() {
  compose down -v --timeout 2 > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FALHOU: $*" >&2
  compose logs --no-color caddy >&2 || true
  exit 1
}

openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -days 1 -subj /CN=api.yespack.com.br \
  -addext "subjectAltName=DNS:api.yespack.com.br,DNS:admin.yespack.com.br" \
  -keyout "$work/origin-key.pem" -out "$work/origin.pem" 2> /dev/null

start() {
  compose up -d --quiet-pull --force-recreate > /dev/null 2>&1 || fail "compose up"
  https_port="$(compose port caddy 443 | sed 's/.*://')"
  http_port="$(compose port caddy 80 | sed 's/.*://')"
  for _ in $(seq 1 50); do
    [ "$(status api /health -H "$auth")" = "200" ] && return 0
    [ "${1:-}" = "fechado" ] && [ "$(status api /health)" = "403" ] && return 0
    sleep 0.2
  done
  fail "o Caddy não respondeu"
}

# request <host> <caminho> [opções do curl]
request() {
  local host="$1.yespack.com.br" path="$2"
  shift 2
  curl -sk --max-time 10 --path-as-is \
    --resolve "$host:$https_port:127.0.0.1" "$@" "https://$host:$https_port$path"
}

status() {
  request "$@" -o /dev/null -w '%{http_code}' || true
}

expect() {
  local want="$1" got
  shift
  got="$(status "$@")"
  [ "$got" = "$want" ] || fail "$* -> $got (esperado $want)"
}

auth="x-facile-origin-auth: test-origin"
start

# Sem o cabeçalho de origem, ou com o valor errado.
for host in api admin; do
  for path in /health /app /admin/orders /store/products /hooks/x; do
    expect 403 "$host" "$path"
    expect 403 "$host" "$path" -H "x-facile-origin-auth: errado"
    expect 403 "$host" "$path" -H "x-facile-origin-auth;"
  done
done

for path in /health /hooks/payment/mercadopago_mercadopago /store/products \
  /auth/customer/emailpass; do
  expect 200 api "$path" -H "$auth"
done
for path in /app /app/x /admin /admin/orders /auth/user/emailpass \
  /ADMIN/orders //admin/orders /%61dmin/orders /auth/%75ser/emailpass; do
  expect 404 api "$path" -H "$auth"
done

for path in /app /app/x /admin/orders /auth/user/emailpass /auth/session; do
  expect 200 admin "$path" -H "$auth"
done
for path in /store/products /hooks/x /health /; do
  expect 404 admin "$path" -H "$auth"
done

# Cabeçalhos que chegam ao backend.
for host in api:/store/echo admin:/admin/echo; do
  echoed="$(request "${host%%:*}" "${host#*:}" -H "$auth" \
    -H "CF-Connecting-IP: 203.0.113.5" -H "X-Forwarded-For: 1.2.3.4" \
    -H "X-Forwarded-Proto: http" | tr -d '\r')"
  grep -qix "X-Forwarded-For: 203.0.113.5" <<< "$echoed" ||
    fail "X-Forwarded-For em $host:"$'\n'"$echoed"
  grep -qix "X-Forwarded-Proto: https" <<< "$echoed" ||
    fail "X-Forwarded-Proto em $host"
  if grep -qi "x-facile-origin-auth" <<< "$echoed"; then
    fail "o segredo de origem chegou ao backend em $host"
  fi
done

# Host desconhecido: a conexão é derrubada, com ou sem o cabeçalho.
expect 000 outro /health -H "$auth"
expect 000 outro /health
got="$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' \
  -H "Host: outro.example" "http://127.0.0.1:$http_port/" || true)"
[ "$got" = "000" ] || fail "host desconhecido na porta 80 -> $got"

# A porta 80 só redireciona.
got="$(curl -s --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}' \
  -H "Host: api.yespack.com.br" "http://127.0.0.1:$http_port/health")"
[ "$got" = "308 https://api.yespack.com.br/health" ] || fail "porta 80 -> $got"

# Com o backend fora, o log de erro do Caddy não pode levar os segredos.
compose stop --timeout 2 backend-yespack > /dev/null 2>&1
expect 502 api /store/x -H "$auth" \
  -H "x-facile-store-secret: segredo-da-loja-no-log"
logs="$(compose logs --no-color caddy 2>&1)"
grep -q '"status":502' <<< "$logs" || fail "o erro 502 não foi registrado"
if grep -qE "segredo-da-loja-no-log|test-origin" <<< "$logs"; then
  fail "segredo no log do Caddy"
fi

# Sem o segredo configurado, o Caddy fecha em vez de abrir.
export ORIGIN_AUTH_SECRET=""
start fechado
expect 403 api /health
expect 403 api /health -H "x-facile-origin-auth;"
expect 403 api /health -H "$auth"

echo "OK: rotas do Caddy"
