# Shared environment of the all-in-one image, sourced by every service script.
# Values set on the container (docker run -e / Coolify) always win.
set -a
SECRETS_FILE="${RELAYNEST_SECRETS_FILE:-/data/secrets/relaynest.env}"
if [ -f "$SECRETS_FILE" ]; then
  while IFS='=' read -r key value; do
    case "$key" in ''|'#'*) continue ;; esac
    eval "current=\${$key:-}"
    [ -n "$current" ] || eval "$key=\$value"
  done < "$SECRETS_FILE"
fi
: "${NODE_ENV:=production}" "${TZ:=UTC}" "${LOG_LEVEL:=info}"
: "${PUBLIC_URL:=http://localhost:3000}"
: "${MCP_PUBLIC_URL:=http://localhost:3100/mcp}"
: "${SMTP_GATEWAY_PUBLIC_HOST:=localhost}" "${SMTP_GATEWAY_PUBLIC_PORT:=587}"
: "${SIGNUP_MODE:=closed}" "${DNS_RESOLVERS:=1.1.1.1,8.8.8.8}" "${TRUST_PROXY:=true}"
# Internal wiring: everything below talks over the loopback interface only.
HOST=127.0.0.1 PORT=3333
APP_URL=http://127.0.0.1:3333
API_INTERNAL_URL=http://127.0.0.1:3333
MCP_INTERNAL_URL=http://127.0.0.1:3100
SMTP_GATEWAY_INTERNAL_URL=smtp://127.0.0.1:2587
DB_HOST=127.0.0.1 DB_PORT=5432
: "${DB_USER:=relaynest}" "${DB_DATABASE:=relaynest}"
REDIS_HOST=127.0.0.1 REDIS_PORT=6379
SESSION_DRIVER=redis LIMITER_STORE=redis
STORAGE_LOCAL_DIR=/data/storage
PGDATA=/data/postgres
set +a
