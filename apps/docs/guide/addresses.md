# Email addresses

Relaynest separates **addresses** from **mailboxes**. An address decides who mail is from or for; a
mailbox decides where incoming mail is stored. One mailbox can collect mail for many addresses.

<Screenshot name="identities" alt="Email identities in Relaynest" caption="Email identities" />

## Email identities

An identity is an address on one of your [domains](./domains), for example `support@example.com`.
Create one from <UiPath :items="['Email identities', 'New identity']" /> or with the
**Create an email address** [quick action](./quick-actions).

| Mode | Sends | Receives | Typical use |
| --- | --- | --- | --- |
| Send & receive | <Yes/> | <Yes/> | A team address such as `support@` |
| Send only | <Yes/> | <No/> | Notifications, `no-reply@` |
| Receive only | <No/> | <Yes/> | An address that only collects mail |
| Disabled | <No/> | <No/> | Temporarily switched off |

Options:

- **Display name**: the name recipients see next to the address.
- **Mailbox**: where its incoming mail goes. Pick an existing mailbox or let Relaynest create one.
- **Sending provider**: by default the domain's email provider sends. Set another connection only to
  override it for this address.

::: info The domain does not need to be verified first
You can create addresses while the domain is still pending. They start working once the DNS records
are valid.
:::

## Aliases

An alias is an extra address that delivers to one or more destinations:

- an **identity** (the alias can then also be used as a sender for that identity),
- a **mailbox**,
- up to ten **external addresses** to forward to.

### Temporary addresses

An alias can have an expiry (`expiresAt` in the [API](../reference/api), or the `create_alias` MCP
tool). It works like any alias until then. From the instant it expires it receives nothing, even
when a routing rule or the catch-all would match, and it can no longer be used as a sender. The
worker removes it within the next minute and records `alias.expire` in the audit log. Use one for a
sign-up or a purchase whose address should stop working afterwards.

## How incoming mail is routed

For each recipient of an incoming message, Relaynest checks in this order and stops at the first
match:

<Flow :steps="['Identity', 'Alias', 'Routing rules', 'Catch-all']" />

**Routing rules** match addresses that have no identity or alias of their own:

| Match type | Pattern example | Matches |
| --- | --- | --- |
| Exact | `billing@example.com` | That address only |
| Local part prefix | `invoice-` | `invoice-2026@example.com`, `invoice-42@…` |
| Regular expression | `^jobs-[0-9]+@` | `jobs-17@example.com` |

Rules with a lower priority number are evaluated first. A rule can apply to one domain or to all.

The **catch-all** is configured per domain on the domain page and is **disabled by default**. When
enabled, it delivers every unmatched address of that domain to one mailbox.

Mail that matches nothing is recorded as *ignored* in <UiPath :items="['Settings', 'Incoming events']" />.
