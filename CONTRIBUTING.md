# Contributing to Relaynest

Thanks for helping! Please read [AGENTS.md](AGENTS.md) first — its rules apply to humans and AI
agents alike (English everywhere, small commits, no attribution trailers, i18n through the standard
libraries, architecture guard-rails).

## Setup

```bash
corepack enable
pnpm install
make infra                                      # PostgreSQL, Redis, Mailpit on localhost-only ports
pnpm turbo run build --filter=./packages/*
cp apps/api/.env.example apps/api/.env          # fill RELAYNEST_MASTER_KEY, APP_KEY, INTERNAL_API_TOKEN (pnpm secrets)
pnpm --filter @relaynest/api migrate
pnpm dev
```

Web: <http://localhost:3000>, API: <http://localhost:3333>, Mailpit: <http://localhost:8025>.
Run `make` to list every shortcut (stack, tests, lint, backups).
Run the worker with `pnpm --filter @relaynest/api worker`.

## Tests

| Command | Scope |
| --- | --- |
| `pnpm test` | Unit tests (core, providers, SMTP gateway, MCP) |
| `cd apps/api && cp .env.test.example .env.test && node ace test` | API integration & security tests (PostgreSQL + Redis) |
| `pnpm test:e2e` | Workflow e2e against a running stack (`E2E_*` variables, see `e2e/full-flow.e2e.ts`) |
| `pnpm test:ui` | Playwright UI tests against a running stack |

Before opening a pull request: `pnpm lint && pnpm typecheck && pnpm test`.

## Translations

The UI and the API error messages ship in 18 languages. The translations were written with an AI
assistant and are not all reviewed by native speakers yet: fixes to `apps/web/messages/<code>.json`
and `apps/api/resources/lang/<code>/*.json` are very welcome. To add a language, copy the English
files, translate the values and register the code in `apps/web/src/i18n/config.ts` and
`apps/api/config/i18n.ts`.

## Conventions

* Conventional Commits in English (`feat:`, `fix:`, `docs:`…). No `Co-Authored-By` or generated-by
  trailers.
* New UI strings go to `apps/web/messages/<locale>.json` and new API error codes to
  `apps/api/resources/lang/<locale>/errors.json`, in **every** locale (the tests check it).
* Database changes: new migration files only.
* Providers: see [Providers](apps/docs/guide/providers.md#adding-a-provider). Capabilities must be honest.
