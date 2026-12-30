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

for path in /app/stores/yespack/profile.json /opt/facile-host; do
  docker run --rm --entrypoint test "$image" -e "$path" || fail "falta $path"
done

echo "OK: higiene da imagem $image"
