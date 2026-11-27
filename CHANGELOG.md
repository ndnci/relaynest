# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-11-27

### Added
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
