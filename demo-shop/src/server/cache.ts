/** A small cache with a time limit and a size limit. */
export class Cache<T> {
  readonly #entries = new Map<string, { value: T; until: number }>();
  readonly #ttlMs: number;
  readonly #limit: number;

  constructor(ttlMs: number, limit: number) {
    this.#ttlMs = ttlMs;
    this.#limit = limit;
  }

  get(key: string): T | undefined {
    const entry = this.#entries.get(key);
    if (!entry || entry.until < Date.now()) return undefined;
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.#entries.size >= this.#limit) this.#entries.delete(this.#entries.keys().next().value!);
    this.#entries.set(key, { value, until: Date.now() + this.#ttlMs });
  }

  clear(): void {
    this.#entries.clear();
  }
}
