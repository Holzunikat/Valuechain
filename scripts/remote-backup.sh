#!/usr/bin/env bash
# Downloads a database snapshot from a running Valuechain instance to a machine OUTSIDE Render.
# Requires BACKUP_TOKEN to be configured on the server (Render environment variable).
#
#   VALUECHAIN_URL=https://valuechain.onrender.com BACKUP_TOKEN=... ./scripts/remote-backup.sh /path/to/backups
#
# Schedule e.g. daily with cron on a NAS / office PC:
#   15 2 * * * VALUECHAIN_URL=... BACKUP_TOKEN=... /opt/valuechain/remote-backup.sh /srv/backups/valuechain
set -euo pipefail
: "${VALUECHAIN_URL:?VALUECHAIN_URL fehlt}"
: "${BACKUP_TOKEN:?BACKUP_TOKEN fehlt}"
DEST="${1:-./backups}"
KEEP="${BACKUP_KEEP:-30}"
mkdir -p "$DEST"
FILE="$DEST/valuechain-$(date +%Y-%m-%d_%H%M%S).sqlite"
curl --fail --silent --show-error -H "Authorization: Bearer ${BACKUP_TOKEN}" -o "$FILE" "${VALUECHAIN_URL%/}/api/backup/database/token"
head -c 15 "$FILE" | grep -q "SQLite format 3" || { echo "Download ist keine SQLite-Datei" >&2; rm -f "$FILE"; exit 1; }
ls -1t "$DEST"/valuechain-*.sqlite | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "Sicherung gespeichert: $FILE"
