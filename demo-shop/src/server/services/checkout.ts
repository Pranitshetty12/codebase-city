import { conflict, invalid } from '../../domain/errors.ts';
import { authorise } from '../../providers/payments.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';
import { loadCart } from './carts.ts';
import { reserveStock } from './inventory.ts';
import { createInvoice } from './invoices.ts';
import { createOrder } from './orders.ts';
import { priceCart } from './pricing.ts';

/** Turns a basket into a paid order with an invoice. */
export const checkout = traced('checkout.checkout', async function checkout(db: Db, cartId: string, paymentMethod: string) {
  const cart = await loadCart(db, cartId);
  if (cart.status !== 'open') throw conflict('This basket has already been paid for');
  if (cart.items.length === 0) throw invalid('The basket is empty');
  const price = await priceCart(db, cart);
  const reference = await authorise(paymentMethod, price.totalCents);
  const order = await db.$transaction(async (tx) => {
    await reserveStock(tx, cart.items);
    const created = await createOrder(tx, cart, price, reference);
    await createInvoice(tx, created.id, cart.customer);
    await tx.cart.update({ where: { id: cartId }, data: { status: 'paid' } });
    return created;
  });
  return { orderId: order.id, totalCents: price.totalCents };
});
