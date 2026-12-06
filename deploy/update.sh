#!/usr/bin/env bash
# Updates production from the repository: pulls the code, rebuilds the web
# version, replaces the contents of deploy/web in place (the Caddy mount follows
# the directory inode, so the directory is never renamed), rebuilds the relay
# and checks /health. Run it on the server from anywhere:
#   ~/Parapka/deploy/update.sh
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "update.sh: missing deploy/.env (copy .env.example and set PARAPKA_DOMAIN)" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
. ./.env
set +a
if [ -z "${PARAPKA_DOMAIN:-}" ]; then
  echo "update.sh: PARAPKA_DOMAIN is not set in deploy/.env" >&2
  exit 1
fi

git -C .. pull --ff-only

docker run --rm -v "$(cd .. && pwd)":/app -w /app \
  -e "EXPO_PUBLIC_RELAY_URL=https://${PARAPKA_DOMAIN}" node:22 \
  sh -c "git config --global --add safe.directory /app && npm ci && npm run web:build -w @parapka/mobile"

mkdir -p web
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete ../apps/mobile/dist/ web/
else
  find web -mindepth 1 -delete
  cp -r ../apps/mobile/dist/. web/
fi

docker compose up -d --build

curl -fsS "https://${PARAPKA_DOMAIN}/health"
echo
echo "Update finished: https://${PARAPKA_DOMAIN}"
