import { ShopError } from '../domain/errors.ts';

/** A fixed number of places for heavy work. A caller that finds none waits, then is turned away. */
export class Slots {
  readonly #size: number;
  readonly #waitMs: number;
  #taken = 0;

  constructor(size: number, waitMs: number) {
    this.#size = size;
    this.#waitMs = waitMs;
  }

  get taken(): number {
    return this.#taken;
  }

  async acquire(): Promise<() => void> {
    const until = Date.now() + this.#waitMs;
    while (this.#taken >= this.#size) {
      if (Date.now() > until) throw new ShopError(503, 'busy', 'All report slots are in use');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    this.#taken++;
    let released = false;
    return () => {
      if (!released) this.#taken--;
      released = true;
    };
  }
}
