#!/bin/sh
# Development: PostgreSQL, Redis and Mailpit in Docker, applications on the host with hot reload.
set -eu
docker compose up -d postgres redis mailpit
pnpm install
pnpm turbo run build --filter=./packages/*
pnpm --filter @relaynest/api migrate
pnpm dev
