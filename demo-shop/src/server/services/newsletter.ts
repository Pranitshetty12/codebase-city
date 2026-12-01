import { trace } from '@opentelemetry/api';
import { joinList } from '../../providers/mailer.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

/** Saves the address first. The mail list is told afterwards and may be told again later. */
export const subscribe = traced('newsletter.subscribe', async function subscribe(db: Db, email: string, source: string): Promise<'joined' | 'queued'> {
  await db.subscriber.upsert({ where: { email }, create: { email, source }, update: { source } });
  try {
    await joinList(source);
    return 'joined';
  } catch (error) {
    trace.getActiveSpan()?.recordException(error as Error);
    return 'queued';
  }
});
