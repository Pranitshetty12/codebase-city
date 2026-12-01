import type { FastifyInstance } from 'fastify';
import { positiveInt } from '../../domain/validation.ts';
import type { Db } from '../db.ts';
import { lowStock, receiveStock, stockLevels } from '../services/inventory.ts';

export function inventoryRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/inventory', async () => stockLevels(db));
  app.get('/api/inventory/low', async () => lowStock(db));
  app.post<{ Params: { sku: string }; Body: { quantity?: unknown } }>('/api/inventory/:sku/receive', async (request) => {
    return receiveStock(db, request.params.sku, positiveInt(request.body?.quantity, 'quantity'));
  });
}
