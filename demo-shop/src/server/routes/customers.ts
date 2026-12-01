import type { FastifyInstance } from 'fastify';
import { invalid } from '../../domain/errors.ts';
import type { Db } from '../db.ts';
import { customerProfile, customerOrders } from '../services/customers.ts';

function customerId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw invalid('The customer id must be a number');
  return id;
}

export function customerRoutes(app: FastifyInstance, db: Db): void {
  app.get<{ Params: { id: string } }>('/api/customers/:id', async (request) => customerProfile(db, customerId(request.params.id)));
  app.get<{ Params: { id: string } }>('/api/customers/:id/orders', async (request) => customerOrders(db, customerId(request.params.id)));
}
