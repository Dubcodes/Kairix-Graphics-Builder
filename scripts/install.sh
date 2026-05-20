#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
fi

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "Docker Compose was not found. Install Docker Desktop or the docker compose plugin, then run this again." >&2
  exit 1
fi

docker info >/dev/null 2>&1 || {
  echo "Docker is not running or this user cannot access it." >&2
  exit 1
}

"${COMPOSE[@]}" up -d --build

PORT="${APP_PORT:-3010}"
echo
echo "Kairix Graphics Builder is running."
echo "Controller: http://localhost:${PORT}/controller"
echo "GFX:        http://localhost:${PORT}/gfx"
echo "Charts:     http://localhost:${PORT}/charts"
