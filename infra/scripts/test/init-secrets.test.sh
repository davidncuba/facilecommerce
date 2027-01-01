#!/usr/bin/env bash
# Roda o init-secrets.sh com um aws falso, que anota as chamadas.
#   bash infra/scripts/test/init-secrets.test.sh
set -euo pipefail

scripts_dir="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

names=(
  /facilecommerce/yespack/JWT_SECRET
  /facilecommerce/yespack/COOKIE_SECRET
  /facilecommerce/yespack/STORE_SERVER_SECRET
  /facilecommerce/edge/origin-auth-secret
)

fail() {
  echo "FALHOU: $*" >&2
  echo "--- saída do script" >&2
  cat "$work/out" >&2 || true
  echo "--- chamadas" >&2
  cat "$CALLS" >&2 || true
  exit 1
}

mkdir -p "$work/bin"
export CALLS="$work/calls" VALUES="$work/values" EXISTING="$work/existing"

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
echo "aws $*" >> "$CALLS"
name=""
previous=""
for arg in "$@"; do
  [ "$previous" != --name ] || name="$arg"
  previous="$arg"
done
case "$1 $2" in
  "sts get-caller-identity") echo "${FAKE_ACCOUNT:-887970540108}" ;;
  "ssm get-parameter")
    if [ -n "${FAKE_DENIED:-}" ]; then
      echo "An error occurred (AccessDeniedException)" >&2
      exit 254
    fi
    if ! grep -qxF -- "$name" "$EXISTING"; then
      echo "An error occurred (ParameterNotFound)" >&2
      exit 254
    fi
    ;;
  "ssm put-parameter")
    # O valor chega pela entrada padrão, fora da linha de comando.
    printf '%s\t%s\n' "$name" "$(cat)" >> "$VALUES"
    ;;
  *) exit 1 ;;
esac
FAKE
chmod +x "$work/bin/aws"

# run <parâmetros que já existem...>
run() {
  : > "$CALLS"
  : > "$VALUES"
  : > "$EXISTING"
  [ "$#" = 0 ] || printf '%s\n' "$@" > "$EXISTING"
  status=0
  # shellcheck disable=SC2086
  PATH="$work/bin:$PATH" bash "$scripts_dir/init-secrets.sh" ${SLUG:-} \
    > "$work/out" 2>&1 || status=$?
}

no_leak() {
  local value
  while IFS=$'\t' read -r _ value; do
    if grep -qF -- "$value" "$work/out" "$CALLS"; then
      fail "valor gerado na saída ou na linha de comando"
    fi
  done < "$VALUES"
}

# Nada existe: cria os quatro, cada um com um valor próprio.
run
[ "$status" = 0 ] || fail "saiu $status"
[ "$(wc -l < "$VALUES")" = 4 ] || fail "não criou os quatro"
for name in "${names[@]}"; do
  grep -qE "^$name"$'\t'"[0-9a-f]{64}$" "$VALUES" ||
    fail "$name sem 64 caracteres hexadecimais"
  grep -qF -- "criado: $name" "$work/out" || fail "faltou dizer criado: $name"
  call="$(grep -F -- "put-parameter --name $name " "$CALLS")" ||
    fail "sem put-parameter: $name"
  [[ "$call" == *"--type SecureString"* ]] || fail "$name sem SecureString"
  [[ "$call" != *--overwrite* ]] || fail "$name com --overwrite"
done
[ "$(cut -f2 "$VALUES" | sort -u | wc -l)" = 4 ] || fail "valores repetidos"
no_leak

# Dois já existem: não são tocados.
run "${names[0]}" "${names[3]}"
[ "$status" = 0 ] || fail "saiu $status"
[ "$(cut -f1 "$VALUES" | tr '\n' ' ')" = "${names[1]} ${names[2]} " ] ||
  fail "put-parameter nos nomes errados"
for name in "${names[0]}" "${names[3]}"; do
  grep -qF -- "já existia: $name" "$work/out" ||
    fail "faltou dizer já existia: $name"
done
no_leak

# Todos existem: nenhuma escrita.
run "${names[@]}"
[ "$status" = 0 ] || fail "saiu $status"
[ ! -s "$VALUES" ] || fail "escreveu com tudo já criado"

# Erro que não é "não existe": para sem escrever.
FAKE_DENIED=1 run
[ "$status" != 0 ] || fail "saiu 0 sem permissão de leitura"
[ ! -s "$VALUES" ] || fail "escreveu sem conseguir conferir"

# Credencial de outra conta: para antes de qualquer parâmetro.
FAKE_ACCOUNT=542672133452 run
[ "$status" != 0 ] || fail "saiu 0 na conta errada"
if grep -q "aws ssm" "$CALLS"; then
  fail "chamou o SSM na conta errada"
fi

# Com um slug, os segredos são os da loja; o de origem continua o mesmo.
SLUG=teste run
[ "$status" = 0 ] || fail "saiu $status"
[ "$(cut -f1 "$VALUES" | tr '\n' ' ')" = "/facilecommerce/teste/JWT_SECRET /facilecommerce/teste/COOKIE_SECRET /facilecommerce/teste/STORE_SERVER_SECRET /facilecommerce/edge/origin-auth-secret " ] ||
  fail "nomes errados para o slug teste"
no_leak

# Slug inválido ou reservado: nenhuma chamada à AWS.
for bad in Teste a ../yespack x/y edge cloudflare "teste outra"; do
  SLUG="$bad" run
  [ "$status" != 0 ] || fail "aceitou o slug '$bad'"
  [ ! -s "$CALLS" ] || fail "chamou a AWS com o slug '$bad'"
done

echo "OK: init-secrets.sh"
