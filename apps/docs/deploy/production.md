# Production deployment

Relaynest runs on any Docker host. It does not require Coolify or any specific platform.

Two ways to deploy, see [Installation](../guide/installation) for the comparison:

* **All-in-one image** (`ghcr.io/ndnci/relaynest`), recommended: one container with every service,
  PostgreSQL and Redis, one `/data` volume.
* **Separate images** (`ghcr.io/ndnci/relaynest-*`), advanced: one container per service with
  `docker-compose.prod.yml`, for managed databases, replicas and independent updates.

## Checklist: all-in-one image

1. A server with Docker (2 vCPU / 2 GB RAM is enough to start).
2. A domain for the web app (e.g. `relaynest.example.com`), optionally one for MCP and the SMTP
   gateway.
3. Start the container:
   ```bash
   docker run -d --name relaynest --restart unless-stopped \
     -p 127.0.0.1:3000:3000 -p 127.0.0.1:3100:3100 -p 587:2587 -p 465:2465 \
     -e PUBLIC_URL=https://relaynest.example.com \
     -e MCP_PUBLIC_URL=https://mcp.example.com/mcp \
     -e SMTP_GATEWAY_PUBLIC_HOST=smtp.example.com \
     -v relaynest-data:/data \
     ghcr.io/ndnci/relaynest:latest
   ```
4. A TLS-terminating [reverse proxy](#reverse-proxies) in front of `127.0.0.1:3000` (web) and
   `127.0.0.1:3100` (MCP).
5. If you use the SMTP gateway: put a real certificate in `/data/tls` (see [below](#smtp-gateway-tls)).
6. Open `https://relaynest.example.com` and create the owner account.
7. Back up: `docker exec relaynest relaynest-backup`, then copy the archive off the server
   ([details](./backup-recovery#all-in-one-image)).

## Checklist: separate images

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

### All-in-one image (recommended)

1. <UiPath :items="['Projects','New resource','Docker Image']" /> and enter
   `ghcr.io/ndnci/relaynest:latest`.
2. Set *Ports Exposes* to `3000` and the domain to `https://relaynest.example.com`. To serve MCP
   too, add `https://mcp.example.com:3100` to the domains (Coolify routes that domain to port 3100).
3. Add a persistent volume mounted at `/data`.
4. Add the environment variables `PUBLIC_URL=https://relaynest.example.com` and, if used,
   `MCP_PUBLIC_URL=https://mcp.example.com/mcp` and `SMTP_GATEWAY_PUBLIC_HOST`.
5. If you use the SMTP gateway, add the port mappings `587:2587` and `465:2465`.
6. Deploy. Coolify waits for the image's health check (first start takes about a minute).

### Separate images

1. <UiPath :items="['Projects','New resource','Docker Compose Empty']" />.
2. Paste [`deploy/coolify/docker-compose.yml`](../deploy/coolify/docker-compose.yml).
3. Set the domain of `web` (`https://relaynest.example.com`) and optionally `mcp`. Coolify fills
   `SERVICE_FQDN_*` and `SERVICE_PASSWORD_POSTGRES`.
4. Set `SMTP_GATEWAY_PUBLIC_HOST` if you use the SMTP gateway and open ports 587/465.
5. Deploy. Back up the `secrets` volume from Coolify's storage view.

## SMTP gateway TLS

Clients need a certificate valid for `SMTP_GATEWAY_PUBLIC_HOST`.

**All-in-one image:** copy `privkey.pem` and `fullchain.pem` into `/data/tls/` (for example
`docker cp`), then `docker restart relaynest`. They are picked up automatically.

**Separate images:** put the PEM files in
`SMTP_TLS_DIR` (default `./infrastructure/docker/tls`) and set:

```env
SMTP_TLS_KEY_PATH=/tls/privkey.pem
SMTP_TLS_CERT_PATH=/tls/fullchain.pem
```

You can reuse a Let's Encrypt certificate issued by your reverse proxy (copy or bind-mount it and
restart `smtp-gateway` after renewals).

## Updating

**All-in-one image:**

```bash
docker pull ghcr.io/ndnci/relaynest:latest
docker rm -f relaynest && docker run ...   # same command as the first start
```

Migrations run automatically on start. The image pins a PostgreSQL major version (18); a future
change of major version will be announced in the changelog with a backup-and-restore procedure.

**Separate images:**

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Migrations run automatically when the `api` container starts. Pin `RELAYNEST_VERSION` to a release
(`1.0.0`) for reproducible deployments.

## Scaling notes

The all-in-one image runs one instance of everything and is not meant to be replicated: move to the
separate images when you need more (restore a `relaynest-backup` archive into them, see
[Backup and recovery](./backup-recovery#moving-between-the-all-in-one-and-separate-images)).

The API and web containers are stateless and can be replicated. Several workers can run in
parallel (jobs are idempotent and SQS visibility timeouts prevent double processing). Run a single
SMTP gateway per IP or accept per-instance rate-limit counters.
