#!/bin/sh
# Restores a backup produced by db-backup.sh into a running stack.
# Usage: sh infrastructure/scripts/db-restore.sh <backup-dir> [compose-file]
set -eu
IN="${1:?usage: db-restore.sh <backup-dir> [compose-file]}"
COMPOSE_FILE="${2:-docker-compose.yml}"
printf 'This replaces the database and local storage of the running stack. Type "restore" to continue: '
read -r answer
[ "$answer" = "restore" ] || { echo "Aborted"; exit 1; }
docker compose -f "$COMPOSE_FILE" stop worker web mcp smtp-gateway
docker compose -f "$COMPOSE_FILE" exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$IN/postgres.dump"
if [ -f "$IN/storage.tar.gz" ]; then
  docker compose -f "$COMPOSE_FILE" exec -T api tar -C /data -xzf - < "$IN/storage.tar.gz"
fi
if [ -f "$IN/relaynest.env" ]; then
  echo "Restore the secrets with the same master key: copy $IN/relaynest.env into the secrets volume, e.g."
  echo "  docker compose -f $COMPOSE_FILE run --rm -v \"\$(pwd)/$IN:/backup\" --user root --entrypoint sh secrets -c 'cp /backup/relaynest.env /secrets/relaynest.env && chown 1000:1000 /secrets/relaynest.env'"
fi
docker compose -f "$COMPOSE_FILE" up -d
echo "Restore complete"
