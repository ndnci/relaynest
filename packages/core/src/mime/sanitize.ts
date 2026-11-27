import sanitizeHtml from 'sanitize-html'

export interface SanitizeResult {
  html: string
  blockedRemoteResources: number
}

/**
 * Sanitizes untrusted email HTML for display. Scripts, event handlers, forms,
 * iframes and dangerous URLs are removed. Remote images are blocked unless
 * explicitly allowed; `cid:` inline images are rewritten through `resolveCid`.
 */
export function sanitizeEmailHtml(
  html: string,
  options: { allowRemoteImages?: boolean; resolveCid?: (cid: string) => string | null } = {}
): SanitizeResult {
  let blockedRemoteResources = 0
  const result = sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'font', 'center', 'span', 'colgroup', 'col'],
    disallowedTagsMode: 'discard',
    allowedAttributes: {
      '*': ['style', 'align', 'valign', 'width', 'height', 'bgcolor', 'color', 'dir', 'title', 'class'],
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'style'],
      td: ['colspan', 'rowspan', 'style', 'align', 'valign', 'width', 'bgcolor'],
      th: ['colspan', 'rowspan', 'style', 'align', 'valign', 'width', 'bgcolor'],
      table: ['border', 'cellpadding', 'cellspacing', 'width', 'style', 'align', 'bgcolor'],
      font: ['color', 'face', 'size'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'cid', 'data'],
    allowedSchemesByTag: { img: ['http', 'https', 'cid', 'data'], a: ['http', 'https', 'mailto', 'tel'] },
    allowProtocolRelative: false,
    parseStyleAttributes: true,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' },
      }),
      img: (tagName, attribs) => {
        const src = attribs.src ?? ''
        if (src.startsWith('cid:')) {
          const resolved = options.resolveCid?.(src.slice(4)) ?? null
          return resolved ? { tagName, attribs: { ...attribs, src: resolved } } : { tagName, attribs: { alt: attribs.alt ?? '' } }
        }
        if (src.startsWith('data:image/')) return { tagName, attribs }
        if (/^https?:/i.test(src) && !options.allowRemoteImages) {
          blockedRemoteResources++
          return { tagName, attribs: { alt: attribs.alt ?? '', 'data-blocked-src': '' } }
        }
        return { tagName, attribs }
      },
    },
  })
  // Strip url(...) references in inline styles to prevent remote loads via CSS.
  const html2 = options.allowRemoteImages
    ? result
    : result.replace(/url\(\s*(['"]?)(https?:)?\/\/[^)]*\)/gi, () => {
        blockedRemoteResources++
        return 'none'
      })
  return { html: html2, blockedRemoteResources }
}
