#!/bin/sh
# Prints fresh secrets to paste into .env (alternative to the auto-generating `secrets` service).
set -eu
echo "RELAYNEST_MASTER_KEY=$(openssl rand -base64 32)"
echo "APP_KEY=$(openssl rand -hex 32)"
echo "INTERNAL_API_TOKEN=$(openssl rand -hex 32)"
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
