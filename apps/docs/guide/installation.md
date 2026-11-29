# Installation

Relaynest ships as Docker images. Pick the path that matches what you want to do.

## Try it locally

You need Docker with Compose and `make`.

```bash
git clone https://github.com/ndnci/relaynest.git && cd relaynest
make up        # or: docker compose up --build
```

Open <http://relaynest.localhost> and create the first account. The first account becomes the
**owner** of a new workspace; sign-up then closes.

| Service | Local URL |
| --- | --- |
| Web app | <http://relaynest.localhost> (also <http://localhost:3000>) |
| MCP server | <http://mcp.relaynest.localhost/mcp> |
| Mailpit (catches mail sent in development) | <http://mail.relaynest.localhost> |
| SMTP gateway | `localhost:587` and `localhost:465` |

::: tip `*.localhost` needs no setup
Every `*.localhost` name resolves to your own machine, so no hosts file change is needed. If port 80
is already taken, set `PROXY_PORT` in `.env`. Run `make` to list every shortcut.
:::

## Install on a server

Images are published to the GitHub Container Registry on every release:

| Image | Purpose |
| --- | --- |
| `ghcr.io/ndnci/relaynest-api` | API, and the background worker with `node ace.js relaynest:worker` |
| `ghcr.io/ndnci/relaynest-web` | Web interface |
| `ghcr.io/ndnci/relaynest-mcp` | MCP server (Streamable HTTP, or STDIO with `node dist/stdio.js`) |
| `ghcr.io/ndnci/relaynest-smtp-gateway` | SMTP submission gateway |

```bash
curl -O https://raw.githubusercontent.com/ndnci/relaynest/main/docker-compose.prod.yml
curl -o .env https://raw.githubusercontent.com/ndnci/relaynest/main/.env.example
# edit .env: PUBLIC_URL, POSTGRES_PASSWORD, SMTP_GATEWAY_PUBLIC_HOST
docker compose -f docker-compose.prod.yml up -d
```

Then put a TLS reverse proxy in front of the web app. The [production guide](../deploy/production)
covers Caddy, Nginx, Traefik and Coolify.

::: warning Back up the secrets volume
On first start Relaynest generates its master key, app key and internal token into the `secrets`
volume. Provider credentials are encrypted with that master key: without it they cannot be
decrypted. Back it up right away, see [Backup and recovery](../deploy/backup-recovery).
:::

## Develop Relaynest

```bash
corepack enable
pnpm install
make dev       # PostgreSQL, Redis and Mailpit in Docker, every app with hot reload
make check     # lint, type check and tests
```

To explore the interface without touching real data, seed a sandbox account with its own empty
workspace:

```bash
cd apps/api && node ace db:seed --files database/seeders/development_seeder.ts
```

It signs in as `dev@relaynest.localhost` with the password `relaynest-dev-password`.
