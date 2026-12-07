#!/bin/sh
# Daily consistent SQLite backup from the running API container (keeps 14 days).
# Usage: deploy/backup.sh <backup-dir>
set -eu
dir="${1:?backup directory required}"
mkdir -p "$dir"
stamp=$(date +%Y%m%d-%H%M)
docker compose exec -T kitaplus-api php -r '
  $db = new PDO("sqlite:/app/storage/kitaplus.sqlite");
  $db->exec("VACUUM INTO \"/app/storage/backup.sqlite\"");
'
docker compose cp kitaplus-api:/app/storage/backup.sqlite "$dir/kitaplus-$stamp.sqlite"
docker compose exec -T kitaplus-api rm -f /app/storage/backup.sqlite
gzip "$dir/kitaplus-$stamp.sqlite"
find "$dir" -name 'kitaplus-*.sqlite.gz' -mtime +14 -delete
