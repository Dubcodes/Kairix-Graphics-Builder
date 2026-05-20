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

IMAGE="${IMAGE_NAME:-graphics-project:local}"
PORT="${APP_PORT:-3010}"

docker build -t "$IMAGE" .
docker rm -f graphics-project >/dev/null 2>&1 || true
docker run -d \
  --name graphics-project \
  --restart unless-stopped \
  -p "${PORT}:3010" \
  -e PORT=3010 \
  -e DATA_DIR=/app/data \
  -e EXPORT_DIR=/app/exports \
  -e CHROMIUM_PATH=/usr/bin/chromium \
  -v "${PROJECT_DIR}/src:/app/src:ro" \
  -v "${PROJECT_DIR}/public:/app/public:ro" \
  -v graphics-project-data:/app/data \
  -v graphics-project-exports:/app/exports \
  "$IMAGE"

echo
echo "Updated and restarted graphics-project."
echo "Check:"
echo "http://localhost:${PORT}/api/version"
