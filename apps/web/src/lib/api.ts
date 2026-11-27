/** Browser client for the Relaynest API through the same-origin /api proxy. */
export interface ApiErrorItem {
  code: string
  message: string
  field?: string
  details?: unknown
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errors: ApiErrorItem[]
  ) {
    super(message)
  }

  get code() {
    return this.errors[0]?.code
  }

  fieldErrors(): Record<string, string> {
    return Object.fromEntries(this.errors.filter((e) => e.field).map((e) => [e.field!, e.message]))
  }
}

const WORKSPACE_KEY = 'relaynest.workspace'

export function getWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(WORKSPACE_KEY)
  } catch {
    return null
  }
}

export function setWorkspaceId(id: string) {
  try {
    window.localStorage.setItem(WORKSPACE_KEY, id)
  } catch {
    // storage unavailable: the API falls back to the first workspace
  }
}

function xsrfToken(): string | undefined {
  const match = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
  return match ? decodeURIComponent(match.slice('XSRF-TOKEN='.length)) : undefined
}

export interface RequestOptions {
  method?: string
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  headers?: Record<string, string>
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(`/api/v1${path}`, window.location.origin)
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET')
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  const workspace = getWorkspaceId()
  if (workspace) headers['x-workspace-id'] = workspace
  if (method !== 'GET') {
    // Make sure the XSRF cookie exists before the first mutation.
    if (!xsrfToken()) await fetch('/api/v1/auth/status', { credentials: 'same-origin' })
    const token = xsrfToken()
    if (token) headers['x-xsrf-token'] = token
  }
  const res = await fetch(url, { method, headers, credentials: 'same-origin', body: options.body !== undefined ? JSON.stringify(options.body) : undefined })
  if (res.status === 204) return undefined as T
  const type = res.headers.get('content-type') ?? ''
  const payload = type.includes('json') ? await res.json() : await res.text()
  if (!res.ok) {
    const errors: ApiErrorItem[] = (payload as { errors?: ApiErrorItem[] })?.errors ?? [{ code: 'http_error', message: `HTTP ${res.status}` }]
    throw new ApiError(errors[0]?.message ?? `HTTP ${res.status}`, res.status, errors)
  }
  return payload as T
}

export function downloadUrl(path: string) {
  return `/api/v1${path}`
}
