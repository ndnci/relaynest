import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { RelaynestApi, RelaynestApiError, type TokenInfo } from '@relaynest/agent-tools'
import { createMcpServer } from './server.js'

/**
 * Streamable HTTP transport (stateless): every POST /mcp request is
 * authenticated with a bearer MCP token that is verified by the Relaynest API.
 * Use HTTPS in front of it (reverse proxy) for remote access.
 */
const apiUrl = process.env.API_INTERNAL_URL ?? process.env.RELAYNEST_API_URL ?? 'http://localhost:3333'
const port = Number(process.env.MCP_PORT ?? 3100)
const allowedOrigins = (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)
const MAX_BODY = 4 * 1024 * 1024
const tokenCache = new Map<string, { info: TokenInfo; expires: number }>()
let requests = 0

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw Object.assign(new Error('Payload too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
}

function jsonRpcError(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: status === 401 ? -32001 : -32000, message }, id: null }))
}

async function authenticate(token: string) {
  const cached = tokenCache.get(token)
  if (cached && cached.expires > Date.now()) return cached.info
  const info = await new RelaynestApi(apiUrl, token, 'mcp-http').self()
  tokenCache.set(token, { info, expires: Date.now() + 30_000 })
  return info
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'ok', transport: 'streamable-http', requests }))
    return
  }
  if (url.pathname !== '/mcp') return jsonRpcError(res, 404, 'Not found')
  // DNS-rebinding protection for browsers: only configured origins may call the endpoint.
  const origin = req.headers.origin
  if (origin && allowedOrigins.length > 0 && !allowedOrigins.includes(origin)) return jsonRpcError(res, 403, 'Origin not allowed')
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' }).end()
    return
  }
  const header = req.headers.authorization ?? ''
  if (!header.startsWith('Bearer ')) {
    res.setHeader('www-authenticate', 'Bearer realm="relaynest"')
    return jsonRpcError(res, 401, 'Missing bearer token')
  }
  const token = header.slice(7).trim()
  requests++
  try {
    const info = await authenticate(token)
    const body = await readJson(req)
    const { server: mcp } = createMcpServer(new RelaynestApi(apiUrl, token, 'mcp-http'), info)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => {
      void transport.close()
      void mcp.close()
    })
    await mcp.connect(transport)
    await transport.handleRequest(req, res, body)
  } catch (error) {
    if (error instanceof RelaynestApiError && (error.status === 401 || error.status === 403)) return jsonRpcError(res, 401, 'Invalid or revoked token')
    const status = (error as { status?: number }).status ?? 500
    if (!res.headersSent) jsonRpcError(res, status, status === 500 ? 'Internal error' : (error as Error).message)
  }
})

server.listen(port, () => console.info(`[mcp] Streamable HTTP endpoint listening on :${port}/mcp (API ${apiUrl})`))
const shutdown = () => server.close(() => process.exit(0))
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
