# Docker

## Compose files

| File | Use |
| --- | --- |
| `docker-compose.yml` | Complete stack, built from source: `docker compose up --build` |
| `docker-compose.override.yml` | Merged automatically for local use: Mailpit, a Caddy proxy serving `relaynest.localhost`, `mcp.relaynest.localhost` and `mail.relaynest.localhost`, PostgreSQL/Redis bound to `127.0.0.1`, private provider endpoints allowed |
| `docker-compose.prod.yml` | Production from published GHCR images: `docker compose -f docker-compose.prod.yml up -d` |
| `deploy/coolify/docker-compose.yml` | Coolify resource with generated passwords and domains |

## Services

| Service | Image | Ports | Health check |
| --- | --- | --- | --- |
| `postgres` | `postgres:18-alpine` | internal | `pg_isready` |
| `redis` | `redis:8-alpine` (AOF, `noeviction`) | internal | `redis-cli ping` |
| `secrets` | `relaynest-api` | <No/> | one-shot: generates `/secrets/relaynest.env` if missing |
| `api` | `relaynest-api` | internal 3333 | `GET /health/live` (readiness: `/health/ready`) |
| `worker` | `relaynest-api` (`node ace.js relaynest:worker`) | <No/> | heartbeat file younger than 60 s |
| `web` | `relaynest-web` | 3000 | `GET /healthz` |
| `mcp` | `relaynest-mcp` | 3100 | `GET /health` |
| `smtp-gateway` | `relaynest-smtp-gateway` | 587 (container 2587), 465 (container 2465) | `GET :8025/health` |
| `stalwart` (profile `stalwart`) | `stalwartlabs/stalwart` | 993, 8443 | <No/> |
| `mailpit` (override) | `axllent/mailpit` | 127.0.0.1:8025 | <No/> |

The API is not published: browsers, providers and webhooks reach it through the web app's `/api`
proxy. PostgreSQL and Redis are never published by the production files.

## Volumes

| Volume | Content | Back up |
| --- | --- | --- |
| `postgres-data` | Database | yes |
| `storage-data` | Built-in local storage (raw messages, attachments) | yes |
| `secrets` | `relaynest.env` with the master key, app key and internal token | **yes, securely** |
| `redis-data` | Queues and sessions (rebuildable) | optional |

## Images

All images run as the unprivileged `node` user, use `tini` as init and are built for `linux/amd64`
and `linux/arm64`. Build a single target with:

```bash
docker build --target api -t relaynest-api .
docker build --target web -t relaynest-web .
docker build --target mcp -t relaynest-mcp .
docker build --target smtp-gateway -t relaynest-smtp-gateway .
```

## Common commands

The `Makefile` wraps the usual tasks (`make up`, `make down`, `make logs s=api`, `make ps`,
`make migrate`, `make reset`; run `make` for the full list). The underlying commands:

```bash
docker compose up -d --build              # start / update from source
docker compose logs -f api worker         # follow logs
docker compose exec api node ace.js migration:status
docker compose run --rm api node ace.js relaynest:secrets   # (re)create secrets only if missing
docker compose --profile stalwart up -d   # add the Stalwart mailbox server
docker compose down                       # stop (volumes kept)
```
