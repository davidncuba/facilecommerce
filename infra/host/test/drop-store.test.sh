#!/usr/bin/env bash
# Roda o drop-store.sh com docker e aws falsos, que anotam as chamadas.
#   bash infra/host/test/drop-store.test.sh
set -euo pipefail

host_dir="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

secrets=('fake#master?pass')

mkdir -p "$work/bin" "$work/release"
cp "$host_dir/"*.sh "$host_dir/db-user.sql" "$work/release/"
export CALLS="$work/calls" STDIN="$work/stdin" PSQL_ENV="$work/psql-env"

fail() {
  echo "FALHOU: $*" >&2
  echo "--- saída" >&2
  cat "$work/out" >&2 || true
  echo "--- chamadas" >&2
  cat "$CALLS" >&2 || true
  exit 1
}

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
echo "aws $*" >> "$CALLS"
case "$*" in
  *get-secret-value*--secret-id\ facilecommerce/rds-master*)
    echo '{"username":"facile_admin","password":"fake#master?pass"}' ;;
  *) exit 1 ;;
esac
FAKE

cat > "$work/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "docker $*" >> "$CALLS"
case "$*" in
  "ps "*) [ -z "${CONTAINER:-}" ] || echo "$CONTAINER" ;;
  *" psql "*)
    cat >> "$STDIN"
    printf '%s|%s|%s\n' "$PGUSER" "$PGPASSWORD" "$PGHOST" >> "$PSQL_ENV"
    ;;
esac
FAKE
chmod +x "$work/bin/"*

# drop <argumentos>: roda com /etc/facilecommerce falso, com host.env e os
# .env de duas lojas.
drop() {
  etc="$work/etc"
  rm -rf "$etc"
  mkdir -p "$etc"
  echo "DB_HOST=db.example" > "$etc/host.env"
  echo "X=1" > "$etc/teste.env"
  echo "X=1" > "$etc/yespack.env"
  : > "$CALLS"
  : > "$STDIN"
  : > "$PSQL_ENV"
  status=0
  env -u DB_HOST -u AWS_REGION -u DB_SECRET_ID PATH="$work/bin:$PATH" \
    FACILE_ETC="$etc" CONTAINER="${CONTAINER:-}" \
    bash "$work/release/drop-store.sh" "$@" > "$work/out" 2>&1 || status=$?
}

no_leak() {
  local secret
  for secret in "${secrets[@]}"; do
    if grep -qF -- "$secret" "$work/out" "$CALLS" "$STDIN"; then
      fail "segredo na saída, na linha de comando ou na entrada do psql: $secret"
    fi
  done
}

# A Yespack nunca.
drop yespack fc_yespack fc_yespack_app
[ "$status" != 0 ] || fail "removeu a yespack"
grep -qF "a loja yespack não é removida por este script" "$work/out" ||
  fail "a recusa da yespack não tem a mensagem combinada"
[ ! -s "$CALLS" ] || fail "chamou docker ou aws ao recusar a yespack"
[ -f "$etc/yespack.env" ] || fail "apagou o yespack.env"

# Banco ou usuário que não são os da loja: recusa antes de tocar em nada.
for args in "teste fc_yespack fc_teste_app" "teste fc_teste fc_yespack_app" \
  "teste fc_teste" "Teste fc_Teste fc_Teste_app" 'x;y fc_x;y fc_x;y_app'; do
  # De propósito: cada palavra é um argumento.
  # shellcheck disable=SC2086
  drop $args
  [ "$status" != 0 ] || fail "aceitou: $args"
  [ ! -s "$CALLS" ] || fail "chamou docker ou aws com: $args"
  [ -f "$etc/teste.env" ] || fail "apagou o teste.env com: $args"
done

# A loja teste, com o container no ar.
CONTAINER=abc123 drop teste fc_teste fc_teste_app
[ "$status" = 0 ] || fail "drop-store saiu $status"
grep -qE '^docker ps -aq .*label=com.docker.compose.service=backend-teste' "$CALLS" ||
  fail "não procurou o container backend-teste"
grep -qxF 'docker rm -f abc123' "$CALLS" || fail "não removeu o container"
[ ! -e "$etc/teste.env" ] || fail "não apagou o teste.env"
[ -f "$etc/yespack.env" ] || fail "apagou o yespack.env"
grep -qF 'facilecommerce/rds-master' "$CALLS" || fail "não usou o segredo do mestre"
grep -qxF 'facile_admin|fake#master?pass|db.example' "$PSQL_ENV" ||
  fail "o psql não recebeu o mestre pelo ambiente"
grep -qxF 'DROP DATABASE IF EXISTS "fc_teste" WITH (FORCE);' "$STDIN" ||
  fail "faltou o DROP DATABASE certo"
grep -qxF 'DROP ROLE IF EXISTS "fc_teste_app";' "$STDIN" ||
  fail "faltou o DROP ROLE certo"
[ "$(grep -c '^DROP ' "$STDIN")" = 2 ] || fail "o psql recebeu outros DROP"
[ "$(grep -n '^DROP DATABASE' "$STDIN" | cut -d: -f1)" -lt \
  "$(grep -n '^DROP ROLE' "$STDIN" | cut -d: -f1)" ] ||
  fail "o papel sai antes do banco"
[ "$(grep -n 'rm -f abc123' "$CALLS" | cut -d: -f1)" -lt \
  "$(grep -n ' psql ' "$CALLS" | cut -d: -f1)" ] ||
  fail "o banco sai antes do container"
no_leak

# Sem container (já removido numa rodada anterior): segue e apaga o banco.
CONTAINER="" drop teste fc_teste fc_teste_app
[ "$status" = 0 ] || fail "drop-store sem container saiu $status"
if grep -q '^docker rm' "$CALLS"; then
  fail "tentou remover um container que não existe"
fi
grep -qxF 'DROP DATABASE IF EXISTS "fc_teste" WITH (FORCE);' "$STDIN" ||
  fail "sem container, faltou o DROP DATABASE"
no_leak

echo "OK: drop-store.sh"
