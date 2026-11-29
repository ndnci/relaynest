# Backup and recovery

A complete backup has **three parts**. Missing any of them loses data.

| Part | Where | Why |
| --- | --- | --- |
| PostgreSQL | `postgres-data` volume | All metadata, configuration, encrypted provider secrets |
| Object storage | `storage-data` volume (local) or your S3/R2 bucket | Raw messages and attachments |
| Instance secrets | `secrets` volume (`relaynest.env`) or your `.env` | **`RELAYNEST_MASTER_KEY` decrypts every provider credential and webhook secret.** Without it, the database backup is useless for those secrets. |

Store the master key separately from the database backup (password manager, KMS, offline copy).

## Back up

```bash
sh infrastructure/scripts/db-backup.sh docker-compose.prod.yml /srv/backups/$(date +%F)
```

The script writes `postgres.dump` (pg_dump custom format), `storage.tar.gz` (local storage) and
`relaynest.env` (secrets, `0600`). Schedule it with cron and copy the result off the server. For S3/R2
storage, enable bucket versioning or replication instead of archiving the volume.

## Restore

1. Install Relaynest on the new server with the same `RELAYNEST_VERSION`.
2. Restore the secrets **first** (same master key), e.g.:
   ```bash
   docker compose -f docker-compose.prod.yml run --rm -v "$PWD/backup:/backup" --user root \
     --entrypoint sh secrets -c 'cp /backup/relaynest.env /secrets/relaynest.env && chown 1000:1000 /secrets/relaynest.env'
   ```
   or put the three values in `.env`.
3. Start the stack, then run `sh infrastructure/scripts/db-restore.sh backup docker-compose.prod.yml`
   (asks for confirmation, restores the database and local storage, restarts services).
4. Check <UiPath :items="['Settings','System health']" /> and <UiPath :items="['Providers','Test connection']" />.

Messages that arrived while Relaynest was down: SES messages wait in the S3 ingress bucket and SQS
(14 days) and are processed on restart; webhook providers retry for their own retry window.

## Rotating the master key

1. Set `RELAYNEST_PREVIOUS_MASTER_KEYS=primary:<old key>`, `RELAYNEST_MASTER_KEY=<new key>` and
   `RELAYNEST_MASTER_KEY_ID=k2` (a new id).
2. Restart `api`, `worker` and `smtp-gateway`. New secrets use the new key; old ones still decrypt.
3. Re-save each provider connection (or update its secrets) to re-encrypt with the new key, then
   remove the previous key.
