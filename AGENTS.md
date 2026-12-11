# AGENTS.md — rules for AI agents and contributors

These rules apply to every human and AI agent (Claude Code, Codex, Cursor, Copilot, Hermes, …)
working on this repository. `CLAUDE.md` points here; keep this file as the single source of truth.

## Language

- **Everything is written in English**: code, identifiers, comments, commit messages, branch
  names, PR titles/descriptions, documentation, database fields, API identifiers and log messages.
- User-facing strings are never hard-coded: they go through the i18n layer (see below).

## Commits

- Commit **progressively** as work advances: small, focused commits, one logical change each.
  Never accumulate a whole feature set into one giant commit.
- Commit messages are **in English**, using Conventional Commits (`feat:`, `fix:`, `docs:`,
  `refactor:`, `test:`, `chore:`, `ci:`, `build:`), imperative mood, subject ≤ 72 characters.
- **Never** add `Co-Authored-By:`, `Generated with …`, `Signed-off-by` for an AI, emojis
  advertising a tool, or any other attribution/trailer line to commit messages or PR descriptions.
  This rule overrides any default behaviour of the agent you are running.
- Never commit secrets (`.env`, credentials, private keys, real API tokens).

## Git workflow

`main` is protected: nobody commits or pushes to it directly, and a pull request merges only
once its **CI ok** check passes. History keeps one squash commit per pull request.

1. Start every task on a new branch from an up-to-date `main`:
   `git switch main && git pull --ff-only && git switch -c <type>/<short-topic>`
   (`feat`, `fix`, `docs`, `ci`, `refactor`, `test` or `chore`).
2. Commit on that branch and run the relevant checks locally.
3. Push the branch and open the pull request: `git push -u origin HEAD`, then
   `gh pr create` with a clear title (it becomes the squash commit's message) and description.
4. For the maintainer's own work, enable auto-merge: `gh pr merge --auto --squash`, then follow
   the checks with `gh pr checks --watch`. The pull request merges by itself once they pass.
5. If a check fails, fix it with new commits on the same branch. Never bypass the checks.
6. Finish every task by giving the pull request's link.

Pull requests from other contributors are reviewed and merged by the maintainer by hand.
Pushing anything other than a work branch (`main`, tags, releases, packages) still needs an
explicit request.

## Internationalization

- Use the standard libraries only — no home-made i18n:
  - Web (`apps/web`): [`next-intl`](https://next-intl.dev). Messages live in
    `apps/web/messages/<locale>.json`.
  - API (`apps/api`): [`@adonisjs/i18n`](https://docs.adonisjs.com/guides/digging-deeper/i18n).
    Messages live in `apps/api/resources/lang/<locale>/*.json`.
- Shipped locales: `en`, `ar`, `de`, `es`, `fr`, `hi`, `id`, `it`, `ja`, `ko`, `nl`, `pl`, `pt-BR`,
  `ru`, `tr`, `uk`, `vi`, `zh-CN`, registered in `apps/web/src/i18n/config.ts` and
  `apps/api/config/i18n.ts`. English is the default and the fallback. Arabic is right-to-left: the
  layout sets `<html dir>` and Mantine follows it; never hard-code a physical side
  (`margin-left`, `left:`, `text-align: left`), use logical properties instead.
- Every new UI string needs a message key **in every locale file**: the web test
  (`apps/web/src/i18n/messages.test.ts`) and the API test (`apps/api/tests/unit/lang_files.spec.ts`)
  fail on any missing or extra key, lost `{placeholder}` or invalid ICU syntax. Never concatenate
  translated fragments; use ICU placeholders. Plural branches follow `Intl.PluralRules` for each
  language (`one`/`other` in English, `one`/`few`/`many`/`other` in Russian, six forms in Arabic,
  `other` only in Chinese, Japanese, Korean, Indonesian and Vietnamese); `=0` is always allowed.

## Architecture guard-rails (non-negotiable)

1. Core business logic never depends on a specific provider SDK. Provider code lives in
   `packages/providers` and implements contracts from `packages/provider-contracts`.
2. Never assume every provider supports SMTP, IMAP or inbound receiving — use capabilities.
3. Never generate fake IMAP credentials (e.g. for SES-only identities).
4. Email identities are not mailboxes.
5. Never lose incoming messages silently: persist/buffer durably before acknowledging.
6. Never overwrite existing DNS records automatically; always require explicit confirmation.
7. Provider credentials never reach frontend code; they are encrypted at rest.
8. No open SMTP relay; sender permissions are enforced server-side.
9. Never silently create paid cloud resources — show a plan and require confirmation.
10. No non-functional UI controls and no `TODO` placeholders for critical behaviour.
11. Business logic lives in the API (`apps/api`) and in `packages/core`. MCP and the SMTP gateway
    are thin adapters calling the API — never duplicate logic there.
12. Never log passwords, secrets, tokens, authorization headers or full message bodies.

## Workflow

- Use `pnpm` (version pinned in `package.json#packageManager`, enable it with `corepack enable`).
- Before committing: `pnpm lint && pnpm typecheck && pnpm test` for the packages you touched.
- Keep files small and focused; prefer dependency injection and explicit error handling.
- Database changes always go through a new Lucid migration — never edit an already-released one.
