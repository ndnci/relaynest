/** SPF helpers: parsing, safe merging and lookup-limit estimation. */

export interface ParsedSpf {
  version: 'spf1'
  mechanisms: string[]
  /** Terminal `all` mechanism, e.g. `~all`. */
  all: string | null
  redirect: string | null
}

export function isSpfRecord(txt: string): boolean {
  return /^v=spf1(\s|$)/i.test(txt.trim())
}

export function findSpfRecords(txtRecords: string[]): string[] {
  return txtRecords.filter(isSpfRecord)
}

export function parseSpf(record: string): ParsedSpf {
  const terms = record.trim().split(/\s+/).slice(1)
  const mechanisms: string[] = []
  let all: string | null = null
  let redirect: string | null = null
  for (const term of terms) {
    if (/^[+\-~?]?all$/i.test(term)) all = term.toLowerCase()
    else if (/^redirect=/i.test(term)) redirect = term.slice('redirect='.length)
    else mechanisms.push(term)
  }
  return { version: 'spf1', mechanisms, all, redirect }
}

/** Counts mechanisms that trigger DNS lookups (RFC 7208 limit: 10). */
export function countSpfLookups(record: string): number {
  const parsed = parseSpf(record)
  let count = parsed.redirect ? 1 : 0
  for (const m of parsed.mechanisms) {
    if (/^[+\-~?]?(include:|a\b|a:|a\/|mx\b|mx:|mx\/|ptr|exists:)/i.test(m)) count++
  }
  return count
}

export interface SpfMergeResult {
  record: string
  changed: boolean
  warnings: string[]
}

/**
 * Merges authorization mechanisms into an existing SPF record without creating a
 * second record. If no record exists, a new one ending with `~all` is proposed.
 */
export function mergeSpf(existing: string | null, additions: string[]): SpfMergeResult {
  const warnings: string[] = []
  if (!existing) {
    const record = ['v=spf1', ...unique(additions), '~all'].join(' ')
    return { record, changed: true, warnings }
  }
  const parsed = parseSpf(existing)
  const present = new Set(parsed.mechanisms.map((m) => m.toLowerCase().replace(/^\+/, '')))
  const toAdd = unique(additions).filter((m) => !present.has(m.toLowerCase()))
  if (toAdd.length === 0) return { record: existing.trim(), changed: false, warnings }
  if (parsed.redirect) {
    warnings.push(
      'The existing SPF record uses a redirect modifier; mechanisms were added before it, but review the delegated policy as well.'
    )
  }
  const parts = ['v=spf1', ...parsed.mechanisms, ...toAdd]
  if (parsed.redirect && !parsed.all) parts.push(`redirect=${parsed.redirect}`)
  parts.push(parsed.all ?? (parsed.redirect ? '' : '~all'))
  const record = parts.filter(Boolean).join(' ')
  const lookups = countSpfLookups(record)
  if (lookups > 10) {
    warnings.push(`The merged SPF record needs ${lookups} DNS lookups; the SPF limit is 10 and receivers may reject it.`)
  }
  if (parsed.all === '+all') warnings.push('The existing SPF record ends with +all, which authorizes every server. Consider ~all or -all.')
  return { record, changed: true, warnings }
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}
