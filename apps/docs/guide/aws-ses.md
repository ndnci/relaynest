# Amazon SES domain setup

This guide sets up a domain for sending and receiving with Amazon SES. Relaynest never changes DNS
or creates AWS resources without showing you exactly what will happen first.

## 1. Prepare AWS credentials

Create an IAM user with the *normal operation* policy from [AWS IAM setup](./aws-iam) (plus the
*provisioning* policy if you want Relaynest to create the receiving infrastructure). Do not use root
credentials.

## 2. Connect SES

<UiPath :items="['Providers','Email','Connect email provider','Amazon SES']" />

* **Region**: the SES sending region (e.g. `eu-west-3`).
* **Receiving region**: leave empty to use the same region. SES receiving is not available in
  every region (e.g. `eu-west-3` receives, `eu-south-2` does not) — pick a supported one such as
  `eu-west-1`. MX records will point to `inbound-smtp.<receiving-region>.amazonaws.com`.
* **SMTP credential provisioning**: *Disabled*, *Use the main credentials*, or (recommended) *Use
  dedicated IAM credentials*.

Click **Test connection**: Relaynest reports the account, whether sending is enabled and whether the
account is in the SES sandbox.

## 3. Add the domain

<UiPath :items="['Domains','Add domain']" />. Enter the domain and run the diagnostic.

* If the domain already has MX records (Google Workspace, Microsoft 365, Zoho…), Relaynest shows a
  critical warning and suggests random subdomains such as `r7k4.example.com`, each checked for
  existing records. Using a dedicated subdomain keeps your current mailboxes untouched.
* Choose SES as sending provider, optionally a custom MAIL FROM subdomain (e.g. `bounce`), enable
  receiving with SES, and optionally a DNS provider.

Relaynest creates the SES domain identity (Easy DKIM) and lists the records to publish:

| Record | Value | Purpose |
| --- | --- | --- |
| 3 × `CNAME <token>._domainkey.<domain>` | `<token>.dkim.amazonses.com` | DKIM |
| `MX <mailfrom>` | `10 feedback-smtp.<region>.amazonses.com` | Custom MAIL FROM |
| `TXT <mailfrom>` | `v=spf1 include:amazonses.com ~all` | SPF of the MAIL FROM domain |
| `MX <domain>` | `10 inbound-smtp.<receiving-region>.amazonaws.com` | Receiving |
| `TXT _dmarc.<domain>` | `v=DMARC1; p=none; …` | Recommended DMARC |

If an SPF record already exists at a name, Relaynest shows the **single merged record** to publish
instead of a second record. With a DNS provider connected, <UiPath :items="['DNS automation','Review changes']" />
shows a dry-run; you select the records to create and confirm. Existing records are never
overwritten or deleted.

Click **Verify DNS** (or wait for the 15-minute background check).

## 4. Create the receiving infrastructure

<UiPath :items="['Providers','your SES connection','AWS resources']" />. Select the domains to receive, click
**Generate plan**. Review the list (bucket, policies, SNS topic, SQS queue, subscription, receipt
rule, configuration set — billable resources are flagged), tick the acknowledgement and click
**Create resources**. The connection is updated with the bucket and queue; the worker starts polling.

How durability works: SES writes each message to the S3 ingress bucket and notifies an SNS topic, which an SQS queue subscribes to. The
worker records the event in PostgreSQL before deleting the SQS message, copies the raw message to
your final storage (local, S3, R2…), then deletes the ingress object (if enabled). If Relaynest is
down, messages wait in S3 and SQS (14 days).

## 5. Identities, mailboxes and SMTP

* <UiPath :items="['Email identities','New identity']" /> `jobs@example.com`, mode *Send & receive*, new mailbox
  `recruitment`.
* <UiPath :items="['SMTP credentials','New credentials','Native provider credentials']" />: Relaynest creates IAM user
  `relaynest-smtp-…` restricted to `ses:SendRawEmail` from `jobs@example.com` and shows host
  `email-smtp.<region>.amazonaws.com`, port 587 STARTTLS, username and password once.

## 6. Leave the sandbox

New SES accounts can only send to verified addresses. Request production access in the AWS
console; Relaynest shows the current mode on the connection health check.
