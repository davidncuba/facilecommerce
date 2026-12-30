#!/usr/bin/env bash
# Cria no SSM os segredos gerados que ainda não existem. Nunca sobrescreve e
# nunca imprime valores.
#   AWS_PROFILE=facilecommerce bash infra/scripts/init-secrets.sh
# Só roda na conta facilecommerce (887970540108).
set +x
set -euo pipefail

account=887970540108
export AWS_REGION=us-east-1
export AWS_PAGER=""

# Hexadecimal apenas: o Caddy trata "*" no valor do cabeçalho como curinga.
names=(
  /facilecommerce/yespack/JWT_SECRET
  /facilecommerce/yespack/COOKIE_SECRET
  /facilecommerce/yespack/STORE_SERVER_SECRET
  /facilecommerce/edge/origin-auth-secret
)

die() {
  printf 'init-secrets: ERRO: %s\n' "$*" >&2
  exit 1
}

caller="$(aws sts get-caller-identity --query Account --output text)"
[ "$caller" = "$account" ] ||
  die "a credencial é da conta $caller; use AWS_PROFILE=facilecommerce"

for name in "${names[@]}"; do
  # Sem --with-decryption, e a resposta é descartada: só interessa se existe.
  if error="$(aws ssm get-parameter --name "$name" 2>&1 > /dev/null)"; then
    echo "já existia: $name"
    continue
  fi
  [[ "$error" == *ParameterNotFound* ]] || die "ao conferir $name: $error"

  value="$(openssl rand -hex 32)"
  # Pela entrada padrão, para o valor não aparecer na lista de processos.
  printf '%s' "$value" |
    aws ssm put-parameter --name "$name" --type SecureString \
      --value file:///dev/stdin \
      --tags Key=project,Value=facilecommerce > /dev/null
  echo "criado: $name"
done
