import type { FastifyInstance } from 'fastify';
import { text } from '../../domain/validation.ts';
import type { Db } from '../db.ts';
import { withDeadline } from '../deadline.ts';
import { checkout } from '../services/checkout.ts';

const CHECKOUT_DEADLINE_MS = 1200;

export function checkoutRoutes(app: FastifyInstance, db: Db): void {
  app.post<{ Body: { cartId?: unknown; paymentMethod?: unknown } }>('/api/checkout', async (request, reply) => {
    const cartId = text(request.body?.cartId, 'cartId');
    const method = text(request.body?.paymentMethod, 'paymentMethod');
    const order = await withDeadline('checkout', CHECKOUT_DEADLINE_MS, checkout(db, cartId, method));
    return reply.status(201).send(order);
  });
}
