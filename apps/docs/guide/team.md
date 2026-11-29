# Team and access

## Members and roles

Add colleagues from <UiPath :items="['Settings', 'Members']" /> or with the **Add a team member**
[quick action](./quick-actions). If the person has no account yet, Relaynest creates one and shows a
temporary password once.

| Role | Can do |
| --- | --- |
| Owner | Everything. The workspace creator; this role cannot be assigned. |
| Administrator | Everything, including providers, members, tokens and settings. |
| Operator | Reads everything, manages addresses and mailboxes, sends mail, manages SMTP credentials, reads the audit log. |
| Viewer | Read-only access. |

## API and MCP tokens

Tokens give scripts and AI agents access without a password. Create one from the **MCP** page or the
**Create an API or MCP token** quick action:

1. **Basics**: a name, the kind (MCP for agents, API for scripts) and an expiry.
2. **Permissions**: pick a preset (read-only, send-only, mail agent, monitoring, administrator) or
   individual scopes.
3. **Restrictions** (optional): limit the token to specific identities and mailboxes.

The token value is shown once. Relaynest stores only a hash of it.

::: warning Restricted tokens cannot administer
A token restricted to some identities or mailboxes never gets administrative rights such as
creating domains or managing providers, even if those scopes are selected.
:::

Every action made with a token, and every MCP tool call, is recorded in the audit log.

## Permission scopes

The same scopes apply to the web app, the REST API, the MCP server and the SMTP gateway:

`domains:read` `domains:write` `identities:read` `identities:write` `mailboxes:read`
`mailboxes:write` `messages:read` `messages:write` `messages:send` `attachments:read` `smtp:read`
`smtp:manage` `providers:read` `providers:manage` `storage:read` `storage:manage` `tokens:manage`
`members:manage` `audit:read` `settings:manage`
