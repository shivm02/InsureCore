#!/usr/bin/env bash
set -euo pipefail

echo "=== InsureCore — Digital Insurance Platform Launcher ==="
if [ ! -f .env ]; then
  cp .env.example .env
  echo "[1/4] Created .env from .env.example"
fi

echo "[2/4] Checking Docker daemon..."
docker info >/dev/null

echo "[3/4] Building & starting all 8 InsureCore services..."
docker compose up -d --build

echo "[4/4] Waiting for API readiness..."
for i in $(seq 1 30); do
  if curl -sf http://localhost:4012/api/v1/ready >/dev/null 2>&1; then
    echo "InsureCore is READY!"
    break
  fi
  sleep 2
done

echo ""
echo "  Web Workbench : http://localhost:3012"
echo "  API & OpenAPI : http://localhost:4012/api/v1/docs"
echo "  FastAPI Docs  : http://localhost:8012/docs"
echo "  Mailpit UI    : http://localhost:8035"
echo "  Silo Console  : http://localhost:9013"
echo "  Run All Tests : bash ./test-all.sh"
