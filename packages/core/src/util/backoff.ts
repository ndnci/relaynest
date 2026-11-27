/** Exponential backoff with full jitter, capped at `maxMs`. */
export function backoffDelay(attempt: number, baseMs = 1000, maxMs = 15 * 60 * 1000, random = Math.random): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1))
  return Math.round(exp / 2 + random() * (exp / 2))
}
