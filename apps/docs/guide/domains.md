# Domains and DNS

A domain must be added to Relaynest before you can create addresses on it. Relaynest diagnoses
it, registers it with your email provider and lists the DNS records to publish. The **Add a domain**
and **Check a domain's DNS** [quick actions](./quick-actions) guide you through it.

<Screenshot name="domain" alt="The DNS records of a domain in Relaynest" caption="Domain DNS records" />

## Diagnostics

When you add a domain, Relaynest queries public resolvers (`DNS_RESOLVERS`, default `1.1.1.1` and
`8.8.8.8`) and reports:

* syntax validation and authoritative nameservers (walking up to the zone apex);
* MX records and detected providers (Google Workspace, Microsoft 365, Zoho, Proton, Fastmail,
  iCloud, OVHcloud, IONOS, Gandi, Yandex, Migadu, MXroute, Cloudflare Email Routing, SES, Mailgun,
  Postmark, Brevo, Resend, SendGrid);
* SPF records (multiple records and the 10-lookup limit are flagged);
* DKIM keys on common selectors;
* DMARC policy;
* conflicts.

**Existing MX records** produce a critical warning: changing them interrupts existing email
reception. Relaynest proposes neutral random subdomains (`r7k4.example.com`, `m82x.example.com`),
each checked for existing records; you can regenerate suggestions. Receiving on a domain with
existing MX requires an explicit acknowledgement.

## Required records

Records come from the selected providers (DKIM, verification, MAIL FROM / Return-Path, MX,
tracking) plus a recommended DMARC record. Each record shows its purpose, the provider requiring it,
the observed values and a status (`pending`, `valid`, `invalid`, `conflict`).

**SPF is never duplicated.** If an SPF record exists at a hostname, Relaynest computes the single
merged record (new mechanisms inserted before the `all` term, duplicates removed, lookup count
checked) and shows it as the value to publish.

Verification runs on demand (*Verify DNS*) and every 15 minutes in the background until verified,
then every 12 hours.

## DNS providers

| Provider | Credentials | Notes |
| --- | --- | --- |
| Cloudflare | API token with *Zone:Read* and *DNS:Edit* (or *DNS:Read* for read-only) | All zones of the token |
| Amazon Route 53 | Access keys (see [AWS IAM](./aws-iam)) | Public hosted zones; values are added to or removed from record sets without touching other values |
| OVHcloud | Application key/secret + consumer key with `GET` (and `POST/PUT/DELETE` for writes) on `/domain/zone/*` | Zone refreshed after each change |
| Manual | none | Relaynest shows records and verifies them via public DNS |

Every DNS connection has a **read-only** switch (on by default). Writes only happen from
<UiPath :items="['Domain','DNS automation']" />: Relaynest shows a dry-run listing each record as *Create*, *Merge SPF*,
*Already present*, *Conflict* or *Manual*; only *Create* and *Merge SPF* items can be selected, and
you confirm before anything is applied. Existing records are never overwritten (except the explicit
SPF merge) and never deleted.
