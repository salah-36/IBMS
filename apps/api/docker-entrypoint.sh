#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[ibms-api] Applying Prisma migrations..."
  npx prisma migrate deploy
fi

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "[ibms-api] Running production seed..."
  npm run db:seed
fi

if [ "${SERVICE_MODE:-api}" = "worker" ]; then
  exec node dist/src/worker.js
fi

exec node dist/src/server.js
