import type { NextRequest } from 'next/server'

/**
 * Same-origin reverse proxy to the Relaynest API (runtime-configurable with
 * API_INTERNAL_URL). It contains no business logic: it forwards the request,
 * cookies included, and refuses internal-only API paths.
 */
const API = (process.env.API_INTERNAL_URL ?? 'http://localhost:3333').replace(/\/$/, '')
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'proxy-authorization', 'te', 'trailer'])

export const dynamic = 'force-dynamic'

async function forward(request: NextRequest, ctx: RouteContext<'/api/[...path]'>) {
  const { path } = await ctx.params
  if (path[0] === 'internal') return new Response('Not found', { status: 404 })
  const target = `${API}/api/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`
  const headers = new Headers()
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value)
  })
  headers.set('x-forwarded-host', request.headers.get('host') ?? '')
  headers.set('x-forwarded-proto', request.nextUrl.protocol.replace(':', ''))
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor)
  const hasBody = !['GET', 'HEAD'].includes(request.method)
  let upstream: Response
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
      // @ts-expect-error Node fetch requires duplex for streamed request bodies.
      duplex: hasBody ? 'half' : undefined,
    })
  } catch {
    return Response.json({ errors: [{ code: 'api_unreachable', message: 'The Relaynest API is unreachable.' }] }, { status: 502 })
  }
  const responseHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase()) && key.toLowerCase() !== 'set-cookie' && key.toLowerCase() !== 'content-encoding') responseHeaders.set(key, value)
  })
  for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append('set-cookie', cookie)
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders })
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE, forward as HEAD }
