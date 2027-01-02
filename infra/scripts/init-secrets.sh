#!/usr/bin/env bash
# Cria no SSM os segredos gerados que ainda não existem. Nunca sobrescreve e
# nunca imprime valores.
#   AWS_PROFILE=facilecommerce bash infra/scripts/init-secrets.sh [slug]
# Sem slug, a loja é a yespack. O segredo de origem é um só, de todas as lojas.
# Só roda na conta facilecommerce (887970540108).
set +x
set -euo pipefail

account=887970540108
export AWS_REGION=us-east-1
export AWS_PAGER=""

die() {
  printf 'init-secrets: ERRO: %s\n' "$*" >&2
  exit 1
}

# Antes de qualquer chamada: o slug vira nome de parâmetro.
[ "$#" -le 1 ] || die "uso: init-secrets.sh [slug]"
slug="${1:-yespack}"
[[ "$slug" =~ ^[[:lower:]][[:lower:][:digit:]]{1,19}$ ]] ||
  die "slug inválido: $slug (de 2 a 20 letras minúsculas ou números, começando por letra)"
case "$slug" in
  cloudflare | edge | dns | config | db | host) die "slug reservado da plataforma: $slug" ;;
esac

# Hexadecimal apenas: o Caddy trata "*" no valor do cabeçalho como curinga.
names=(
  "/facilecommerce/$slug/JWT_SECRET"
  "/facilecommerce/$slug/COOKIE_SECRET"
  "/facilecommerce/$slug/STORE_SERVER_SECRET"
  /facilecommerce/edge/origin-auth-secret
)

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
