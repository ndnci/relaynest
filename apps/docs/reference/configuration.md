# Configuration

With Docker Compose, set variables in `.env` (see [`.env.example`](https://github.com/ndnci/relaynest/blob/main/.env.example)). The API and
worker read the variables below; the web, MCP and SMTP gateway containers have their own short lists.

## API and worker

| Variable | Default (compose) | Description |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:3000` | Public URL of the web app. Webhooks are `<PUBLIC_URL>/api/webhooks/...`. Must be HTTPS in production. |
| `RELAYNEST_MASTER_KEY` | generated | 32-byte key (base64 or 64 hex chars) for envelope encryption of secrets. Never stored in the database. **Back it up.** |
| `RELAYNEST_MASTER_KEY_ID` | `primary` | Identifier stored with each encrypted secret. Change it when rotating. |
| `RELAYNEST_PREVIOUS_MASTER_KEYS` | None | `id:key,id2:key2` keys still accepted for decryption during rotation. |
| `APP_KEY` | generated | AdonisJS application key (cookies/sessions). |
| `INTERNAL_API_TOKEN` | generated | Shared secret between the SMTP gateway and the API internal endpoints. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_DATABASE`, `DB_SSL` | compose values | PostgreSQL connection. |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` | compose values | Redis (sessions, rate limits, BullMQ). |
| `SESSION_DRIVER` | `redis` | `redis`, `cookie` or `memory`. |
| `LIMITER_STORE` | `redis` | `redis` or `memory`. |
| `STORAGE_LOCAL_DIR` | `/data/storage` | Built-in local storage directory. |
| `ALLOW_PRIVATE_NETWORK_TARGETS` | `false` | Allow provider endpoints on private/loopback networks (SSRF guard). |
| `SSRF_ALLOWED_HOSTS` | None | Comma-separated hostnames always allowed (e.g. `minio,stalwart`). |
| `DOCS_URL` | public site | Documentation the AI assistant links to. Point it to your own copy if you host one. |
| `MAX_MESSAGE_BYTES` | `26214400` | Maximum message size (25 MiB). |
| `SMTP_GATEWAY_PUBLIC_HOST`, `SMTP_GATEWAY_PUBLIC_PORT` | `localhost`, `587` | Shown to users for gateway credentials. |
| `SMTP_GATEWAY_INTERNAL_URL` | `smtp://smtp-gateway:2587` | Used for SMTP login tests and health checks. |
| `MCP_PUBLIC_URL`, `MCP_INTERNAL_URL` | None | Displayed MCP endpoint and internal health probe. |
| `SIGNUP_MODE` | `closed` | `closed`: only the first account signs up, others are added by admins. `open`: self-service. |
| `CORS_ORIGINS` | None | Extra browser origins allowed to call the API directly (the web app does not need it). |
| `TRUST_PROXY` | `true` | Trust `X-Forwarded-*` headers from the reverse proxy. |
| `DNS_RESOLVERS` | `1.1.1.1,8.8.8.8` | Public resolvers for diagnostics. |
| `LOG_LEVEL` | `info` | `fatal`…`trace`. Secrets, tokens and message bodies are redacted. |
| `RUN_MIGRATIONS` | `true` (api) | Run database migrations on container start. |
| `RELAYNEST_BOOTSTRAP_EMAIL` | None (`owner@relaynest.localhost` in `docker-compose.headless.yml`) | When set, the API container creates the first account with this email after the migrations, without the web interface ([Without the web interface](../deploy/headless)). Nothing changes when it exists already. |
| `RELAYNEST_BOOTSTRAP_PASSWORD_FILE` | None (`/bootstrap/password`) | File holding that account's password (12 characters or more). When the file is absent, a generated password is written there, readable by its owner only. An existing password is never rewritten. |
| `RELAYNEST_BOOTSTRAP_TOKEN_FILE` | None (`/bootstrap/token`) | File holding an API token (`rn_` followed by 10 and 40 letters or digits, separated by `_`) to accept for that account, with every scope. When the file is absent or empty, a generated token is written there. |
| `RELAYNEST_BOOTSTRAP_WORKSPACE` | `Default` | Name of the workspace created with the first account. |

## Web

| Variable | Description |
| --- | --- |
| `API_INTERNAL_URL` | URL of the API inside the network (`http://api:3333`). The web app proxies `/api/*` to it (except `/api/internal`). |
| `NEXT_PUBLIC_DOCS_URL` | Documentation linked from the app (help icons, menu). Defaults to the public site; set it at build time to point to your own copy. |

## MCP

| Variable | Description |
| --- | --- |
| `API_INTERNAL_URL` | API URL (HTTP transport). |
| `MCP_PORT` | Listening port (3100). |
| `MCP_ALLOWED_ORIGINS` | Browser origins allowed (DNS-rebinding protection). Non-browser clients send no `Origin`. |
| `RELAYNEST_API_URL`, `RELAYNEST_API_TOKEN` | STDIO transport: API URL and MCP token. |

## SMTP gateway

| Variable | Default | Description |
| --- | --- | --- |
| `API_INTERNAL_URL` | `http://api:3333` | API URL. |
| `INTERNAL_API_TOKEN` | from secrets | Shared internal token. |
| `SMTP_HOSTNAME` | `localhost` | Name announced in the SMTP greeting. |
| `SMTP_SUBMISSION_PORT` / `SMTP_TLS_PORT` / `SMTP_HEALTH_PORT` | `2587` / `2465` / `8025` | Container ports (compose maps 587/465). |
| `SMTP_TLS_KEY_PATH`, `SMTP_TLS_CERT_PATH` | None | PEM key and certificate (e.g. `/tls/privkey.pem`). Without them a built-in self-signed certificate is used. |
| `SMTP_ALLOW_INSECURE_AUTH` | `false` | Allow AUTH without TLS (local testing only). |
| `MAX_MESSAGE_BYTES` | 25 MiB | Size limit (also advertised with `SIZE`). |
| `SMTP_MAX_RECIPIENTS` | `100` | Recipients per message. |
| `SMTP_MAX_CONNECTIONS_PER_IP` | `20` | Concurrent connections per client IP. |
| `SMTP_MAX_AUTH_FAILURES_PER_IP`, `SMTP_AUTH_FAILURE_WINDOW_MS` | `10`, 15 min | Brute-force lockout. |
| `SMTP_SOCKET_TIMEOUT_MS` | `120000` | Idle socket timeout. |

## Compose-only

`WEB_PORT`, `MCP_PORT`, `SMTP_SUBMISSION_PORT`, `SMTP_TLS_PORT`, `SMTP_TLS_DIR`,
`POSTGRES_USER/PASSWORD/DB`, `RELAYNEST_IMAGE_REGISTRY`, `RELAYNEST_VERSION`, and for the
development override `POSTGRES_DEV_PORT`, `REDIS_DEV_PORT`.
