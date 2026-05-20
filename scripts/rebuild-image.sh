#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

IMAGE="${IMAGE_NAME:-kairix-graphics-builder:local}"
PORT="${APP_PORT:-3010}"

docker build --no-cache -t "$IMAGE" .

echo
echo "Built ${IMAGE}"
echo "If you are using the live-mount Portainer stack, you only need this after dependency or Dockerfile changes."
echo "Redeploy the Portainer stack if the image itself changed, then check:"
echo "http://localhost:${PORT}/api/version"
