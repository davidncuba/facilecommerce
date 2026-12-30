#!/usr/bin/env bash
# Publica a imagem de um commit no servidor. Roda como root, pelo SSM.
#   facile-deploy <sha>
# Extrai a configuração que vai dentro da imagem (/opt/facile-host) para
# releases/<sha>/ e entrega ao deploy.sh dela.
set -euo pipefail

die() {
  printf 'facile-deploy: ERRO: %s\n' "$*" >&2
  exit 1
}

sha="${1:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die "uso: facile-deploy <sha de 40 caracteres>"

# O SSM não define HOME, e o docker login grava nele.
export HOME="${HOME:-/root}"

# FACILE_ROOT, FACILE_ETC e FACILE_LOCK só mudam nos testes.
export FACILE_ROOT="${FACILE_ROOT:-/opt/facilecommerce}"
export FACILE_ETC="${FACILE_ETC:-/etc/facilecommerce}"
lock="${FACILE_LOCK:-/run/facilecommerce-deploy.lock}"

exec 9> "$lock"
flock -n 9 || die "outro deploy em andamento (trava $lock)"

registry=887970540108.dkr.ecr.us-east-1.amazonaws.com
repository="$registry/facilecommerce/backend"
image="$repository:$sha"
release="$FACILE_ROOT/releases/$sha"

# DB_HOST, gravado pelo user data.
# shellcheck source=/dev/null
. "$FACILE_ETC/host.env"

export AWS_REGION=us-east-1
export SSM_PREFIX=/facilecommerce/yespack/
export DB_SECRET_ID=facilecommerce/rds-master
export DB_HOST="${DB_HOST:?DB_HOST ausente em host.env}"
export ORIGIN_SECRET_PARAM=/facilecommerce/edge/origin-auth-secret

container=""
cleanup() {
  [ -z "$container" ] || docker rm -f "$container" > /dev/null || true
}
trap cleanup EXIT

aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$registry"
docker pull "$image"
container="$(docker create "$image")"
mkdir -p "$release"
docker cp "$container:/opt/facile-host/." "$release/"
# A data da pasta é a do último deploy; o docker cp traz a da imagem.
touch "$release"

bash "$release/deploy.sh" "$sha" "$image"

# Ficam as 5 releases mais novas e a que está no ar. As imagens das demais
# saem do disco; continuam no ECR.
current=""
[ ! -e "$FACILE_ROOT/current" ] || current="$(readlink -f "$FACILE_ROOT/current")"
# Os nomes das pastas são SHAs.
# shellcheck disable=SC2012
mapfile -t old < <(ls -1t "$FACILE_ROOT/releases" | tail -n +6)
for name in "${old[@]}"; do
  dir="$FACILE_ROOT/releases/$name"
  [ "$(readlink -f "$dir")" != "$current" ] || continue
  rm -rf -- "${dir:?}"
  docker rmi "$repository:$name" > /dev/null 2>&1 || true
done
