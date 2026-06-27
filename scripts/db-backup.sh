#!/usr/bin/env sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUTPUT="${BACKUP_DIR}/ibms-${STAMP}.dump"

pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$OUTPUT"
sha256sum "$OUTPUT" > "${OUTPUT}.sha256"

echo "Backup written to $OUTPUT"
