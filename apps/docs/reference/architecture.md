# Architecture

Relaynest is a pnpm + Turborepo monorepo written in strict TypeScript.

```
apps/
  api/            AdonisJS REST API, business logic, BullMQ worker (`node ace relaynest:worker`)
  web/            Next.js administration UI (Mantine, Tailwind, next-intl, TanStack Query)
  mcp/            MCP server (STDIO + Streamable HTTP), thin client of the REST API
  smtp-gateway/   SMTP submission server (smtp-server), thin client of the internal API
  docs/           This documentation site (VitePress)
packages/
  shared/              Enums, scopes, presets, shared payload types, MCP tool names
  agent-tools/         REST client and tool catalogue shared by the MCP server and the AI assistant
  provider-contracts/  Provider interfaces, capabilities, normalized errors
  core/                Provider-independent domain logic (crypto, DNS, permissions, MIME, routing, SSRF, webhooks)
  providers/           Adapters: email, storage, DNS and mailbox providers + registry
  config/              Shared ESLint configuration
e2e/                   End-to-end workflow tests (Vitest) and UI tests (Playwright)
infrastructure/        Docker entrypoint, all-in-one image services (s6-overlay) and operational scripts
deploy/coolify/        Coolify-ready compose file
```

## Design principles

* **Business logic lives in one place.** The API (and `packages/core`) owns every rule. The web
  app, the MCP server and the SMTP gateway are clients: the web app calls the REST API through a
  same-origin proxy, MCP tools are authenticated REST calls made with the agent's token, and the
  SMTP gateway delegates authentication and submission to internal API endpoints. The same
  `PermissionEvaluator` therefore authorizes a click in the dashboard, an MCP tool call and an SMTP
  `MAIL FROM`. The in-app [AI assistant](../guide/ai-assistant) follows the same rule: it runs the
  MCP tool catalogue against the REST API with a short-lived token carrying the member's own scopes.
* **Provider independence.** Core services only know the interfaces of
  `packages/provider-contracts`. A provider is a `ProviderDefinition` (configuration schema, form
  fields, secret fields, limitations) whose `create()` returns an instance exposing optional
  sub-interfaces (`sending`, `receiving`, `domains`, `smtp`, `events`, `statistics`,
  `infrastructure`) and declared capabilities. Adding a provider means adding an adapter and
  registering it in `packages/providers/src/registry.ts`.
* **The worker is a separate process built from the API code base**, so that jobs reuse the same
  services without duplicating logic. It runs as its own container (`worker`).
* **Two packagings of the same code.** The all-in-one image runs every process, PostgreSQL and
  Redis in one container under s6-overlay, wired over the loopback interface; the separate images
  run one process per container. Both are built from the same Dockerfile stages, so behaviour is
  identical.

## Provider model

| Kind | Interface | Adapters |
| --- | --- | --- |
| Email | `EmailProvider` (`sending`, `receiving`, `domains`, `smtp`, `events`, `statistics`, `infrastructure`) | Amazon SES, Resend, Mailgun, Postmark, Brevo, Cloudflare Email Service, generic SMTP, generic inbound webhook |
| Storage | `StorageProvider` | Local filesystem, Amazon S3, Cloudflare R2, S3-compatible (MinIO, B2, Wasabi, Spaces…) |
| DNS | `DnsProvider` | Cloudflare, Route 53, OVHcloud, manual |
| Mailbox | `MailboxProvider` | Stalwart Mail Server, generic IMAP |

Every adapter declares capabilities (`EmailProviderCapabilities`, `DnsProviderCapabilities`,
`MailboxProviderCapabilities`). The UI renders them, and services check them before acting
(for example, native SMTP credentials require `supportsScopedSmtpCredentials`).

## Data model

PostgreSQL (UUID keys, `timestamptz`, JSONB, foreign keys, indexes). Large content is never stored
in the database: raw MIME and attachments live in object storage, referenced by `storage_objects`
rows holding the backend, key, size and SHA-256.

