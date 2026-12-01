import { conflict, notFound } from '../../domain/errors.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/** Takes stock for an order. Fails as a whole when any line is short. */
export const reserveStock = traced('inventory.reserveStock', async function reserveStock(tx: Tx, lines: readonly { sku: string; quantity: number }[]) {
  for (const line of lines) {
    const taken = await tx.stock.updateMany({ where: { sku: line.sku, onHand: { gte: line.quantity } }, data: { onHand: { decrement: line.quantity } } });
    if (taken.count === 0) throw conflict(`There is not enough ${line.sku} in stock`);
  }
  await tx.stockMovement.createMany({ data: lines.map((line) => ({ sku: line.sku, change: -line.quantity, reason: 'order' })) });
});

export const stockLevels = traced('inventory.stockLevels', async function stockLevels(db: Db) {
  const rows = await db.stock.findMany({ orderBy: { sku: 'asc' }, include: { product: { select: { name: true } } } });
  return { items: rows.map((row) => ({ sku: row.sku, name: row.product.name, onHand: row.onHand, reorderPoint: row.reorderPoint })) };
});

export const lowStock = traced('inventory.lowStock', async function lowStock(db: Db) {
  const rows = await db.stock.findMany({ orderBy: { onHand: 'asc' }, take: 20 });
  return { items: rows.filter((row) => row.onHand <= row.reorderPoint).map((row) => ({ sku: row.sku, onHand: row.onHand })) };
});

export const receiveStock = traced('inventory.receiveStock', async function receiveStock(db: Db, sku: string, quantity: number) {
  const stock = await db.stock.findUnique({ where: { sku } });
  if (!stock) throw notFound('That product');
  const [updated] = await db.$transaction([
    db.stock.update({ where: { sku }, data: { onHand: { increment: quantity } } }),
    db.stockMovement.create({ data: { sku, change: quantity, reason: 'delivery' } }),
  ]);
  return { sku, onHand: updated.onHand };
});
