/**
 * Thin client for the Relaynest REST API. The MCP server holds no business
 * logic: every tool call is an authenticated API request, so the API applies
 * the same scopes, identity restrictions and audit logging as for any client.
 */
export class RelaynestApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
  }
}

export interface TokenInfo {
  id: string
  workspaceId: string
  scopes: string[]
  identityIds: string[] | null
  mailboxIds: string[] | null
}

export class RelaynestApi {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly clientName = 'mcp'
  ) {}

  async request<T>(method: string, path: string, options: { body?: unknown; query?: Record<string, unknown>; tool?: string } = {}): Promise<T> {
    const url = new URL(`${this.baseUrl.replace(/\/$/, '')}/api/v1${path}`)
    for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        'x-relaynest-client': this.clientName,
        ...(options.tool ? { 'x-relaynest-mcp-tool': options.tool } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(60_000),
    })
    if (res.status === 204) return undefined as T
    const contentType = res.headers.get('content-type') ?? ''
    if (!res.ok) {
      const body = contentType.includes('json') ? ((await res.json()) as { errors?: Array<{ message: string; code: string }> }) : null
      const first = body?.errors?.[0]
      throw new RelaynestApiError(first?.message ?? `Relaynest API returned ${res.status}`, res.status, first?.code)
    }
    if (contentType.includes('json')) return (await res.json()) as T
    return Buffer.from(await res.arrayBuffer()) as T
  }

  self(): Promise<TokenInfo> {
    return this.request<TokenInfo>('GET', '/token/self')
  }
}
