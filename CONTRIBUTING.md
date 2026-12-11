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

## Screenshots

The screenshots of the README and the documentation are real screens of a fresh instance with
fictional data, in English, light and dark, taken by GitHub Actions and stored on the
[`screenshots` branch](https://github.com/ndnci/relaynest/tree/screenshots), kept as a single
commit so that the history does not grow with images. The **Screenshots** workflow starts the
all-in-one image with Mailpit as its SMTP provider, as the `e2e-all-in-one` CI job does, fills it
through the HTTP API and captures each screen with Playwright (`scripts/screenshots/capture.mjs`).
The browser's clock is fixed and the times returned by the API are moved next to it, so two
captures of the same commit are identical.
It runs when the web application or the capture scripts change:

- on a pull request, the description shows the screens that are new or changed: before, after,
  and the pixels that differ in red. A change below the noise of anti-aliasing is not shown;
- after a merge to `main`, `current/` gets the new images, the presentation image is composed
  again (`scripts/screenshots/presentation.py`) and the documentation site is published again.
  When the pull request's branch was up to date, its captures are reused instead of being taken
  again.

Nothing is committed to `main` by these workflows; never commit screenshots yourself.
`sh scripts/screenshots/fetch.sh` copies the current images into `apps/docs/public/screenshots/`
(ignored by Git) to preview the documentation site.

## Translations

The UI and the API error messages ship in 18 languages. The translations were written with an AI
assistant and are not all reviewed by native speakers yet: fixes to `apps/web/messages/<code>.json`
and `apps/api/resources/lang/<code>/*.json` are very welcome. To add a language, copy the English
files, translate the values and register the code in `apps/web/src/i18n/config.ts` and
`apps/api/config/i18n.ts`.

## Conventions

* Conventional Commits in English (`feat:`, `fix:`, `docs:`…). No `Co-Authored-By` or generated-by
  trailers.
  The `commit-msg` hook (enabled by `pnpm install`) and the **PR title** check enforce the format.
* Code, comments and documentation in English, checked by CSpell (`pnpm spellcheck`, the
  **Spelling** job). Unknown technical terms go into `.cspell/project-words.txt`.
* New UI strings go to `apps/web/messages/<locale>.json` and new API error codes to
  `apps/api/resources/lang/<locale>/errors.json`, in **every** locale (the tests check it).
* Database changes: new migration files only.
* Providers: see [Providers](apps/docs/guide/providers.md#adding-a-provider). Capabilities must be honest.
