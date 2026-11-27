/** Lower-cases and trims an email address; returns null when invalid. */
export function normalizeEmail(value: string): string | null {
  const trimmed = value.trim().toLowerCase()
  const match = /^([^\s@<>()[\],;:"]+)@([a-z0-9.-]+\.[a-z0-9-]{2,})$/i.exec(trimmed)
  if (!match) return null
  return trimmed
}

export function splitEmail(value: string): { local: string; domain: string } | null {
  const normalized = normalizeEmail(value)
  if (!normalized) return null
  const at = normalized.lastIndexOf('@')
  return { local: normalized.slice(0, at), domain: normalized.slice(at + 1) }
}

/** Extracts the bare address from `"Name" <addr@x>` or returns the input. */
export function extractAddress(value: string): string {
  const match = /<([^>]+)>/.exec(value)
  return (match?.[1] ?? value).trim()
}
