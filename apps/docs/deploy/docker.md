# Docker

## Images

| Image | Content |
| --- | --- |
| `ghcr.io/ndnci/relaynest` | **All-in-one** (recommended): every service below plus PostgreSQL 18 and Redis |
| `ghcr.io/ndnci/relaynest-api` | API, and the worker with `node ace.js relaynest:worker` |
| `ghcr.io/ndnci/relaynest-web` | Web interface |
| `ghcr.io/ndnci/relaynest-mcp` | MCP server |
| `ghcr.io/ndnci/relaynest-smtp-gateway` | SMTP submission gateway |

Every image is built for `linux/amd64` and `linux/arm64`. Tags: `latest` and `x.y.z` / `x.y` / `x`
for releases, `edge` for the main branch.

## All-in-one image

One container runs the API, worker, web app, MCP server, SMTP gateway, PostgreSQL and Redis,
supervised by [s6-overlay](https://github.com/just-containers/s6-overlay): services start in
dependency order (database, then migrations, then the applications), crashed processes are
restarted and `docker stop` shuts everything down cleanly. Applications run as the unprivileged
`node` user, PostgreSQL and Redis as their own users.

| Path | Content |
| --- | --- |
| `/data/postgres` | PostgreSQL cluster (created on first start) |
| `/data/redis` | Redis append-only file |
| `/data/storage` | Built-in local storage (raw messages, attachments) |
| `/data/secrets/relaynest.env` | Generated master key, app key, internal token and database password |
| `/data/backups` | Archives written by `relaynest-backup` |
| `/data/tls` | Optional SMTP certificate (`privkey.pem`, `fullchain.pem`) |

| Port | Service |
| --- | --- |
| 3000 | Web app and `/api` (webhooks included) |
| 3100 | MCP server |
| 2587 / 2465 | SMTP gateway (STARTTLS / implicit TLS) |

The health check passes when the API is ready (database and Redis reachable), the web app answers
and the worker heartbeat is fresh. Helper commands: `relaynest-backup`, `relaynest-restore`
([Backup and recovery](./backup-recovery#all-in-one-image)).

```bash
docker build --target all-in-one -t relaynest .   # or: make aio-up
```

## Compose files (separate images)

| File | Use |
| --- | --- |
| `docker-compose.yml` | Complete stack, built from source: `docker compose up --build` |
| `docker-compose.override.yml` | Merged automatically for local use: Mailpit, a Caddy proxy serving `relaynest.localhost`, `mcp.relaynest.localhost` and `mail.relaynest.localhost`, PostgreSQL/Redis bound to `127.0.0.1`, private provider endpoints allowed |
| `docker-compose.prod.yml` | Production from published GHCR images: `docker compose -f docker-compose.prod.yml up -d` |
| `docker-compose.headless.yml` | The API, the worker, PostgreSQL and Redis, without the web interface, for a program that drives Relaynest through its API: `make headless-up` ([Without the web interface](./headless)) |
| `deploy/coolify/docker-compose.yml` | Coolify resource with generated passwords and domains |

## Services (separate images)

| Service | Image | Ports | Health check |
| --- | --- | --- | --- |
| `postgres` | `postgres:18-alpine` | internal | `pg_isready` |
| `redis` | `redis:8-alpine` (AOF, `noeviction`) | internal | `redis-cli ping` |
| `secrets` | `relaynest-api` | None | one-shot: generates `/secrets/relaynest.env` if missing |
| `api` | `relaynest-api` | internal 3333 | `GET /health/live` (readiness: `/health/ready`) |
| `worker` | `relaynest-api` (`node ace.js relaynest:worker`) | None | heartbeat file younger than 60 s |
| `web` | `relaynest-web` | 3000 | `GET /healthz` |
| `mcp` | `relaynest-mcp` | 3100 | `GET /health` |
| `smtp-gateway` | `relaynest-smtp-gateway` | 587 (container 2587), 465 (container 2465) | `GET :8025/health` |
| `stalwart` (profile `stalwart`) | `stalwartlabs/stalwart` | 993, 8443 | None |
| `mailpit` (override) | `axllent/mailpit` | 127.0.0.1:8025 | None |

The API is not published: browsers, providers and webhooks reach it through the web app's `/api`
proxy. PostgreSQL and Redis are never published by the production files.

## Volumes (separate images)

| Volume | Content | Back up |
| --- | --- | --- |
| `postgres-data` | Database | yes |
| `storage-data` | Built-in local storage (raw messages, attachments) | yes |
| `secrets` | `relaynest.env` with the master key, app key and internal token | **yes, securely** |
| `redis-data` | Queues and sessions (rebuildable) | optional |

## Building the separate images

The separate images run as the unprivileged `node` user and use `tini` as init. Build a single
target with:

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
