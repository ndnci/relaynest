# Introduction

Relaynest is an open-source control plane for email infrastructure. It does not host mail itself: it
drives the providers you already use (or want to use) and keeps your messages where you decide. You
run it on your own server and manage everything from one web interface, a REST API, an MCP server for
AI agents, or the built-in AI assistant.

<script setup>
import { withBase } from 'vitepress'
</script>

<img :src="withBase('/screenshots/presentation.png')" alt="Relaynest in the light and the dark theme">

## Who it is for

- Teams that send transactional mail through an API provider and also need to **receive** mail on
  the same domain, without paying for full mailbox hosting.
- Developers who want **SMTP credentials per address** for their applications, with limits and an
  audit trail.
- Anyone who wants to give **AI agents** controlled access to email (read a mailbox, send as one
  address) without handing over provider keys.

## How it fits together

<Flow :steps="['Provider', 'Domain', 'Email address', 'Mailbox', 'Inbox, IMAP, API or MCP']" />

Everything lives inside a **workspace**. A workspace has members, and each member has a role.

| Concept | What it is |
| --- | --- |
| <Icon name="plug" /> **Provider connection** | Credentials for an external service. Four kinds exist: **email** (send and receive), **DNS** (publish records), **mailbox** (real IMAP accounts) and **storage** (where raw messages and attachments live). |
| <Icon name="world" /> **Domain** | A domain or subdomain you own. Relaynest registers it with your email provider and tells you which DNS records to publish, or publishes them for you. |
| <Icon name="at" /> **Email identity** | An address such as `support@example.com`. It can send, receive, both, or be disabled. An identity is not a mailbox. |
| <Icon name="mail-forward" /> **Alias** | An extra address that delivers to an identity, a mailbox or external inboxes. |
| <Icon name="inbox" /> **Mailbox** | Where incoming mail is stored: inside Relaynest, or on an external mail server such as Stalwart. |
| <Icon name="filter" /> **Routing rule** | Sends mail for addresses matching a pattern to a mailbox. A domain can also have a catch-all. |
| <Icon name="key" /> **SMTP credentials** | Let an application send as one identity, through the Relaynest gateway or natively through the provider. |
| <Icon name="robot" /> **API and MCP tokens** | Scoped access for scripts and AI agents, optionally restricted to some identities and mailboxes. |

## What Relaynest does not do

- It does not invent features a provider lacks. Unsupported capabilities are shown as unsupported.
- It never creates paid cloud resources without showing you a plan and asking for confirmation.
- It never overwrites existing DNS records. Conflicts are shown for you to resolve.
- It does not pretend an API provider offers IMAP. Real IMAP comes from a mailbox provider.

## Languages

The web interface and the API error messages are available in English, Arabic (right-to-left),
Chinese (Simplified), Dutch, French, German, Hindi, Indonesian, Italian, Japanese, Korean, Polish,
Portuguese (Brazil), Russian, Spanish, Turkish, Ukrainian and Vietnamese. Relaynest follows the
browser language until you pick one in <UiPath :items="['Settings', 'Language']" />. The API
answers in the language of the `Accept-Language` header. This documentation is in English only.

## Screenshots

Every screen exists in a light and a dark theme; this page follows the theme you chose for the
documentation. Click a screenshot to open it full size. They are taken in English by GitHub Actions
from a fresh instance filled with fictional data, whenever the web interface changes.

<div class="rn-shots">
<Screenshot name="identities" alt="Email identities in Relaynest" caption="Email identities" />
<Screenshot name="domain" alt="Domain DNS records in Relaynest" caption="Domain DNS records" />
<Screenshot name="providers" alt="Providers in Relaynest" caption="Providers" />
<Screenshot name="smtp" alt="SMTP credentials in Relaynest" caption="SMTP credentials" />
<Screenshot name="quick-actions" alt="Quick actions in Relaynest" caption="Quick actions" />
<Screenshot name="overview" alt="Overview in Relaynest" caption="Overview" />
</div>

## Next steps

- [Install Relaynest](./installation) on your machine or server.
- Follow the [quick start](./quick-start) to send and receive your first message.
- Use [quick actions](./quick-actions) in the app for guided, step-by-step setup.
- Ask the [AI assistant](./ai-assistant) when you are unsure what to do next.
