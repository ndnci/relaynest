#!/bin/sh
# Backs up PostgreSQL, the local storage volume and the instance secrets.
# Usage: sh infrastructure/scripts/db-backup.sh [compose-file] [output-dir]
set -eu
COMPOSE_FILE="${1:-docker-compose.yml}"
OUT="${2:-backups/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$OUT"
echo "Dumping PostgreSQL…"
docker compose -f "$COMPOSE_FILE" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$OUT/postgres.dump"
echo "Archiving local storage…"
docker compose -f "$COMPOSE_FILE" exec -T api tar -C /data -czf - storage > "$OUT/storage.tar.gz"
echo "Copying instance secrets (contains the master encryption key — store securely)…"
docker compose -f "$COMPOSE_FILE" exec -T api cat /secrets/relaynest.env > "$OUT/relaynest.env" 2>/dev/null || echo "  (secrets provided through environment variables; back them up from your .env)"
chmod 600 "$OUT"/* 2>/dev/null || true
echo "Backup written to $OUT"
