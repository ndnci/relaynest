'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * Renders already-sanitized email HTML inside a sandboxed iframe: scripts are
 * disabled (no allow-scripts) and a CSP blocks remote content unless allowed.
 */
export function MailBody({ html, allowRemote, dark }: { html: string; allowRemote: boolean; dark: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(200)
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${window.location.origin} ${allowRemote ? 'https: http:' : ''}; font-src data:;`
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{margin:0;padding:4px;font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:${dark ? '#e9ecef' : '#212529'};background:transparent;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}a{color:#4474f0}</style></head><body>${html}</body></html>`
  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    const resize = () => setHeight(Math.min(Math.max(frame.contentDocument?.body?.scrollHeight ?? 200, 120) + 16, 4000))
    frame.addEventListener('load', resize)
    return () => frame.removeEventListener('load', resize)
  }, [html])
  return <iframe ref={ref} title="message" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} style={{ width: '100%', height, border: 0 }} />
}
