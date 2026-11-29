# Storage

Raw messages (`.eml`), attachments and buffered incoming payloads are stored in object storage.
PostgreSQL keeps only metadata and a `storage_objects` index (backend, key, size, SHA-256). Every
read verifies the checksum.

Object layout:

```
workspaces/<workspace>/messages/<inbound|outbound>/<yyyy>/<mm>/<dd>/<message>.eml
workspaces/<workspace>/attachments/<message>/<attachment>
workspaces/<workspace>/incoming-events/<event>.bin
```

Choose the default backend in <UiPath :items="['Storage','Default storage for new objects']" />. Existing objects stay
on their backend (each object records where it lives), so switching backends is safe.

## Local filesystem (built-in)

Used when no storage connection is selected (`STORAGE_LOCAL_DIR`, `/data/storage` in Docker, on the
`storage-data` volume). Writes are atomic (temp file + rename), files are `0600`, keys are validated
against path traversal, metadata is stored next to each object.

> **Production warning.** Data depends on the server disk, its backups and the Relaynest
> infrastructure. If Relaynest is stopped, webhook-based providers retry for a limited time and may
> then give up. With Amazon SES, messages first land in the S3 ingress bucket; local storage is only
> their final destination. Back up the volume together with PostgreSQL and the master key.

## Amazon S3

Bucket, region, access keys, optional prefix, SSE-S3 or SSE-KMS (key id), optional custom endpoint
and path-style. Uploads send a SHA-256 checksum. Minimal IAM policy:

```json
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/PREFIX*" },
  { "Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::BUCKET" }
]}
```

Use S3 lifecycle rules for archival tiers if you need them; Relaynest's retention policies delete
objects it no longer needs.

## Cloudflare R2

Account id, bucket, R2 access keys, optional jurisdiction (`eu`, `fedramp`). The endpoint
`https://<account>.r2.cloudflarestorage.com` is built automatically. SES cannot write to R2
directly — SES receiving still uses the S3 ingress buffer.

## S3-compatible

MinIO, Backblaze B2, Wasabi, DigitalOcean Spaces, Scaleway, OVHcloud… Endpoint URL, region,
bucket, keys, path-style addressing. If the endpoint is on a private network (e.g. MinIO in the same
Docker network), set `ALLOW_PRIVATE_NETWORK_TARGETS=true` or add the hostname to
`SSRF_ALLOWED_HOSTS`.

## SES ingress buffer vs final storage

SES receipt rules can only write to Amazon S3. Relaynest therefore treats that bucket as an
**ingress buffer**: messages are copied to your final storage, recorded in PostgreSQL, and only then
deleted from the bucket (if *Delete from the ingress bucket once stored* is enabled). The bucket has
a 30-day lifecycle expiry as a safety net. The *Storage* page lists every ingress buffer.

## Retention

Without policies, messages are kept indefinitely. A policy can apply to all mailboxes or one,
delete messages after N days, delete attachments after N days (keeping the message), and include or
exclude sent mail. The retention job runs daily at 03:00 UTC (or *Run now*). Deleted messages are
purged after a 7-day grace period, and an object is never deleted while another message or a
pending incoming event still references it.

Export a mailbox as mbox from <UiPath :items="['Mailboxes','Actions menu','Export']" />, or download any message's original
`.eml` from the inbox.
