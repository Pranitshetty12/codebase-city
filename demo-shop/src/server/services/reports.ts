import { sum } from '../../domain/money.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';
import { Slots } from '../slots.ts';
import { withDeadline } from '../deadline.ts';

const slots = new Slots(8, 250);
const REPORT_DEADLINE_MS = 1500;

/** Reports are heavy, so only a few run at once. */
async function inSlot<T>(work: () => Promise<T>): Promise<T> {
  const release = await slots.acquire();
  try {
    return await withDeadline('report', REPORT_DEADLINE_MS, work());
  } finally {
    release();
  }
}

export const salesReport = traced('reports.salesReport', async function salesReport(db: Db, category: string | null) {
  return inSlot(async () => {
    const products = await db.product.findMany({ where: category ? { categorySlug: category } : {}, select: { sku: true, categorySlug: true } });
    const totals = await db.orderItem.groupBy({ by: ['sku'], where: { sku: { in: products.map((product) => product.sku) } }, _sum: { quantity: true } });
    const bySku = new Map(totals.map((row) => [row.sku, row._sum.quantity ?? 0]));
    const categories = new Map<string, number>();
    for (const product of products) categories.set(product.categorySlug, (categories.get(product.categorySlug) ?? 0) + (bySku.get(product.sku) ?? 0));
    return { units: sum([...bySku.values()]), categories: [...categories].map(([slug, units]) => ({ slug, units })) };
  });
});

export const stockReport = traced('reports.stockReport', async function stockReport(db: Db) {
  return inSlot(async () => {
    const rows = await db.stock.findMany({ include: { product: { select: { priceCents: true } } } });
    return { valueCents: sum(rows.map((row) => row.onHand * row.product.priceCents)), items: rows.length };
  });
});

export const taxReport = traced('reports.taxReport', async function taxReport(db: Db) {
  return inSlot(async () => {
    const result = await db.order.aggregate({ _sum: { taxCents: true, totalCents: true }, _count: true });
    const total = result._sum.totalCents ?? 0;
    const tax = result._sum.taxCents ?? 0;
    return { orders: result._count, taxCents: tax, shareOfTotal: total === 0 ? 0 : Math.round((tax / total) * 1000) / 1000 };
  });
});
