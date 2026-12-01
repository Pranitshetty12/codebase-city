import { notFound } from '../../domain/errors.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

export const customerProfile = traced('customers.customerProfile', async function customerProfile(db: Db, id: number) {
  const customer = await db.customer.findUnique({ where: { id }, include: { _count: { select: { orders: true } } } });
  if (!customer) throw notFound('That customer');
  return { id: customer.id, name: customer.name, tier: customer.tier, company: customer.company?.toUpperCase() ?? null, orders: customer._count.orders };
});

export const customerOrders = traced('customers.customerOrders', async function customerOrders(db: Db, id: number) {
  const orders = await db.order.findMany({ where: { customerId: id }, orderBy: { id: 'asc' }, take: 20, include: { invoice: true } });
  return { items: orders.map((order) => ({ id: order.id, totalCents: order.totalCents, invoice: order.invoice?.number ?? null })) };
});
