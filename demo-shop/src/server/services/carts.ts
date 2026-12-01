import { randomUUID } from 'node:crypto';
import { refusal } from '../../domain/discounts.ts';
import { conflict, invalid, notFound } from '../../domain/errors.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

/** A cart with everything needed to price it. */
export const loadCart = traced('carts.loadCart', async function loadCart(db: Db, id: string) {
  const cart = await db.cart.findUnique({ where: { id }, include: { customer: true, items: { include: { product: true }, orderBy: { sku: 'asc' } } } });
  if (!cart) throw notFound('That basket');
  return cart;
});

export type LoadedCart = Awaited<ReturnType<typeof loadCart>>;

export function pricedLines(cart: LoadedCart) {
  return cart.items.map((item) => ({
    sku: item.sku,
    categorySlug: item.product.categorySlug,
    taxClass: item.product.taxClass,
    quantity: item.quantity,
    lineCents: item.product.priceCents * item.quantity,
  }));
}

export const createCart = traced('carts.createCart', async function createCart(db: Db, customerId: number) {
  const customer = await db.customer.findUnique({ where: { id: customerId } });
  if (!customer) throw notFound('That customer');
  const cart = await db.cart.create({ data: { id: randomUUID(), customerId } });
  return { id: cart.id, customerId };
});

export const cartView = traced('carts.cartView', async function cartView(db: Db, id: string) {
  const cart = await loadCart(db, id);
  return { id: cart.id, status: cart.status, discountCode: cart.discountCode, items: pricedLines(cart).map(({ sku, quantity, lineCents }) => ({ sku, quantity, lineCents })) };
});

export const addItem = traced('carts.addItem', async function addItem(db: Db, cartId: string, sku: string, quantity: number) {
  const [cart, product] = await Promise.all([db.cart.findUnique({ where: { id: cartId } }), db.product.findUnique({ where: { sku } })]);
  if (!cart) throw notFound('That basket');
  if (!product) throw notFound('That product');
  if (cart.status !== 'open') throw conflict('This basket has already been paid for');
  await db.cartItem.upsert({ where: { cartId_sku: { cartId, sku } }, create: { cartId, sku, quantity }, update: { quantity: { increment: quantity } } });
});

export const applyDiscount = traced('carts.applyDiscount', async function applyDiscount(db: Db, cartId: string, code: string) {
  const cart = await loadCart(db, cartId);
  const rule = await db.discount.findUnique({ where: { code } });
  if (!rule) throw invalid('That code does not exist');
  const reason = refusal(rule, pricedLines(cart));
  if (reason) throw invalid(reason);
  await db.cart.update({ where: { id: cartId }, data: { discountCode: code } });
});
