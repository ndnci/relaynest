# MCP server

Relaynest exposes its email operations to AI agents with the Model Context Protocol, using the
official TypeScript SDK. Two transports:

* **STDIO** — the server runs next to the agent (`apps/mcp/dist/stdio.js` or the
  `relaynest-mcp` image) and calls the Relaynest API.
* **Streamable HTTP** — `POST https://mcp.example.com/mcp` (stateless; every request carries the
  bearer token). Serve it over HTTPS.

The MCP server contains no business logic: each tool is an authenticated REST call, so tokens are
subject to exactly the same scopes, identity/mailbox restrictions, rate limits and audit logging as
any API client. Only the tools allowed by the token's scopes are listed.

## Tokens

<UiPath :items="['MCP','New token']" />: name, preset (read-only, send-only, mail agent, monitoring, administrator) or
custom scopes, optional restriction to identities and mailboxes, expiry. The token (`rn_…`) is shown
once; only its SHA-256 hash is stored. Tokens can be revoked at any time; *Last used* and the
*Audit events* tab show activity.

A token restricted to `jobs@example.com` can read that identity's mailbox, download its
attachments and send from it — and nothing else: other identities and mailboxes are invisible,
sending as another address is refused, and administrative scopes are rejected for restricted tokens.

## Tools

| Group | Tools | Scope |
| --- | --- | --- |
| Domains | `list_domains`, `get_domain`, `check_domain_dns`, `get_domain_dns_records`, `get_domain_status` | `domains:read` |
| Identities | `list_email_identities`, `get_email_identity` / `list_mailboxes` | `identities:read` / `mailboxes:read` |
| Incoming | `list_emails`, `search_emails`, `read_email`, `get_email_thread` | `messages:read` |
| | `download_attachment` | `attachments:read` |
| | `mark_email_as_read`, `archive_email`, `delete_email` | `messages:write` |
| Sending | `send_email`, `reply_email`, `forward_email` | `messages:send` |
| Providers | `list_providers`, `get_provider_status`, `check_provider_connection` | `providers:read` |
| Administration | `create_email_identity`, `create_alias` / `create_mailbox` | `identities:write` / `mailboxes:write` |
| | `get_smtp_credentials` | `smtp:read` |
| | `rotate_smtp_credentials`, `revoke_smtp_credentials` | `smtp:manage` |

Tool annotations mark read-only and destructive tools. Sending is asynchronous: tools return the
queued message; delivery status is visible with `read_email`.

## Configuration examples

### Claude Desktop, Cursor, Windsurf (STDIO with Node)

```json
{
  "mcpServers": {
    "relaynest": {
      "command": "node",
      "args": ["/path/to/relaynest/apps/mcp/dist/stdio.js"],
      "env": {
        "RELAYNEST_API_URL": "https://relaynest.example.com",
        "RELAYNEST_API_TOKEN": "rn_xxxxxxxxxx_..."
      }
    }
  }
}
```

`RELAYNEST_API_URL` is the web URL (the API is served under `/api` through it). Build the server
once with `pnpm --filter @relaynest/mcp build`.

### STDIO with Docker (no local Node.js)

```json
{
  "mcpServers": {
    "relaynest": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "RELAYNEST_API_URL", "-e", "RELAYNEST_API_TOKEN",
               "ghcr.io/ndnci/relaynest-mcp:latest", "node", "dist/stdio.js"],
      "env": { "RELAYNEST_API_URL": "https://relaynest.example.com", "RELAYNEST_API_TOKEN": "rn_..." }
    }
  }
}
```

### Remote agents (Streamable HTTP)

```json
{
  "mcpServers": {
    "relaynest": {
      "type": "http",
      "url": "https://mcp.example.com/mcp",
      "headers": { "Authorization": "Bearer rn_xxxxxxxxxx_..." }
    }
  }
}
```

Claude Code: `claude mcp add --transport http relaynest https://mcp.example.com/mcp --header "Authorization: Bearer rn_..."`

### Hermes Agent

Hermes reads MCP servers from its configuration file (`~/.hermes/config.yaml`, `mcp_servers`
section). STDIO:

```yaml
mcp_servers:
  relaynest:
    command: node
    args: ["/path/to/relaynest/apps/mcp/dist/stdio.js"]
    env:
      RELAYNEST_API_URL: "https://relaynest.example.com"
      RELAYNEST_API_TOKEN: "rn_xxxxxxxxxx_..."
```

HTTP:

```yaml
mcp_servers:
  relaynest:
    url: "https://mcp.example.com/mcp"
    headers:
      Authorization: "Bearer rn_xxxxxxxxxx_..."
```

Give a recruitment agent a *Mail agent* token restricted to `jobs@example.com` and its mailbox: it
can triage applications, download CVs and reply — without access to other mailboxes or to the
infrastructure.

## Security notes

* Use HTTPS for the HTTP transport; set `MCP_ALLOWED_ORIGINS` if browsers can reach it.
* Prefer short expirations and the narrowest preset. Revocation is immediate (the HTTP server caches
  token introspection for 30 seconds at most).
* Every tool call is recorded in the audit log (`mcp.tool_call`) with the tool name, token and IP.
