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

CONTAINER="${CONTAINER_NAME:-kairix-graphics-builder}"
docker restart "$CONTAINER"
PORT="${APP_PORT:-3010}"

echo
echo "Restarted ${CONTAINER}."
echo "Check the running app version at:"
echo "http://localhost:${PORT}/api/version"
