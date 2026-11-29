#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { RelaynestApi } from '@relaynest/agent-tools'
import { createMcpServer } from './server.js'

/**
 * STDIO transport for local agents (Claude Desktop, Hermes, Cursor...).
 * Requires RELAYNEST_API_URL and RELAYNEST_API_TOKEN (a scoped MCP token).
 */
const url = process.env.RELAYNEST_API_URL ?? 'http://localhost:3333'
const token = process.env.RELAYNEST_API_TOKEN
if (!token) {
  console.error('RELAYNEST_API_TOKEN is required (create an MCP token in Relaynest → MCP).')
  process.exit(1)
}
const api = new RelaynestApi(url, token, 'mcp-stdio')
const info = await api.self().catch((error: Error) => {
  console.error(`Cannot authenticate against ${url}: ${error.message}`)
  process.exit(1)
})
const { server, tools } = createMcpServer(api, info)
await server.connect(new StdioServerTransport())
console.error(`Relaynest MCP (stdio) ready with ${tools.length} tools`)
