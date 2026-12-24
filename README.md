<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.png">
    <img src="docs/assets/logo-light.png" alt="Relaynest" width="320">
  </picture>
</p>

<p align="center"><strong>Open-source, self-hostable, provider-agnostic email infrastructure control plane.</strong></p>

<p align="center">
  <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/presentation.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/presentation.png" alt="Relaynest in light and dark mode" width="100%"></a>
</p>

Relaynest manages email domains, identities, aliases, mailboxes, SMTP credentials, incoming
messages, storage and email providers from one interface — and exposes them to AI agents through
an MCP server. It is not a mailbox host: it orchestrates the providers you choose (Amazon SES,
Resend, Mailgun, Postmark, Brevo, Cloudflare, any SMTP server) and stores your mail where you
decide (local disk, Amazon S3, Cloudflare R2, any S3-compatible service).

```
           ┌──────────── web (Next.js) ─────────────┐   ┌── AI agents ──┐   ┌── SMTP clients ──┐
           │  dashboard · inbox · DNS · providers   │   │  MCP (stdio / │   │  SMTP gateway    │
           └──────────────── /api proxy ────────────┘   │  Streamable   │   │  587 / 465       │
                                │                       │  HTTP)        │   └────────┬─────────┘
                                ▼                       └──────┬────────┘            │
                  ┌───────── API (AdonisJS) ─────────┐◄────────┘◄───────────────────┘
                  │ business logic · authorization   │
                  │ provider adapters · audit        │──► PostgreSQL (metadata)
                  └───────┬──────────────────┬───────┘──► Object storage (raw MIME, attachments)
                          │ BullMQ (Redis)   │
                  ┌───────▼────── worker ────▼───────┐
                  │ inbound pipeline · delivery ·    │──► Email / DNS / storage / mailbox providers
                  │ DNS checks · retention · SQS     │
                  └──────────────────────────────────┘
```

## Screenshots

Real screens of a fresh instance with fictional data, taken in English by GitHub Actions. They
follow your GitHub theme (light or dark). Click one to open it full size.

<table>
  <tr>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/identities-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/identities-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/identities-light.png" alt="Email identities"></picture></a><p align="center"><sub><b>Email identities</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/identities-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/identities-dark.png">dark</a></sub></p></td>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/domain-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/domain-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/domain-light.png" alt="Domain DNS records"></picture></a><p align="center"><sub><b>Domain DNS records</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/domain-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/domain-dark.png">dark</a></sub></p></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/providers-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/providers-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/providers-light.png" alt="Providers"></picture></a><p align="center"><sub><b>Providers</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/providers-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/providers-dark.png">dark</a></sub></p></td>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/smtp-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/smtp-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/smtp-light.png" alt="SMTP credentials"></picture></a><p align="center"><sub><b>SMTP credentials</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/smtp-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/smtp-dark.png">dark</a></sub></p></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/quick-actions-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/quick-actions-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/quick-actions-light.png" alt="Quick actions"></picture></a><p align="center"><sub><b>Quick actions</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/quick-actions-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/quick-actions-dark.png">dark</a></sub></p></td>
    <td width="50%"><a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/overview-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/overview-dark.png"><img src="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/overview-light.png" alt="Overview"></picture></a><p align="center"><sub><b>Overview</b> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/overview-light.png">light</a> · <a href="https://raw.githubusercontent.com/ndnci/relaynest/screenshots/current/overview-dark.png">dark</a></sub></p></td>
  </tr>
</table>

## Highlights

- **Provider independence** — email, storage, DNS and mailbox providers are separate, swappable
  adapters with declared capabilities. Unsupported features are shown as unsupported, never faked.
- **Safe domain onboarding** — public DNS diagnostics (MX, SPF, DKIM, DMARC, nameservers),
  detection of existing mail services (Google Workspace, Microsoft 365, Zoho…), random dedicated
  subdomain suggestions, SPF merging (never two SPF records), dry-run DNS automation that never
  overwrites existing records.
