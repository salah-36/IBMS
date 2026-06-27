#!/usr/bin/env sh
set -eu

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.production.yml}"
ENV_FILE="${ENV_FILE:-.env.production}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing $ENV_FILE. Copy .env.production.example to $ENV_FILE and fill real production values." >&2
  exit 1
fi

echo "[ibms] Validating production environment..."
ENV_FILE="$ENV_FILE" npm run production:validate

echo "[ibms] Installing dependencies..."
npm ci

echo "[ibms] Running checks..."
npm run typecheck
npm test
npm run build

echo "[ibms] Building production containers..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build

echo "[ibms] Starting production stack..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d

echo "[ibms] Waiting for services..."
sleep 10

echo "[ibms] Verifying deployment..."
set -a
. "$ENV_FILE"
set +a
echo "[ibms] Validating production database integrity..."
npm run db:validate-integrity
FRONTEND_URL="https://${FRONTEND_DOMAIN}" API_BASE_URL="${VITE_API_URL}" DEPLOY_VERIFY_REQUIRE_AUTH=true npm run deploy:verify

echo "[ibms] Deployment completed."
