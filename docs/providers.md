# Providers

Relaynest separates four kinds of providers. Each connection is configured in **Providers**, tested
with a live health check, and shows its declared capabilities and limitations. Secrets are encrypted
at rest and never returned to the browser.

## Capability matrix (email)

| Capability | SES | Resend | Mailgun | Postmark | Brevo | Cloudflare | Generic SMTP | Generic webhook |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Send | ✓ (API, raw MIME) | ✓ | ✓ (raw MIME) | ✓ | ✓ | ✓ (beta) | ✓ (raw MIME) | — |
| Native scheduling | — (Relaynest scheduler) | ✓ | ✓ | — | ✓ | — | — | — |
| Receive | ✓ S3 + SNS + SQS | ✓ webhook + raw download | ✓ routes (raw MIME) | ✓ webhook (RawEmail) | ✓ inbound parsing (no raw MIME) | ✓ Email Worker (raw MIME) | — | ✓ raw MIME |
| Domain verification | ✓ Easy DKIM + MAIL FROM | ✓ | ✓ | ✓ (account token) | ✓ | — | — | — |
| Delivery / bounce events | ✓ configuration set → SNS → SQS | ✓ Svix webhooks | ✓ signed webhooks | ✓ webhooks (basic auth) | ✓ webhooks (bearer) | — | — | — |
| Per-sender SMTP credentials | ✓ IAM user + `ses:FromAddress` | — | — | — | — | — | — | — |
| Sending statistics | ✓ quota + statistics | — | — | — | — | — | — | — |
| Infrastructure provisioning | ✓ (plan + apply) | — | — | — | — | worker deploy | — | — |
| Mailbox / IMAP | — | — | — | — | — | — | — | — |

Providers without per-sender SMTP credentials are used through the **Relaynest SMTP gateway**,
which enforces the allowed senders itself.

## Amazon SES

* Sending through the SES v2 API (`SendEmail` with raw content), optional configuration set.
* Domain verification with Easy DKIM (3 CNAME records) and optional custom MAIL FROM
  (MX `feedback-smtp.<region>.amazonaws.com` + SPF `include:amazonses.com`).
* Quota (`GetAccount`) and statistics (`GetSendStatistics`).
* Native SMTP credentials: dedicated IAM user under a configurable path, inline policy allowing only
  `ses:SendRawEmail` on the domain identity with `ses:FromAddress` restricted to the identity and
  its aliases; SMTP password derived with the official SigV4 algorithm (version `0x04`) for the
  region. Rotation creates a new key and deletes old ones; revocation deletes keys, policy and user.
  The IAM operations can use a **dedicated connection** (separate access keys) — see
  [AWS IAM setup](aws-iam.md).
* Receiving: SES receipt rule (spam/virus scanning) → S3 ingress bucket + SNS notification → SQS
  queue polled by the worker. The **AWS resources** tab shows a dry-run plan (billable resources
  flagged) before creating the bucket, policies, topic, queue, subscription, receipt rule set/rule
  and configuration set. Existing active rule sets are reused, never replaced. Nothing is deleted
  when the connection is removed.
* Region handling: sending region and receiving region are configured separately. Receiving is
  available in: us-east-1, us-east-2, us-west-1, us-west-2, af-south-1, ap-south-1, ap-northeast-1,
  ap-northeast-2, ap-northeast-3, ap-southeast-1, ap-southeast-2, ap-southeast-3, ca-central-1,
  eu-central-1, eu-north-1, eu-south-1, eu-west-1, eu-west-2, eu-west-3, il-central-1, me-south-1,
  sa-east-1 (AWS General Reference, checked 2026-11). The SMTP interface is not available in every
  region (for example not in eu-south-1 or ap-southeast-3).
* Limitations: no mailboxes or IMAP; sandbox accounts only send to verified addresses; SMTP
  credentials cannot be derived from temporary STS credentials.

## Resend

* `POST /emails` (cc/bcc/reply-to, headers, attachments, `scheduled_at`, idempotency key).
* Domains API (create with region and receiving capability, get, verify, delete).
* Receiving: the `email.received` webhook carries metadata only; Relaynest downloads the original
  `.eml` from `GET /emails/receiving/{id}` (`raw.download_url`). Resend only receives when its MX
  has the lowest priority value.
