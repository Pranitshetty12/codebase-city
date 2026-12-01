import type { FastifyInstance } from 'fastify';
import { email, text } from '../../domain/validation.ts';
import type { Db } from '../db.ts';
import { subscribe } from '../services/newsletter.ts';

export function newsletterRoutes(app: FastifyInstance, db: Db): void {
  app.post<{ Body: { email?: unknown; source?: unknown } }>('/api/newsletter', async (request, reply) => {
    const status = await subscribe(db, email(request.body?.email), text(request.body?.source, 'source', 40));
    return reply.status(202).send({ status });
  });
}
