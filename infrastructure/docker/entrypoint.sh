#!/bin/sh
# Loads generated instance secrets (if not provided through the environment),
# optionally runs migrations and creates the first account without the web
# interface (RELAYNEST_BOOTSTRAP_EMAIL), then executes the container command.
set -e
SECRETS_FILE="${RELAYNEST_SECRETS_FILE:-/secrets/relaynest.env}"
if [ -f "$SECRETS_FILE" ]; then
  while IFS='=' read -r key value; do
    case "$key" in ''|'#'*) continue ;; esac
    eval "current=\${$key:-}"
    if [ -z "$current" ]; then export "$key=$value"; fi
  done < "$SECRETS_FILE"
fi
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  node ace.js migration:run --force
  if [ -n "${RELAYNEST_BOOTSTRAP_EMAIL:-}" ]; then
    node ace.js relaynest:bootstrap
  fi
fi
exec "$@"
