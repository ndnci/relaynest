/** Public documentation site; self-hosters can point it at their own copy. */
export const DOCS_URL = (process.env.NEXT_PUBLIC_DOCS_URL ?? 'https://ndnci.github.io/relaynest').replace(/\/$/, '')

export function docsUrl(path = ''): string {
  return path ? `${DOCS_URL}/${path.replace(/^\//, '')}` : `${DOCS_URL}/`
}
