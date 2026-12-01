import { traced } from '../telemetry/traced.ts';

/** Stands in for a mail list. The list is full now and then, which nobody needs to act on. */
let calls = 0;

export const joinList = traced('mailer.joinList', async function joinList(source: string): Promise<void> {
  calls++;
  if (calls % 4 === 0) throw new Error(`The mail list is busy, ${source} will be retried`);
});
