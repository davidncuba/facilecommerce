#!/usr/bin/env bash
# Confere o que a imagem do backend não pode ter (e o que precisa ter).
#   bash infra/host/test/image-hygiene.sh <imagem>
set -euo pipefail

image="${1:?uso: image-hygiene.sh <imagem>}"

fail() {
  echo "FALHOU: $*" >&2
  exit 1
}

docker image inspect "$image" > /dev/null 2>&1 || fail "imagem não encontrada: $image"

# Como root, para o find enxergar o sistema de arquivos inteiro.
env_files="$(docker run --rm --user 0 --entrypoint sh "$image" \
  -c 'find / -name ".env*" -not -path "/proc/*" 2>/dev/null || true')"
[ -z "$env_files" ] || fail "arquivos .env* na imagem:"$'\n'"$env_files"

config_env="$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$image")"
if grep -q '^FACILE_BUILD=' <<< "$config_env"; then
  fail "FACILE_BUILD está no ENV da imagem"
fi

uid="$(docker run --rm --entrypoint id "$image" -u)"
[ "$uid" != "0" ] || fail "a imagem roda como root"

# O deploy.sh usa os arquivos que o gerador grava em /opt/facile-host e os que
# vão ao lado dele (db-lib.sh, db-user.sql; o drop-store.sh roda dali).
for path in /app/stores/yespack/profile.json /app/stores/yespack/email-logo.png \
  /opt/facile-host/deploy.sh /opt/facile-host/db-lib.sh \
  /opt/facile-host/db-user.sql /opt/facile-host/drop-store.sh \
  /opt/facile-host/health-metric.sh \
  /opt/facile-host/compose.yml \
  /opt/facile-host/Caddyfile /opt/facile-host/stores.tsv \
  /opt/facile-host/yespack.host.env; do
  docker run --rm --entrypoint test "$image" -e "$path" || fail "falta $path"
done

# Com files "local", o Medusa grava os envios em /app/static como o usuário
# da imagem; sem permissão, o primeiro envio falha com EACCES.
docker run --rm --entrypoint sh "$image" \
  -c 'test -d /app/static && test -w /app/static && touch /app/static/.teste && rm /app/static/.teste' \
  || fail "/app/static não existe ou o usuário da imagem não grava nela"

# O pacote do workspace precisa chegar compilado ao node_modules da imagem.
docker run --rm --workdir /app --entrypoint node "$image" \
  -e "require('@facilecommerce/observability')" \
  || fail "o @facilecommerce/observability não carrega na imagem"

# O perfil vem do <slug>.env de cada loja, não da imagem.
if grep -q '^STORE_PROFILE_PATH=' <<< "$config_env"; then
  fail "STORE_PROFILE_PATH está no ENV da imagem"
fi

echo "OK: higiene da imagem $image"
