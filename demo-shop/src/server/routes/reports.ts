import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { salesReport, stockReport, taxReport } from '../services/reports.ts';

export function reportRoutes(app: FastifyInstance, db: Db): void {
  app.get<{ Querystring: { category?: string } }>('/api/reports/sales', async (request) => salesReport(db, request.query.category ?? null));
  app.get('/api/reports/stock', async () => stockReport(db));
  app.get('/api/reports/tax', async () => taxReport(db));
}
