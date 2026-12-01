import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/server/app.ts';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
});
afterAll(async () => app.close());

const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });

async function basket(customerId: number, items: [string, number][]): Promise<string> {
  const cart = (await post('/api/carts', { customerId })).json();
  for (const [sku, quantity] of items) await post(`/api/carts/${cart.id}/items`, { sku, quantity });
  return cart.id;
}

describe('catalogue', () => {
  it('lists products by page', async () => {
    const body = (await app.inject('/api/products?size=5')).json();
    expect(body.items).toHaveLength(5);
    expect(body.total).toBe(30);
  });

  it('shows one product', async () => {
    expect((await app.inject('/api/products/PEN-01')).json()).toMatchObject({ sku: 'PEN-01', inStock: true });
    expect((await app.inject('/api/products/NOPE')).statusCode).toBe(404);
  });

  it('finds products by name', async () => {
    expect((await app.inject('/api/search?q=ink')).json().items.length).toBeGreaterThan(0);
  });

  it('leaves recommendations empty when a shelf has one product', async () => {
    const response = await app.inject('/api/products/ARC-01/recommendations');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [] });
  });
});

describe('basket and checkout', () => {
  it('prices a basket', async () => {
    const id = await basket(2, [['PEN-01', 2]]);
    const quote = (await app.inject(`/api/carts/${id}/quote`)).json();
    expect(quote.totalCents).toBe(quote.subtotalCents - quote.discountCents + quote.taxCents + quote.shippingCents);
  });

  it('applies a code and refuses an ended one', async () => {
    const id = await basket(2, [['PEN-01', 2]]);
    expect((await app.inject({ method: 'PUT', url: `/api/carts/${id}/discount`, payload: { code: 'INKWEEK' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PUT', url: `/api/carts/${id}/discount`, payload: { code: 'SUMMER' } })).statusCode).toBe(400);
  });

  it('turns a basket into an order with an invoice', async () => {
    const id = await basket(3, [['NOT-01', 1], ['BOO-01', 1]]);
    const paid = await post('/api/checkout', { cartId: id, paymentMethod: 'card' });
    expect(paid.statusCode).toBe(201);
    const { orderId } = paid.json();
    expect((await app.inject(`/api/orders/${orderId}`)).json().items).toHaveLength(2);
    expect((await app.inject(`/api/orders/${orderId}/invoice`)).json().total).toMatch(/^£/);
    expect((await post('/api/checkout', { cartId: id, paymentMethod: 'card' })).statusCode).toBe(409);
  });

  it('refuses an empty basket and an unknown payment method', async () => {
    const empty = await basket(3, []);
    expect((await post('/api/checkout', { cartId: empty, paymentMethod: 'card' })).statusCode).toBe(400);
    const full = await basket(3, [['NOT-01', 1]]);
    expect((await post('/api/checkout', { cartId: full, paymentMethod: 'shells' })).statusCode).toBe(400);
  });
});

describe('back office', () => {
  it('answers every report', async () => {
    for (const path of ['sales', 'sales?category=pens', 'stock', 'tax']) {
      expect((await app.inject(`/api/reports/${path}`)).statusCode).toBe(200);
    }
  });

  it('receives stock', async () => {
    const response = await post('/api/inventory/PEN-01/receive', { quantity: 5 });
    expect(response.json().onHand).toBeGreaterThan(5);
  });

  it('shows a customer with and without a company', async () => {
    expect((await app.inject('/api/customers/1')).json().company).toBeTruthy();
    expect((await app.inject('/api/customers/2')).json().company).toBeNull();
  });

  it('accepts a newsletter address', async () => {
    expect((await post('/api/newsletter', { email: 'reader@example.test', source: 'footer' })).statusCode).toBe(202);
    expect((await post('/api/newsletter', { email: 'nope', source: 'footer' })).statusCode).toBe(400);
  });
});
