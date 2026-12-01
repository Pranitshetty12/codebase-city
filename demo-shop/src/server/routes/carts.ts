import type { FastifyInstance } from 'fastify';
import { positiveInt, text } from '../../domain/validation.ts';
import type { Db } from '../db.ts';
import { addItem, applyDiscount, cartView, createCart } from '../services/carts.ts';
import { quoteCart } from '../services/pricing.ts';

export function cartRoutes(app: FastifyInstance, db: Db): void {
  app.post<{ Body: { customerId?: unknown } }>('/api/carts', async (request, reply) => {
    const cart = await createCart(db, positiveInt(request.body?.customerId, 'customerId', 1_000_000));
    return reply.status(201).send(cart);
  });

  app.get<{ Params: { id: string } }>('/api/carts/:id', async (request) => cartView(db, request.params.id));

  app.post<{ Params: { id: string }; Body: { sku?: unknown; quantity?: unknown } }>('/api/carts/:id/items', async (request, reply) => {
    await addItem(db, request.params.id, text(request.body?.sku, 'sku'), positiveInt(request.body?.quantity, 'quantity', 99));
    return reply.status(201).send(await cartView(db, request.params.id));
  });

  app.put<{ Params: { id: string }; Body: { code?: unknown } }>('/api/carts/:id/discount', async (request) => {
    await applyDiscount(db, request.params.id, text(request.body?.code, 'code', 40));
    return cartView(db, request.params.id);
  });

  app.get<{ Params: { id: string } }>('/api/carts/:id/quote', async (request) => quoteCart(db, request.params.id));
}
