#!/usr/bin/env bash
# Envia facilecommerce/BackendHealthy (1 ou 0) ao CloudWatch. Roda a cada
# minuto por um timer do systemd.
set -euo pipefail

code="$(curl -s -o /dev/null --max-time 10 -w '%{http_code}' \
  http://127.0.0.1:9000/health || true)"
value=0
[ "$code" != "200" ] || value=1

aws cloudwatch put-metric-data --region "${AWS_REGION:-us-east-1}" \
  --namespace facilecommerce --metric-name BackendHealthy --value "$value"