- **Identities ≠ mailboxes** — virtual identities (send/receive/send-only/receive-only) routed to
  mailboxes, aliases, routing rules, catch-all disabled by default.
- **SMTP credentials** — per-identity Relaynest SMTP gateway accounts (any provider) or native
  provider credentials (Amazon SES: dedicated IAM user restricted with `ses:FromAddress`).
- **Durable inbound pipeline** — every message is persisted (or durably buffered in S3/SQS for
  SES) before the provider is acknowledged, then parsed, routed and stored asynchronously with
  retries, deduplication and dead letters.
- **Real IMAP only when real** — optional Stalwart integration provisions genuine mailboxes and
  IMAP credentials; Relaynest never invents IMAP credentials for SES-only identities.
- **MCP server** — 28 tools over STDIO and Streamable HTTP, scoped tokens restricted to identities
  and mailboxes, every tool call audited.
- **Security** — Argon2id, AES-256-GCM envelope encryption with an environment master key, RBAC +
  scopes shared by REST, MCP and SMTP, CSRF, strict CORS, SSRF guard, webhook signature
  verification, sanitized HTML in a sandboxed iframe, audit logs.
- **i18n** — `next-intl` and `@adonisjs/i18n`; English ships today, other locales are message files.

## Quick start

One container, one volume — every service plus PostgreSQL and Redis:

```bash
docker run -d --name relaynest --restart unless-stopped \
  -p 3000:3000 -p 3100:3100 -p 587:2587 -p 465:2465 \
  -e PUBLIC_URL=http://localhost:3000 \
  -v relaynest-data:/data \
  ghcr.io/ndnci/relaynest:latest
```

