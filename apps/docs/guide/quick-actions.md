# Quick actions

Quick actions are guided flows for the most common tasks. Open them with the <Icon name="bolt" />
**Quick actions** button in the header, or press <kbd>Ctrl</kbd> <kbd>K</kbd> (<kbd>Cmd</kbd>
<kbd>K</kbd> on macOS). Only the actions your role allows are listed.

<Screenshot name="quick-actions" alt="The Quick actions launcher of Relaynest" caption="Quick actions" />

## How the wizards work

Each action opens a window with the list of steps on the side and the current step on the right.

- **Move freely.** Click any step to read what it contains, even before completing the previous
  ones. Back and Next move one step at a time.
- **Green means ready.** <Yes/> A step turns green as soon as it has what it needs, whatever the
  order you visited it in. Optional steps are labelled and never block you.
- **Nothing happens until you confirm.** The last step summarizes your choices with shortcuts to
  edit each one. The final button stays disabled until every required step is done, and the missing
  steps are listed with a button to jump to each.
- **Secrets are shown once.** Passwords and tokens created by a wizard appear on its final screen
  with copy buttons. Store them before closing.

## Available actions

| Action | What it does | Permission |
| --- | --- | --- |
| <Icon name="at" /> Create an email address | Domain, address and mode, mailbox, sending provider, optional SMTP credentials | `identities:write` |
| <Icon name="mail-forward" /> Create an alias | An extra address delivering to an identity, a mailbox or external inboxes | `identities:write` |
| <Icon name="inbox" /> Create a mailbox | Stored in Relaynest or on an external mail server | `mailboxes:write` |
| <Icon name="filter" /> Add a routing rule | Routes addresses matching a pattern to a mailbox | `mailboxes:write` |
| <Icon name="world" /> Add a domain | Opens the domain onboarding flow with diagnostics | `domains:write` |
| <Icon name="radar" /> Check a domain's DNS | Runs the DNS check and applies missing records when a DNS provider is connected | `domains:read` |
| <Icon name="plug" /> Connect a provider | Type, provider, configuration, optional test, save | `providers:manage` |
| <Icon name="send" /> Send a test email | Sends a message from one of your addresses | `messages:send` |
| <Icon name="key" /> Create SMTP credentials | Credentials for an application to send as one address | `smtp:manage` |
| <Icon name="robot" /> Create an API or MCP token | Scoped access for a script or an AI agent | `tokens:manage` |
| <Icon name="users" /> Add a team member | Invites a colleague with a role | `members:manage` |
| <Icon name="sparkles" /> Set up the AI assistant | Provider, API key, model loaded from the provider, activation | `settings:manage` |

Applying DNS changes never overwrites existing records, and no action creates paid cloud resources.
