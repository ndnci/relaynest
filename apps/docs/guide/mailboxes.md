# IMAP and mailboxes

**Amazon SES (and every sending/receiving API) does not provide IMAP.** Receiving with SES stores
messages in Relaynest, not in a mailbox server, and Relaynest never generates IMAP credentials for
such identities.

Mailboxes in Relaynest come in two kinds:

| Backend | Access | IMAP |
| --- | --- | --- |
| **Relaynest mailbox** (default) | Web inbox, REST API, MCP | No |
| **External mailbox server** | Mailbox server clients, plus Relaynest for synced mail | Yes (genuine) |

## Stalwart Mail Server

Stalwart is a real mail server. Relaynest manages it through its JMAP management API
(`POST /jmap/` with `x:Domain/*` and `x:Account/*` methods, API key bearer authentication).

1. Run Stalwart (e.g. `docker compose --profile stalwart up -d`) and finish its setup.
2. Create an API key with `sysDomainGet/Query/Create`, `sysAccountGet/Query/Create/Update/Destroy`
   permissions (Stalwart Account manager or `stalwart-cli create ApiKey`).
3. <UiPath :items="['Providers','Mailbox','Stalwart Mail Server']" />: server URL, API key, IMAP host/port/security and
   optional submission host/port. If Stalwart is on the Docker network, add `stalwart` to
   `SSRF_ALLOWED_HOSTS`.
4. <UiPath :items="['Mailboxes','New mailbox','External mailbox server']" />, choose the Stalwart connection and the
   mailbox address.
5. **Actions menu, then Provision on server**: Relaynest creates the domain (if missing) and the account with a
   generated password, adds the identities/aliases routed to this mailbox as Stalwart aliases, and
   shows the IMAP and submission settings once.
6. **Reset IMAP password** and **Sync aliases to server** are available afterwards; deleting the
   mailbox can also delete the Stalwart account.

For mail to appear in IMAP, it must actually be delivered to Stalwart (its MX, or forwarding from
your receiving provider).

## Generic IMAP

Connect any existing IMAP account (host, port, TLS/STARTTLS, credentials, folder). Relaynest imports
new messages (by UID, every 5 minutes or on demand) into an external mailbox, where they can be read
through the web inbox, the API and MCP. Relaynest does not create mailboxes on generic servers and
never issues credentials for them.

## Credentials at a glance

* **SMTP credentials** — sending only ([SMTP](./smtp)).
* **IMAP credentials** — only from a mailbox server such as Stalwart.
* **MCP tokens** — agent access to the Relaynest API ([MCP](./mcp)).
* **Provider API keys** — stored encrypted server-side, never shown again.
