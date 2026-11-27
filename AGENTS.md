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

## Internationalization

- Use the standard libraries only — no home-made i18n:
  - Web (`apps/web`): [`next-intl`](https://next-intl.dev). Messages live in
    `apps/web/messages/<locale>.json`.
  - API (`apps/api`): [`@adonisjs/i18n`](https://docs.adonisjs.com/guides/digging-deeper/i18n).
    Messages live in `apps/api/resources/lang/<locale>/*.json`.
- English (`en`) is the only shipped locale for now and the default. Adding a locale must only
  require adding message files and registering the locale code.
- Every new UI string needs a message key. Never concatenate translated fragments; use ICU
  placeholders.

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
