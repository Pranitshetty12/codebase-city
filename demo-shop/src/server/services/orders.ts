import { randomUUID } from 'node:crypto';
import { notFound } from '../../domain/errors.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';
import type { LoadedCart } from './carts.ts';

type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

export interface Price {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  shippingCents: number;
  totalCents: number;
}

export const createOrder = traced('orders.createOrder', async function createOrder(tx: Tx, cart: LoadedCart, price: Price, reference: string) {
  return tx.order.create({
    data: {
      id: randomUUID(),
      customerId: cart.customerId,
      ...price,
      items: { create: cart.items.map((item) => ({ sku: item.sku, quantity: item.quantity, priceCents: item.product.priceCents })) },
      payment: { create: { reference, amountCents: price.totalCents } },
    },
  });
});

export const orderDetail = traced('orders.orderDetail', async function orderDetail(db: Db, id: string) {
  const order = await db.order.findUnique({ where: { id }, include: { items: { include: { product: true }, orderBy: { sku: 'asc' } }, invoice: true } });
  if (!order) throw notFound('That order');
  return {
    id: order.id,
    status: order.status,
    totalCents: order.totalCents,
    invoice: order.invoice?.number ?? null,
    items: order.items.map((item) => ({ sku: item.sku, name: item.product.name, quantity: item.quantity, priceCents: item.priceCents })),
  };
});
