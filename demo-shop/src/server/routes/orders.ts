import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { invoiceFor } from '../services/invoices.ts';
import { orderDetail } from '../services/orders.ts';

export function orderRoutes(app: FastifyInstance, db: Db): void {
  app.get<{ Params: { id: string } }>('/api/orders/:id', async (request) => orderDetail(db, request.params.id));
  app.get<{ Params: { id: string } }>('/api/orders/:id/invoice', async (request) => invoiceFor(db, request.params.id));
}
