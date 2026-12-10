# SMTP

Relaynest issues SMTP credentials per **identity**. Two kinds exist; the UI always shows which one
a credential is.

<Screenshot name="smtp" alt="SMTP credentials of an identity in Relaynest" caption="SMTP credentials" />

| | Relaynest SMTP gateway | Native provider credentials |
| --- | --- | --- |
| Providers | All sending providers | Providers with `supportsScopedSmtpCredentials` (Amazon SES) |
| Server | Your gateway (`SMTP_GATEWAY_PUBLIC_HOST:587/465`) | Provider endpoint (e.g. `email-smtp.eu-west-3.amazonaws.com:587`) |
| Sender enforcement | Gateway + API: envelope `MAIL FROM` and header `From` must be the identity or one of its aliases | Provider policy (SES IAM `ses:FromAddress`) |
| Stored secret | Argon2id hash only | Nothing (shown once) |
| Rate limit | Per credential (messages/hour) | Provider quotas |
| Audit / history | Every message is recorded in Relaynest | Messages bypass Relaynest |
| Reachability | The client must reach your gateway | The client must reach the provider |

Passwords are displayed **once**, at creation and rotation. *Rotate* invalidates the previous
password immediately; *Revoke* disables the credential (and deletes the IAM user for SES native
credentials). *Test login* performs a real SMTP AUTH handshake with a password you enter.

## Client settings (gateway)

```
Server:    smtp.example.com
Port:      587 (STARTTLS)   or 465 (implicit TLS)
Username:  jobs@example.com
Password:  (shown once)
```

The gateway:

* requires authentication for every transaction — it is never an open relay;
* rejects senders outside the credential's allow-list (`553`), and the API also rejects a header
  `From` that differs (`550`);
* refuses AUTH before TLS (unless `SMTP_ALLOW_INSECURE_AUTH=true` for local tests);
* enforces message size (`SIZE`), recipients per message, connections per IP, a brute-force lockout
  per IP and the per-credential hourly limit;
* returns `451` (temporary) when the API is unavailable so that clients retry;
* queues accepted messages through the same outbound pipeline as the REST API (`250 Queued as <id>`).

For a local-only deployment the gateway is reachable only from that network, while native provider
credentials work from anywhere the provider endpoint is reachable.

## Native Amazon SES credentials

Requirements: SES connection with *SMTP credential provisioning* enabled and an SMTP-capable region
(see [AWS IAM](./aws-iam) for the IAM permissions and the exact policy attached to each user).

```
Server:    email-smtp.<region>.amazonaws.com
Ports:     587 / 2587 (STARTTLS), 465 / 2465 (TLS)
Username:  AKIA…  (IAM access key id)
Password:  derived SES SMTP password (shown once)
```

## Generic SMTP as a sending provider

Any SMTP server can be a sending provider (host, port, TLS mode, credentials, optional allowed
sender domains). It cannot receive mail; pair it with a receiving provider or the generic webhook.
