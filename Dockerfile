# syntax=docker/dockerfile:1.7
# Multi-target image build for Relaynest.
#   docker build --target api .           → API + worker (same image)
#   docker build --target web .           → Next.js web app
#   docker build --target mcp .           → MCP server
#   docker build --target smtp-gateway .  → SMTP submission gateway

ARG NODE_VERSION=24.12.0

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends ca-certificates python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
COPY e2e/package.json ./e2e/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=./packages/* --filter=@relaynest/mcp --filter=@relaynest/smtp-gateway \
 && cd apps/api && node ace build \
 && cd ../web && pnpm next build
RUN pnpm --filter @relaynest/api deploy --prod --legacy /out/api \
 && pnpm --filter @relaynest/mcp deploy --prod --legacy /out/mcp \
 && pnpm --filter @relaynest/smtp-gateway deploy --prod --legacy /out/smtp-gateway

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production TZ=UTC
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates tini && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage /secrets && chown -R node:node /data /secrets
WORKDIR /app

FROM runtime AS api
COPY --from=build --chown=node:node /out/api/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/build ./
COPY --chown=node:node infrastructure/docker/entrypoint.sh /usr/local/bin/relaynest-entrypoint
USER node
ENV HOST=0.0.0.0 PORT=3333 STORAGE_LOCAL_DIR=/data/storage LOG_LEVEL=info SESSION_DRIVER=redis LIMITER_STORE=redis
EXPOSE 3333
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD node -e "fetch('http://127.0.0.1:3333/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--", "relaynest-entrypoint"]
CMD ["node", "bin/server.js"]

FROM runtime AS web
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
ENV HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["node", "apps/web/server.js"]

FROM runtime AS mcp
COPY --from=build --chown=node:node /out/mcp ./
USER node
ENV MCP_PORT=3100
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 CMD node -e "fetch('http://127.0.0.1:3100/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/http.js"]

FROM runtime AS smtp-gateway
COPY --from=build --chown=node:node /out/smtp-gateway ./
COPY --chown=node:node infrastructure/docker/entrypoint.sh /usr/local/bin/relaynest-entrypoint
USER node
ENV SMTP_SUBMISSION_PORT=2587 SMTP_TLS_PORT=2465 SMTP_HEALTH_PORT=8025
EXPOSE 2587 2465 8025
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 CMD node -e "fetch('http://127.0.0.1:8025/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--", "relaynest-entrypoint"]
CMD ["node", "dist/index.js"]
