import { describe, expect, it } from 'vitest'
import { parseMime, buildMime, sanitizeEmailHtml, MimeTooLargeError, filterCustomHeaders, sanitizeFilename } from '../src/index.js'

describe('MIME build/parse', () => {
  it('round-trips a message with attachments and keeps BCC out of headers', async () => {
    const raw = await buildMime({
      from: 'Jobs <jobs@example.com>',
      to: ['alice@example.org'],
      bcc: ['hidden@example.org'],
      subject: 'Hello',
      text: 'Plain body',
      html: '<p>HTML body</p>',
      messageId: '<abc@example.com>',
      attachments: [{ filename: 'cv.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1.4') }],
    })
    expect(raw.toString()).not.toMatch(/hidden@example.org/)
    const parsed = await parseMime(raw)
    expect(parsed.subject).toBe('Hello')
    expect(parsed.messageId).toBe('<abc@example.com>')
    expect(parsed.from?.address).toBe('jobs@example.com')
    expect(parsed.attachments[0]).toMatchObject({ filename: 'cv.pdf', contentType: 'application/pdf', size: 8 })
    expect(parsed.attachments[0]!.sha256).toHaveLength(64)
  })

  it('enforces the size limit', async () => {
    await expect(parseMime(Buffer.alloc(100), { maxBytes: 10, maxAttachments: 1, maxHeaderCount: 10 })).rejects.toBeInstanceOf(MimeTooLargeError)
  })

  it('tolerates malformed MIME without throwing', async () => {
    const parsed = await parseMime(Buffer.from('Content-Type: multipart/mixed; boundary="x"\r\n\r\n--x\r\nbroken'))
    expect(parsed.subject).toBe('')
  })

  it('sanitizes dangerous attachment filenames', async () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('_.._etc_passwd')
    expect(sanitizeFilename('\u0000.bashrc')).toBe('bashrc')
  })

  it('drops protected custom headers', () => {
    expect(filterCustomHeaders({ 'X-Tag': 'a', From: 'evil@x.com', 'Bad Header': 'x', 'X-Inj': 'a\r\nBcc: x' })).toEqual({ 'X-Tag': 'a', 'X-Inj': 'a Bcc: x' })
  })
})

describe('sanitizeEmailHtml', () => {
  it('removes scripts, event handlers, iframes and javascript URLs', () => {
    const { html } = sanitizeEmailHtml('<p onclick="x()">Hi</p><script>alert(1)</script><iframe src="https://evil"></iframe><a href="javascript:alert(1)">x</a><form><input></form>')
    expect(html).not.toMatch(/script|onclick|iframe|javascript:|<form|<input/i)
    expect(html).toContain('<p>Hi</p>')
  })
  it('blocks remote images and CSS urls by default', () => {
    const r = sanitizeEmailHtml('<img src="https://tracker.example/p.gif"><div style="background:url(https://x.example/a.png)">x</div>')
    expect(r.html).not.toContain('tracker.example')
    expect(r.html).not.toContain('x.example')
    expect(r.blockedRemoteResources).toBe(2)
  })
  it('resolves cid images and hardens links', () => {
    const r = sanitizeEmailHtml('<img src="cid:logo"><a href="https://ok.example">ok</a>', { resolveCid: (cid) => `/api/att/${cid}` })
    expect(r.html).toContain('src="/api/att/logo"')
    expect(r.html).toContain('rel="noopener noreferrer nofollow"')
  })
})
