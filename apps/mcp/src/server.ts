import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { RelaynestApi, TokenInfo } from '@relaynest/agent-tools'
import { registerTools } from './tools.js'

export const SERVER_INFO = { name: 'relaynest', version: '1.0.0' }

export function createMcpServer(api: RelaynestApi, token: TokenInfo) {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      'Relaynest manages email domains, identities, mailboxes and messages. Tools are limited to the scopes of your token; identity-restricted tokens only see their own identities and mailboxes. Sending is asynchronous: a queued message is not yet delivered.',
  })
  const tools = registerTools(server, api, token.scopes)
  return { server, tools }
}
