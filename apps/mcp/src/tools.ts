import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { RelaynestApiError, TOOLS, type RelaynestApi } from '@relaynest/agent-tools'

export { TOOLS }

function toResult(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value ?? { ok: true }, null, 2) }] }
}

/** Registers only the tools allowed by the token's scopes. */
export function registerTools(server: McpServer, api: RelaynestApi, scopes: string[]): string[] {
  const granted = new Set(scopes)
  const registered: string[] = []
  for (const tool of TOOLS) {
    if (!granted.has(tool.scope)) continue
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: `${tool.description} Requires scope ${tool.scope}.`,
        inputSchema: tool.input,
        annotations: { readOnlyHint: Boolean(tool.readOnly), destructiveHint: Boolean(tool.destructive), openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        try {
          return toResult(await tool.run(api, args as never, tool.name))
        } catch (error) {
          const message = error instanceof RelaynestApiError ? `${error.message} (${error.code ?? error.status})` : (error as Error).message
          return { isError: true, content: [{ type: 'text', text: message }] }
        }
      }
    )
    registered.push(tool.name)
  }
  return registered
}
