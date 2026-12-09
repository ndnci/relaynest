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

async function requestHeaders(method: string, hasBody: boolean, extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { accept: 'application/json', ...extra }
  // API errors follow the language chosen in the UI, not only the browser's.
  if (typeof document !== 'undefined' && document.documentElement.lang) headers['accept-language'] = document.documentElement.lang
  if (hasBody) headers['content-type'] = 'application/json'
  const workspace = getWorkspaceId()
  if (workspace) headers['x-workspace-id'] = workspace
  if (method !== 'GET') {
    // Make sure the XSRF cookie exists before the first mutation.
    if (!xsrfToken()) await fetch('/api/v1/auth/status', { credentials: 'same-origin' })
    const token = xsrfToken()
    if (token) headers['x-xsrf-token'] = token
  }
  return headers
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(`/api/v1${path}`, window.location.origin)
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET')
  const headers = await requestHeaders(method, options.body !== undefined, options.headers)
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

/** POSTs a JSON body and calls `onEvent` for each server-sent event (one JSON object per `data:` line). */
export async function apiStream<E>(path: string, body: unknown, onEvent: (event: E) => void, signal?: AbortSignal): Promise<void> {
  const headers = await requestHeaders('POST', true, { accept: 'text/event-stream' })
  const res = await fetch(`/api/v1${path}`, { method: 'POST', headers, credentials: 'same-origin', body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) {
    const payload = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null
    const errors: ApiErrorItem[] = (payload as { errors?: ApiErrorItem[] } | null)?.errors ?? [{ code: 'http_error', message: `HTTP ${res.status}` }]
    throw new ApiError(errors[0]?.message ?? `HTTP ${res.status}`, res.status, errors)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let index: number
    while ((index = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      for (const line of chunk.split('\n')) if (line.startsWith('data:')) onEvent(JSON.parse(line.slice(5).trim()) as E)
    }
  }
}
