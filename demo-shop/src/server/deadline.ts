import { ShopError } from '../domain/errors.ts';

export class DeadlineError extends ShopError {
  constructor(what: string, ms: number) {
    super(504, 'deadline', `${what} did not finish within ${ms} ms`);
    this.name = 'DeadlineError';
  }
}

/** Gives up waiting after a fixed time. The work itself is not cancelled. */
export async function withDeadline<T>(what: string, ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError(what, ms)), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}
