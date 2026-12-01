import { discountLines } from '../../domain/discounts.ts';
import { sum } from '../../domain/money.ts';
import { shippingFor } from '../../domain/shipping.ts';
import { taxForLines } from '../../domain/tax.ts';
import { fetchRates } from '../../providers/tax-rates.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';
import { loadCart, pricedLines } from './carts.ts';
import type { LoadedCart } from './carts.ts';

/** Prices a loaded cart: discount first, then tax on the discounted lines, then shipping. */
export const priceCart = traced('pricing.priceCart', async function priceCart(db: Db, cart: LoadedCart) {
  const lines = pricedLines(cart);
  const rule = cart.discountCode ? await db.discount.findUnique({ where: { code: cart.discountCode } }) : null;
  const discounts = discountLines(rule, lines);
  const rates = await fetchRates(cart.customer.region);
  const net = lines.map((line, i) => ({ netCents: line.lineCents - discounts[i]!, taxClass: line.taxClass }));
  const subtotalCents = sum(lines.map((line) => line.lineCents));
  const discountCents = sum(discounts);
  const taxCents = taxForLines(net, rates);
  const weight = sum(cart.items.map((item) => item.product.weightGrams * item.quantity));
  const shippingCents = lines.length === 0 ? 0 : shippingFor(weight, subtotalCents - discountCents, cart.customer.region);
  return { subtotalCents, discountCents, taxCents, shippingCents, totalCents: subtotalCents - discountCents + taxCents + shippingCents };
});

export const quoteCart = traced('pricing.quoteCart', async function quoteCart(db: Db, cartId: string) {
  return priceCart(db, await loadCart(db, cartId));
});
