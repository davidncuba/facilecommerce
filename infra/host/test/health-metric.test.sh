#!/usr/bin/env bash
# Roda o health-metric.sh com curl e aws falsos: o curl responde o código de
# cada porta em HEALTH_<porta>, o aws anota a chamada.
#   bash infra/host/test/health-metric.test.sh
set -euo pipefail

host_dir="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/bin" "$work/release"
cp "$host_dir/health-metric.sh" "$work/release/"
export CALLS="$work/calls"

fail() {
  echo "FALHOU: $*" >&2
  echo "--- chamadas" >&2
  cat "$CALLS" >&2 || true
  exit 1
}

cat > "$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
url="${*: -1}"
echo "curl $url" >> "$CALLS"
port="${url#http://127.0.0.1:}"
port="${port%%/*}"
var="HEALTH_$port"
code="${!var:-000}"
printf '%s' "$code"
[ "$code" != 000 ] || exit 7
FAKE

cat > "$work/bin/aws" <<'FAKE'
#!/usr/bin/env bash
echo "aws $*" >> "$CALLS"
FAKE
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"

# Roda e devolve o valor enviado ao CloudWatch.
metric() {
  : > "$CALLS"
  bash "$work/release/health-metric.sh" 2> "$work/err" || fail "o script falhou"
  grep -q -- '--namespace facilecommerce --metric-name BackendHealthy' "$CALLS" ||
    fail "não enviou facilecommerce/BackendHealthy"
  sed -n 's/.*--value \([0-9]*\).*/\1/p' "$CALLS"
}

tab=$'\t'
printf 'yespack%s9000%sfc_yespack%s/p/%ss%s%s%s%sc%sk\n' \
  "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" > "$work/release/stores.tsv"
printf 'teste%s9001%sfc_teste%s/p/%ss%s%s%s%sc%sk\n' \
  "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" "$tab" >> "$work/release/stores.tsv"

# Todas as lojas no ar: 1.
[ "$(HEALTH_9000=200 HEALTH_9001=200 metric)" = 1 ] || fail "duas lojas no ar deviam dar 1"
grep -q 'curl http://127.0.0.1:9000/health' "$CALLS" || fail "não consultou a 9000"
grep -q 'curl http://127.0.0.1:9001/health' "$CALLS" || fail "não consultou a 9001"

# Uma fora: 0, e o log diz qual.
[ "$(HEALTH_9000=200 HEALTH_9001=503 metric)" = 0 ] || fail "uma loja fora devia dar 0"
grep -q 'loja teste (porta 9001)' "$work/err" || fail "não disse qual loja falhou"
[ "$(HEALTH_9000=200 metric)" = 0 ] || fail "uma loja sem resposta devia dar 0"
[ "$(HEALTH_9001=200 metric)" = 0 ] || fail "a Yespack fora devia dar 0"

# Release de antes das várias lojas: só a 9000.
rm "$work/release/stores.tsv"
[ "$(HEALTH_9000=200 metric)" = 1 ] || fail "sem stores.tsv, a 9000 no ar devia dar 1"
[ "$(grep -c '^curl ' "$CALLS")" = 1 ] || fail "sem stores.tsv devia consultar só a 9000"
[ "$(HEALTH_9000=500 metric)" = 0 ] || fail "sem stores.tsv, a 9000 fora devia dar 0"

# stores.tsv vazio: 0.
: > "$work/release/stores.tsv"
[ "$(HEALTH_9000=200 metric)" = 0 ] || fail "stores.tsv vazio devia dar 0"

echo "OK: health-metric"
