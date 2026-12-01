import { trace } from '@opentelemetry/api';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

/** Picks three other products from the same shelf. */
const pickPeers = traced('recommendations.pickPeers', async function pickPeers(db: Db, sku: string) {
  const product = await db.product.findUnique({ where: { sku }, select: { categorySlug: true } });
  if (!product) return [];
  const peers = await db.product.findMany({ where: { categorySlug: product.categorySlug, NOT: { sku } }, orderBy: { sku: 'asc' }, take: 3 });
  if (peers.length === 0) throw new Error(`Nothing shares a shelf with ${sku}`);
  return peers.map((peer) => ({ sku: peer.sku, name: peer.name }));
});

/** Recommendations are optional. A failure leaves the list empty. */
export const recommend = traced('recommendations.recommend', async function recommend(db: Db, sku: string) {
  try {
    return { items: await pickPeers(db, sku) };
  } catch (error) {
    trace.getActiveSpan()?.recordException(error as Error);
    return { items: [] };
  }
});