Open <http://localhost:3000> and create the first account (it becomes the workspace owner). In
production set `PUBLIC_URL` to your HTTPS domain and put a reverse proxy in front of port 3000.
The master key is generated into `/data` on first start — **back it up** with
`docker exec relaynest relaynest-backup` (see [Backup and recovery](https://ndnci.github.io/relaynest/deploy/backup-recovery)).

**Coolify:** create a *Docker Image* resource with `ghcr.io/ndnci/relaynest:latest`, expose port
3000, mount a volume at `/data` and set `PUBLIC_URL`
([guide](https://ndnci.github.io/relaynest/deploy/production#coolify)).

### Run from source

```bash
git clone https://github.com/ndnci/relaynest.git && cd relaynest
make up        # or: docker compose up --build
```

Open <http://relaynest.localhost> and create the first account.

Local URLs (`*.localhost` always resolves to your machine, no hosts file needed):

| Service | URL |
| --- | --- |
| Web app | <http://relaynest.localhost> (also <http://localhost:3000>) |
| MCP | <http://mcp.relaynest.localhost/mcp> (also `:3100`) |
| Mailpit (development only, catches mail sent to `mailpit:1025`) | <http://mail.relaynest.localhost> |
| SMTP gateway | `localhost:587` / `:465` |

Port 80 already taken? Set `PROXY_PORT` in `.env`. Other port conflicts (`5432`, `6379`, `587`…)
are configurable there too. Run `make` to list every shortcut (`make down`, `make logs s=api`,
`make ps`, tests, backups…).

### Advanced: separate images

For managed PostgreSQL/Redis, replicas or independent updates, every service also ships as its own
image (GitHub Container Registry, `linux/amd64` and `linux/arm64`):

| Image | Purpose |
| --- | --- |
| `ghcr.io/ndnci/relaynest` | All-in-one image used in the quick start |
| `ghcr.io/ndnci/relaynest-api` | API (and background worker with `node ace.js relaynest:worker`) |
| `ghcr.io/ndnci/relaynest-web` | Web interface |
| `ghcr.io/ndnci/relaynest-mcp` | MCP server (Streamable HTTP, or STDIO with `node dist/stdio.js`) |
| `ghcr.io/ndnci/relaynest-smtp-gateway` | SMTP submission gateway |

```bash
curl -O https://raw.githubusercontent.com/ndnci/relaynest/main/docker-compose.prod.yml
curl -o .env https://raw.githubusercontent.com/ndnci/relaynest/main/.env.example
# edit .env: PUBLIC_URL, POSTGRES_PASSWORD, SMTP_GATEWAY_PUBLIC_HOST…
docker compose -f docker-compose.prod.yml up -d
```

**Coolify with separate images:** create a *Docker Compose* resource and paste
[`deploy/coolify/docker-compose.yml`](deploy/coolify/docker-compose.yml) — Coolify generates the
database password and HTTPS domains. Details in [Production deployment](https://ndnci.github.io/relaynest/deploy/production).

### Without the web interface

For a program that drives Relaynest through its API alone, `make headless-up`
(`docker-compose.headless.yml`) starts only the API, the worker, PostgreSQL and Redis. The first
account and an API token are created at start, from files, without the web interface
(`node ace.js relaynest:bootstrap`). Measured memory: about 300 MiB at rest and 580 MiB at the
peak of a small load (252 API calls and 50 messages sent in 3.5 seconds); details in
[Without the web interface](https://ndnci.github.io/relaynest/deploy/headless).

## Documentation

The full documentation lives at **<https://ndnci.github.io/relaynest/>** (sources in [`apps/docs`](apps/docs), run `make docs`
to preview it locally).

| Topic | |
| --- | --- |
| [Quick start](https://ndnci.github.io/relaynest/guide/quick-start) | From a fresh instance to an address that sends and receives |
| [Quick actions](https://ndnci.github.io/relaynest/guide/quick-actions) | Guided step-by-step flows in the app |
| [Providers](https://ndnci.github.io/relaynest/guide/providers) | Capabilities and exact limitations of every provider |
| [Domains and DNS](https://ndnci.github.io/relaynest/guide/domains) | Diagnostics, required records, SPF merging, DNS providers |
| [Email addresses](https://ndnci.github.io/relaynest/guide/addresses) | Identities, aliases, routing rules and catch-all |
| [SMTP](https://ndnci.github.io/relaynest/guide/smtp) | SMTP gateway and native credentials |
| [Mailboxes and IMAP](https://ndnci.github.io/relaynest/guide/mailboxes) | Stalwart and generic IMAP integrations |
| [MCP](https://ndnci.github.io/relaynest/guide/mcp) | Tools, scopes, STDIO and HTTP configuration |
| [Amazon SES](https://ndnci.github.io/relaynest/guide/aws-ses) | Step-by-step sending and receiving with SES, IAM policies |
| [Production deployment](https://ndnci.github.io/relaynest/deploy/production) | VPS, reverse proxies (Caddy, Traefik, Nginx), Coolify |
| [Backup and recovery](https://ndnci.github.io/relaynest/deploy/backup-recovery) | Database, storage and master key |
| [Configuration](https://ndnci.github.io/relaynest/reference/configuration) | Every environment variable |
| [Architecture](https://ndnci.github.io/relaynest/reference/architecture) | Components, data model, pipelines, design decisions |
| [Troubleshooting](https://ndnci.github.io/relaynest/reference/troubleshooting) | Common problems |
| [Security](SECURITY.md) | Security model and vulnerability reporting |

## Development

```bash
corepack enable
pnpm install
pnpm dev:infra        # PostgreSQL, Redis and Mailpit in Docker, apps with hot reload
pnpm lint && pnpm typecheck && pnpm test
pnpm test:e2e         # against a running stack (see e2e/)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).

## Sponsor

[GitHub Sponsors](https://github.com/sponsors/ndnci): give once or every month to NDNCI, the
organization that makes Relaynest.

## License

[MIT](LICENSE)
