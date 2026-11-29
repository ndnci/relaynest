# Troubleshooting

**The web app shows "The Relaynest API is unreachable."** The `api` container is not healthy or
`API_INTERNAL_URL` is wrong. `docker compose ps` and `docker compose logs api`.

**`api` restarts with an environment validation error.** A required variable is missing. With the
default compose the `secrets` service generates `RELAYNEST_MASTER_KEY`, `APP_KEY` and
`INTERNAL_API_TOKEN`; check `docker compose logs secrets` and that the `secrets` volume is mounted.

**"Master key … must decode to exactly 32 bytes".** Use `openssl rand -base64 32` (or 64 hex characters).

**Provider credentials cannot be decrypted after a migration.** The master key differs from the one
used to encrypt them. Restore the original `relaynest.env` ([Backup & recovery](../deploy/backup-recovery)).

**"This endpoint is not allowed" when saving a provider.** The SSRF guard refuses private and
loopback addresses. For services on your Docker network add their hostnames to `SSRF_ALLOWED_HOSTS`
or set `ALLOW_PRIVATE_NETWORK_TARGETS=true`.

**DNS records stay "Pending".** Propagation can take time; verify with
`dig TXT _dmarc.example.com @1.1.1.1`. Relaynest uses `DNS_RESOLVERS`. "Conflict" on MX means other
MX records exist at that name; "Invalid" on SPF shows the single merged record to publish.

**Inbound mail does not appear.** <UiPath :items="['Settings','Incoming events']" /> lists every delivery: `ignored`
(no recipient matched — create the identity/alias or enable catch-all), `failed`/`dead` (see the
error, then *Retry*). No event at all: check the provider webhook URL and secret (<UiPath :items="['Providers','Webhooks']" />,
*Last request*), and for SES the worker logs (`SQS polling …`).

**Webhook returns 401.** Signature or credentials mismatch: for Resend paste the `whsec_` secret,
for Mailgun check the webhook signing key, for Postmark/Brevo recreate the inbound route so the URL
contains the current credentials. Clock skew over 5 minutes also fails signatures.

**Messages stay "Queued".** The worker is down or Redis is unreachable: <UiPath :items="['Settings','System health']" />.
Queued messages are re-enqueued automatically after 5 minutes once the worker runs.

**Sent but never "Delivered".** Delivery requires provider events: configure the events webhook
(Resend, Mailgun, Postmark, Brevo) or the SES configuration set. Generic SMTP never reports delivery.

**SMTP client: `535 Authentication failed`.** Wrong username/password, revoked credential, or IP
locked after repeated failures (15 minutes). `530`: the client did not authenticate. `553`: the
sender is not the identity or one of its aliases. `451`: the API is temporarily unavailable.
STARTTLS certificate errors: configure `SMTP_TLS_*` with a certificate for the public hostname.

**SES: "Email address is not verified" / sandbox.** Request production access, or send to verified
addresses only. **SES receiving region errors:** choose a receiving region from
[the supported list](../guide/providers#amazon-ses).

**MCP client lists no tools.** The token lacks scopes, is expired or revoked
(`GET /api/v1/token/self` with the token shows its scopes).

**Migrations.** `docker compose exec api node ace.js migration:status`.
