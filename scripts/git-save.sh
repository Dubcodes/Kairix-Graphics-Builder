#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

MESSAGE="${*:-}"
if [ -z "$MESSAGE" ]; then
  MESSAGE="Update Kairix Graphics Builder"
fi

if [ ! -d .git ]; then
  git init
  git branch -M main
fi

git add .

if git diff --cached --quiet; then
  echo "No changes to commit."
else
  git commit -m "$MESSAGE"
fi

if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin "$(git branch --show-current)"
else
  echo
  echo "No remote named origin is configured yet."
  echo "Add one with:"
  echo "git remote add origin <your-repo-url>"
  echo "git push -u origin $(git branch --show-current)"
fi
