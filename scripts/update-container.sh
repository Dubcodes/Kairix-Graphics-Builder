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
CONTAINER="${CONTAINER_NAME:-kairix-graphics-builder}"
PORT="${APP_PORT:-3010}"

docker build -t "$IMAGE" .
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d \
  --name "$CONTAINER" \
  --restart unless-stopped \
  -p "${PORT}:3010" \
  -e PORT=3010 \
  -e DATA_DIR=/app/data \
  -e EXPORT_DIR=/app/exports \
  -e CHROMIUM_PATH=/usr/bin/chromium \
  -v "${PROJECT_DIR}/src:/app/src:ro" \
  -v "${PROJECT_DIR}/public:/app/public:ro" \
  -v kairix-graphics-builder-data:/app/data \
  -v kairix-graphics-builder-exports:/app/exports \
  "$IMAGE"

echo
echo "Updated and restarted ${CONTAINER}."
echo "Check:"
echo "http://localhost:${PORT}/api/version"
