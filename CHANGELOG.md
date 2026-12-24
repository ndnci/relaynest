# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- A change of text only (Markdown files, the documentation site, the spelling dictionaries, the
  funding file) no longer builds and tests the application in its pull request, and its merge no
  longer publishes the `edge` images: they are published by every other change of `main`.

## [1.2.0] — 2026-12-18

### Added
- Relaynest runs without its web interface: `docker-compose.headless.yml` (`make headless-up`)
  starts the API, the worker, PostgreSQL and Redis only, for a program that drives Relaynest
  through its API. Its memory at rest and under a small load is measured in the documentation.
- `node ace relaynest:bootstrap` creates the first account and accepts an API token without the
  web interface, from files or from generated values written to files readable by their owner
  only. The images run it after the migrations when `RELAYNEST_BOOTSTRAP_EMAIL` is set. Running it
  again changes nothing.
- Temporary addresses: an alias can have an expiry (`expiresAt`). From that instant it receives
  nothing, even through a routing rule or the catch-all, and cannot be used as a sender; the worker
  then removes it and records `alias.expire` in the audit log.

### Changed
- The screenshots of the README and the documentation are taken in English by GitHub Actions,
  from a fresh instance filled with fictional data, whenever the web application changes. They
  live on the `screenshots` branch rather than in the repository's history, and a pull request
  that changes the interface shows the screens it changes (before, after, pixel difference) in its
  description.

## [1.1.0] — 2026-12-09

### Added
- The web interface and the API error messages are available in 17 more languages: Arabic
  (right-to-left), Chinese (Simplified), Dutch, French, German, Hindi, Indonesian, Italian,
  Japanese, Korean, Polish, Portuguese (Brazil), Russian, Spanish, Turkish, Ukrainian and
  Vietnamese. The interface follows the browser language until one is picked in the settings.
  The translations were written with an AI assistant; corrections are welcome.
- Tests that fail when a locale file misses a key, loses a placeholder or breaks ICU plural syntax.

## [1.0.0] — 2026-12-09

### Added
- All-in-one image `ghcr.io/ndnci/relaynest`: every service plus PostgreSQL 18 and Redis in one
  container with a single `/data` volume, supervised by s6-overlay, with `relaynest-backup` and
  `relaynest-restore` helpers. It is now the recommended installation; the separate images remain
  available for advanced deployments.
- `make aio-up`, `make aio-down` and `make aio-logs`.
- AdonisJS API with PostgreSQL, Redis, BullMQ worker, OpenAPI document and i18n error messages.
- Provider adapters: Amazon SES, Resend, Mailgun, Postmark, Brevo, Cloudflare Email Service,
  generic SMTP, generic inbound webhook; local, S3, R2 and S3-compatible storage; Cloudflare,
  Route 53, OVHcloud and manual DNS; Stalwart and generic IMAP mailboxes.
- Domain diagnostics with existing-MX detection, random subdomain suggestions, SPF merging and
  dry-run DNS automation.
- Identities, aliases, routing rules, catch-all, mailboxes, retention policies and mbox export.
- Durable inbound pipeline with deduplication, retries and dead letters; outbound delivery with
  retries, scheduling, idempotency and delivery/bounce/complaint events.
- SMTP gateway with per-identity credentials and native SES IAM-scoped SMTP credentials.
- MCP server (STDIO and Streamable HTTP) with 28 scoped tools and audit logging.
- Next.js administration UI (Mantine, Tailwind, next-intl; English).
- Docker images published to GitHub Container Registry, compose files for local, production and
  Coolify deployments.
- Unit, integration, security, end-to-end and UI tests; documentation.

### Fixed
- The worker now stops immediately on `SIGTERM` instead of waiting for its SQS polling delay.
