# Production deployment

Relaynest runs on any Docker host. It does not require Coolify or any specific platform.

## Checklist

1. A server with Docker (2 vCPU / 2 GB RAM is enough to start).
2. A domain for the web app (e.g. `relaynest.example.com`) and optionally one for MCP
   (`mcp.example.com`) and the SMTP gateway (`smtp.example.com`).
3. `.env` from `.env.example` with at least `PUBLIC_URL=https://relaynest.example.com`, a strong
   `POSTGRES_PASSWORD` (`pnpm secrets` or `infrastructure/scripts/generate-secrets.sh` prints one),
   `SMTP_GATEWAY_PUBLIC_HOST` and `MCP_PUBLIC_URL`.
4. `docker compose -f docker-compose.prod.yml up -d`.
5. A TLS-terminating reverse proxy in front of `127.0.0.1:3000` (web) and `127.0.0.1:3100` (MCP).
6. If you use the SMTP gateway: open 587/465 and mount a real certificate (see below).
7. Back up the `secrets` volume now, then schedule `infrastructure/scripts/db-backup.sh`.
8. Open `https://relaynest.example.com`, create the owner account. Sign-up then closes
   (`SIGNUP_MODE=closed`); add users from <UiPath :items="['Settings','Members']" />.

Webhook providers must reach `https://relaynest.example.com/api/webhooks/...`.

## Reverse proxies

### Caddy

```caddy
relaynest.example.com {
  reverse_proxy 127.0.0.1:3000
}
mcp.example.com {
  reverse_proxy 127.0.0.1:3100
}
```

### Nginx

```nginx
server {
  listen 443 ssl http2;
  server_name relaynest.example.com;
  # ssl_certificate ...; ssl_certificate_key ...;
  client_max_body_size 60m;               # inbound webhooks carry full messages
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
server {
  listen 443 ssl http2;
  server_name mcp.example.com;
  location / {
    proxy_pass http://127.0.0.1:3100;
    proxy_buffering off;                  # Streamable HTTP
    proxy_set_header Host $host;
  }
}
```

### Traefik (labels on `web`)

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.relaynest.rule=Host(`relaynest.example.com`)
  - traefik.http.routers.relaynest.entrypoints=websecure
  - traefik.http.routers.relaynest.tls.certresolver=letsencrypt
  - traefik.http.services.relaynest.loadbalancer.server.port=3000
```

When Traefik/Caddy run in Docker, attach them to the `relaynest_public` network and remove the
`ports` of `web` and `mcp`.

## Coolify

1. <UiPath :items="['Projects','New resource','Docker Compose Empty']" />.
2. Paste [`deploy/coolify/docker-compose.yml`](../deploy/coolify/docker-compose.yml).
3. Set the domain of `web` (`https://relaynest.example.com`) and optionally `mcp`. Coolify fills
   `SERVICE_FQDN_*` and `SERVICE_PASSWORD_POSTGRES`.
4. Set `SMTP_GATEWAY_PUBLIC_HOST` if you use the SMTP gateway and open ports 587/465.
5. Deploy. Back up the `secrets` volume from Coolify's storage view.

## SMTP gateway TLS

Clients need a certificate valid for `SMTP_GATEWAY_PUBLIC_HOST`. Put the PEM files in
`SMTP_TLS_DIR` (default `./infrastructure/docker/tls`) and set:

```env
SMTP_TLS_KEY_PATH=/tls/privkey.pem
SMTP_TLS_CERT_PATH=/tls/fullchain.pem
```

You can reuse a Let's Encrypt certificate issued by your reverse proxy (copy or bind-mount it and
restart `smtp-gateway` after renewals).

## Updating

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Migrations run automatically when the `api` container starts. Pin `RELAYNEST_VERSION` to a release
(`1.0.0`) for reproducible deployments.

## Scaling notes

The API and web containers are stateless and can be replicated. Several workers can run in
parallel (jobs are idempotent and SQS visibility timeouts prevent double processing). Run a single
SMTP gateway per IP or accept per-instance rate-limit counters.