| Table | Purpose |
| --- | --- |
| `users`, `workspaces`, `workspace_members` | Accounts, tenants, RBAC roles (`owner`, `admin`, `operator`, `viewer`) |
| `provider_connections` | Provider configuration (plain), secrets (encrypted envelope), health, capabilities, managed resources |
| `domains`, `domain_dns_records` | Domains, provider assignment, diagnostics, required records and their verification status |
| `email_identities`, `email_aliases`, `mailbox_routing_rules`, `mailboxes` | Addresses, aliases, routing to mailboxes (identities are not mailboxes) |
| `smtp_credentials` | Gateway (Argon2id hash) or native (provider reference only) credentials |
| `messages`, `message_threads`, `message_recipients`, `message_attachments`, `delivery_attempts` | Normalized mail, threading, per-recipient delivery status, attempts |
| `storage_objects` | Index of every stored object |
| `incoming_events` | Durable record of every inbound delivery before processing (deduplicated) |
| `provider_events` | Delivery, bounce and complaint events (deduplicated) |
| `webhook_endpoints` | Per-connection webhook URLs with encrypted secrets |
| `api_tokens` | Scoped API/MCP tokens (SHA-256 hash, identity/mailbox restrictions, expiry, revocation) |
| `audit_logs` | Security-relevant actions |
| `retention_policies` | Message and attachment retention |

Roles and scopes are defined in code (`packages/shared/src/scopes.ts`) so that the REST API, MCP and
SMTP gateway share exactly the same permission vocabulary. Reusable *scope presets* (read-only,
send-only, agent, monitoring, admin) are offered when creating tokens.

## Inbound pipeline

1. **Acceptance.** A webhook request is verified (Svix, Mailgun HMAC, Relaynest HMAC, basic auth or
   bearer, depending on the provider). For raw-MIME senders (Cloudflare Worker, generic webhook)
   unknown recipients are rejected with 422 so the sending MTA bounces instead of Relaynest
   silently accepting mail. For SES, the worker long-polls SQS.
2. **Durable persistence.** Raw MIME present in the request is written to object storage, then an
   `incoming_events` row is inserted (unique per provider + external id). Only then is the
   provider acknowledged (2xx, or SQS `DeleteMessage`). Any failure returns non-2xx so the provider
   retries. SES messages stay in the S3 ingress bucket until processed.
3. **Processing (worker).** The event is claimed atomically, the raw message is fetched if needed
   (SES S3, Resend download URL, Brevo attachments), stored in final storage, parsed with
   `mailparser` (size, header and attachment limits), routed (identity, then alias, then routing rules, then catch-all;
   unknown recipients rejected), and messages/attachments/threads are created in one transaction.
4. **Release.** Only after the transaction commits is the provider-side copy released (SES ingress
   object deletion when configured).
5. **Retries.** Failures use exponential backoff with jitter; after 12 attempts the event becomes a
   dead letter, visible and retryable in <UiPath :items="['Settings','Incoming events']" />. A sweeper re-enqueues events
   left pending (for example while Redis was down).

## Outbound pipeline

1. The API validates the sender against the principal (`messages:send` + identity access), builds
   a complete RFC 5322 message, stores the raw message and attachments, creates the message with
   status `queued` (or `scheduled`) and enqueues a delivery job. `Idempotency-Key` is honoured.
2. The worker delivers through the identity's provider (identity override, then domain provider, then
   workspace default). Acceptance sets `sent`; `delivered`, `bounced`, `complained`, `deferred`
   only come from provider events. Retryable errors back off; permanent errors set `failed`/`rejected`.
3. Delivery events (SES via SNS/SQS, others via signed webhooks) are deduplicated and applied per
   recipient; the message status is the most severe recipient status.

## Background jobs

| Queue | Jobs |
| --- | --- |
| `relaynest-inbound` | `process` incoming events |
| `relaynest-outbound` | `send`, `forward-inbound` (alias forwarding) |
| `relaynest-maintenance` | `sweep` (1 min), `dns-check` (15 min), `provider-health` (10 min), `imap-sync` (5 min), `retention` (03:00 UTC) |

The worker also long-polls SES SQS queues and writes a heartbeat (Redis key and file) used by the
health check and the *System health* page.

## Security architecture

See [SECURITY.md](https://github.com/ndnci/relaynest/blob/main/SECURITY.md). Key points: Argon2id password hashing; AES-256-GCM envelope
encryption of every provider secret and webhook secret with a per-secret data key and an
environment master key (rotation supported); provider secrets never leave the API; session cookies
with CSRF (shield XSRF) for the browser; scoped bearer tokens for API/MCP; SSRF guard on every
user-supplied endpoint; HTML sanitized server-side and rendered in a sandboxed iframe with a CSP
that blocks remote content.
