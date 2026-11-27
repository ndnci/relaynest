/** In-memory sliding-window counters (per gateway instance). */
export class SlidingWindow {
  readonly #hits = new Map<string, number[]>()

  constructor(private readonly windowMs: number) {}

  count(key: string, now = Date.now()): number {
    const list = (this.#hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    this.#hits.set(key, list)
    return list.length
  }

  hit(key: string, now = Date.now()): number {
    const list = (this.#hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    list.push(now)
    this.#hits.set(key, list)
    return list.length
  }

  reset(key: string) {
    this.#hits.delete(key)
  }
}
