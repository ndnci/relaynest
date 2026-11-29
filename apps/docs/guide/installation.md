# Installation

Relaynest ships as Docker images. Most people should start with the **all-in-one image**: one
container, one volume, nothing else to install.

| Path | For | What runs |
| --- | --- | --- |
| [All-in-one image](#all-in-one-image-recommended) **(recommended)** | Personal use, small teams, Coolify, a first install | One container with every service plus PostgreSQL and Redis |
| [Separate images](#separate-images-advanced) | Managed databases, replicas, fine-grained operations | One container per service, your own PostgreSQL and Redis |
| [From source](#try-it-from-source) | Trying changes, contributing | The full stack built locally with Docker Compose |

## All-in-one image (recommended)

```bash
docker run -d --name relaynest --restart unless-stopped \
  -p 3000:3000 -p 3100:3100 -p 587:2587 -p 465:2465 \
  -e PUBLIC_URL=https://relaynest.example.com \
  -v relaynest-data:/data \
  ghcr.io/ndnci/relaynest:latest
```

Open the web app (port `3000`, behind your HTTPS reverse proxy) and create the first account. The
first account becomes the **owner** of a new workspace; sign-up then closes. To try it on your own
machine, use `-e PUBLIC_URL=http://localhost:3000` and open <http://localhost:3000>.

| Port | Service |
| --- | --- |
| `3000` | Web app, REST API (`/api`) and provider webhooks |
| `3100` | MCP server (`/mcp`), optional |
| `2587` / `2465` | SMTP gateway (STARTTLS / implicit TLS), optional, usually published as 587 / 465 |

Everything lives in the `/data` volume: database, Redis, stored messages, generated secrets and
backups. PostgreSQL and Redis listen on the container's loopback interface only.

The most useful settings (all optional except `PUBLIC_URL` in production):

| Variable | Default | |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:3000` | Public URL of the web app; webhooks are `<PUBLIC_URL>/api/webhooks/...` |
| `MCP_PUBLIC_URL` | `http://localhost:3100/mcp` | MCP endpoint shown in the interface |
| `SMTP_GATEWAY_PUBLIC_HOST` / `SMTP_GATEWAY_PUBLIC_PORT` | `localhost` / `587` | SMTP settings shown to users |
| `SIGNUP_MODE` | `closed` | See [Configuration](../reference/configuration) |

Database, Redis and internal URLs are managed by the image and cannot be pointed elsewhere: if you
want external databases, use the [separate images](#separate-images-advanced). Every other
variable from the [configuration reference](../reference/configuration) works as usual.

::: warning Back up `/data`
On first start Relaynest generates its master key into `/data/secrets/relaynest.env`. Provider
credentials are encrypted with that key: without it they cannot be decrypted. Run
`docker exec relaynest relaynest-backup` and copy the archive off the server, see
[Backup and recovery](../deploy/backup-recovery#all-in-one-image).
:::

**Coolify:** create a *Docker Image* resource with `ghcr.io/ndnci/relaynest:latest`, see
[Production deployment](../deploy/production#coolify).

## Separate images (advanced)

Each service also ships as its own image, published on every release:

| Image | Purpose |
| --- | --- |
| `ghcr.io/ndnci/relaynest-api` | API, and the background worker with `node ace.js relaynest:worker` |
| `ghcr.io/ndnci/relaynest-web` | Web interface |
| `ghcr.io/ndnci/relaynest-mcp` | MCP server (Streamable HTTP, or STDIO with `node dist/stdio.js`) |
| `ghcr.io/ndnci/relaynest-smtp-gateway` | SMTP submission gateway |

Choose them when you want managed PostgreSQL or Redis, several workers or API replicas, or to
restart and update services independently. You run PostgreSQL 18 and Redis yourself (the compose
file includes them):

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
volume. Back it up right away, see [Backup and recovery](../deploy/backup-recovery).
:::

## Try it from source

You need Docker with Compose and `make`.

```bash
git clone https://github.com/ndnci/relaynest.git && cd relaynest
make up        # or: docker compose up --build
```

Open <http://relaynest.localhost> and create the first account.

| Service | Local URL |
| --- | --- |
| Web app | <http://relaynest.localhost> (also <http://localhost:3000>) |
| MCP server | <http://mcp.relaynest.localhost/mcp> |
| Mailpit (catches mail sent in development) | <http://mail.relaynest.localhost> |
| SMTP gateway | `localhost:587` and `localhost:465` |

::: tip `*.localhost` needs no setup
Every `*.localhost` name resolves to your own machine, so no hosts file change is needed. If port 80
is already taken, set `PROXY_PORT` in `.env`. Run `make` to list every shortcut; `make aio-up`
builds and runs the all-in-one image instead.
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
