# Security

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub Security Advisories
(*Security → Report a vulnerability*) rather than in public issues. Include reproduction steps and
the affected version. We aim to acknowledge reports within 3 working days.

## Security model

**Authentication**
* Passwords and SMTP gateway secrets: Argon2id. Login is rate-limited per IP.
* Browser: HttpOnly, SameSite=Lax session cookies (Secure in production) and CSRF protection
  (encrypted `XSRF-TOKEN` cookie echoed in `X-XSRF-TOKEN`).
* API/MCP: opaque `rn_…` tokens; only their SHA-256 is stored; scopes, identity/mailbox
  restrictions, expiry, revocation, last-use tracking.
* SMTP gateway: mandatory AUTH after TLS, per-IP brute-force lockout, constant-time verification for
  unknown usernames.

**Authorization**
* RBAC roles (`owner`, `admin`, `operator`, `viewer`) map to scopes; tokens carry explicit scopes.
* One `PermissionEvaluator` enforces scopes, workspace isolation and identity/mailbox restrictions
  for REST, MCP (which calls REST) and the SMTP gateway (whose submissions go through the API).
* Restricted principals can never use administrative scopes; tokens cannot be created with scopes
  their creator lacks. Every resource lookup is scoped to the workspace (no IDOR).

**Secrets**
* Provider credentials and webhook secrets: AES-256-GCM envelope encryption, a random data key per
  secret wrapped by the master key, authenticated with a context bound to the record id.
* The master key comes only from the environment / secrets volume and supports rotation.
* Secrets are never returned by the API, never sent to the browser and redacted from logs.
* Native SES SMTP passwords are never stored; gateway passwords only as hashes.

**Network and input safety**
* SSRF guard on every user-supplied endpoint (private, loopback, link-local, metadata ranges blocked;
  redirects re-checked), configurable allow-list.
* Strict CORS (no cross-origin access unless configured), security headers, VineJS validation,
  parameterized queries (Lucid/Knex), body size limits.
* Webhooks: Svix (Resend), HMAC (Mailgun, Relaynest/Cloudflare/generic), HTTP Basic (Postmark),
  bearer (Brevo); timestamps checked; failures never store anything.
* No open relay: unauthenticated SMTP is refused, envelope and header senders must belong to the
  credential's identity.

**Content**
* MIME parsing limits (size, headers, attachments); malformed messages are kept and parsed best-effort.
* HTML sanitized server-side (scripts, handlers, forms, iframes, dangerous URLs removed; remote
  images and CSS URLs blocked unless the user loads them) and rendered in a sandboxed iframe
  without script execution and with a restrictive CSP.
* Attachment filenames sanitized; downloads require authorization, are served with
  `Content-Disposition: attachment` (inline only for safe image types), `nosniff` and a sandbox CSP.

**Operations**
* Audit logs for authentication, configuration, credential, token, DNS, infrastructure, message and
  MCP tool actions.
* Cloud resources and DNS records are only created after an explicit, reviewed confirmation;
  nothing is deleted when a connection is removed.
* Containers run as an unprivileged user; PostgreSQL and Redis are not published.

## Hardening checklist

* Serve the web app and MCP over HTTPS only; keep `SIGNUP_MODE=closed`.
* Use a real certificate for the SMTP gateway.
* Back up and protect the master key separately from database backups.
* Give provider credentials the minimum permissions ([AWS IAM](https://ndnci.github.io/relaynest/guide/aws-iam)), and keep DNS
  connections read-only unless you need automation.
* Use short-lived, narrowly scoped MCP tokens.
