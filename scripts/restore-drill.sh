#!/usr/bin/env sh
set -eu

BACKUP_FILE="${1:?Usage: restore-drill.sh BACKUP_FILE RESTORE_DRILL_DATABASE_URL}"
RESTORE_DRILL_DATABASE_URL="${2:?Usage: restore-drill.sh BACKUP_FILE RESTORE_DRILL_DATABASE_URL}"
DATABASE_NAME="$(printf '%s' "$RESTORE_DRILL_DATABASE_URL" | sed -E 's#^.+/([^?]+).*$#\1#')"

case "$DATABASE_NAME" in
  ibms_restore_drill_*) ;;
  *) echo "Restore drill database name must start with ibms_restore_drill_." >&2; exit 1 ;;
esac

pg_restore --exit-on-error --no-owner --no-privileges --clean --if-exists --dbname "$RESTORE_DRILL_DATABASE_URL" "$BACKUP_FILE"
NODE_ENV=production DATABASE_MODE=postgres DATABASE_URL="$RESTORE_DRILL_DATABASE_URL" npm run db:validate-integrity
echo "[restore-drill] Restore and integrity validation passed. Drop the disposable database after recording the drill outcome."