* Webhooks are Svix-signed. Create them in the Resend dashboard and paste the `whsec_…` secret in
  the Relaynest endpoint (*Providers → Webhooks*).

## Mailgun

* `POST /v3/{domain}/messages.mime` (raw MIME), `o:deliverytime` scheduling, US/EU regions.
* Domains API v4 (sending and receiving records, verification).
* Receiving: Relaynest creates a route `match_recipient(".*@domain")` →
  `forward("<webhook>/mime")` so Mailgun posts the raw MIME (`body-mime`); requests are verified with
  the webhook signing key.
* Event webhooks (`accepted`, `delivered`, `failed` temporary/permanent, `complained`…) verified
  with HMAC-SHA256.

## Postmark

* `POST /email` (structured fields; Postmark sets its own Message-ID), message streams.
* Domains API with the **account token**: DKIM (TXT) and Return-Path (CNAME `pm.mtasv.net`).
* Receiving: MX `inbound.postmarkapp.com`; Relaynest sets the server `InboundHookUrl`,
  `InboundDomain` and `RawEmailEnabled=true`. If raw email is disabled, a MIME message is rebuilt
  from the parsed fields.
* Webhooks are not signed by Postmark: Relaynest embeds generated HTTP Basic credentials in the URL
  (use HTTPS). Bounce type codes 2/16/1024/4096 are treated as transient.

## Brevo

* `POST /v3/smtp/email` with `scheduledAt`.
* Sender domains API (create, get, authenticate).
* Inbound parsing: MX `inbound1.sendinblue.com` (10) and `inbound2.sendinblue.com` (20) on a
  **dedicated subdomain**; Relaynest creates the `inbound` webhook with a bearer token. Brevo does
  not provide the original raw MIME: Relaynest rebuilds a MIME message from the parsed fields and
  downloads attachments with `GET /v3/inbound/attachments/{token}` (header
  `X-Relaynest-Reconstructed` marks such messages).
* Transactional webhooks mapped to delivered / deferred / bounced / complained / rejected.

## Cloudflare Email Service (beta)

* Sending through `POST /accounts/{account_id}/email/sending/send` (beta: on the Free plan only to
  verified destinations; 25 MiB, 50 recipients, 32 attachments).
* Receiving through Email Routing: Relaynest uploads an Email Worker (module script with the webhook
  URL and an HMAC secret as bindings) and routes the zone to it. The Worker posts the raw MIME;
  Relaynest answers 4xx for unknown recipients (the Worker rejects the message) and 5xx when it
  cannot persist (the Worker throws so Cloudflare defers).
* Requires Cloudflare DNS for the zone. No delivery events and no SMTP credentials.

## Generic SMTP

Host, port, STARTTLS / implicit TLS / none, credentials, certificate verification, timeouts and
an optional list of allowed sender domains. Sending only: SMTP is not a receiving mechanism, and no
delivery events are reported (messages stay `sent`).

## Generic inbound webhook

Receive raw MIME from any MTA or script:

```bash
BODY=message.eml; SECRET=...; URL=https://relaynest.example.com/api/webhooks/inbound/<endpoint-id>
TS=$(date +%s)
SIG=$( (printf '%s.' "$TS"; cat "$BODY") | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $2}')
curl -fsS -X POST "$URL" -H 'content-type: message/rfc822' \
  -H "x-relaynest-recipients: jobs@example.com" -H "x-relaynest-signature: t=$TS,v1=$SIG" \
  --data-binary @"$BODY"
```

Retry on any non-2xx response; identical deliveries are deduplicated. Postfix can call this from a
`pipe` transport.

## Storage, DNS and mailbox providers

See [Storage](storage.md), [DNS](dns.md) and [IMAP](imap.md).

## Adding a provider

1. Implement the relevant contract from `packages/provider-contracts` in `packages/providers/src/…`.
2. Export a `ProviderDefinition` with a Zod configuration schema, form fields, secret fields,
   honest capabilities and limitations.
3. Register it in `packages/providers/src/registry.ts`, add field labels to
   `apps/web/messages/en.json` (`providerFields.<key>`), and add tests.

No core service changes are required.
