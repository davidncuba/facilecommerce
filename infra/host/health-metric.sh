#!/usr/bin/env bash
# Envia facilecommerce/BackendHealthy (1 ou 0) ao CloudWatch. Roda a cada
# minuto por um timer do systemd, de dentro da release em uso
# (/opt/facilecommerce/current). Vale 1 só se o /health de todas as lojas do
# stores.tsv responder 200: o alarme é um só para a EC2 inteira.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# "slug porta" por loja. A release de antes das várias lojas não tem
# stores.tsv: só a Yespack, na 9000.
stores=()
if [ -f "$here/stores.tsv" ]; then
  while IFS=$'\t' read -r slug port _ || [ -n "${slug:-}" ]; do
    [ -n "$slug" ] || continue
    stores+=("$slug $port")
  done < "$here/stores.tsv"
else
  stores=("yespack 9000")
fi

value=1
[ "${#stores[@]}" -gt 0 ] || {
  echo "stores.tsv sem lojas" >&2
  value=0
}
for store in "${stores[@]}"; do
  slug="${store% *}"
  port="${store#* }"
  code="$(curl -s -o /dev/null --max-time 10 -w '%{http_code}' \
    "http://127.0.0.1:$port/health" || true)"
  if [ "$code" != "200" ]; then
    echo "loja $slug (porta $port): /health respondeu ${code:-nada}" >&2
    value=0
  fi
done

aws cloudwatch put-metric-data --region "${AWS_REGION:-us-east-1}" \
  --namespace facilecommerce --metric-name BackendHealthy --value "$value"
