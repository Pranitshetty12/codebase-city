import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { ShopError } from '../domain/errors.ts';
import { traceRequests } from '../telemetry/requests.ts';
import { connect } from './db.ts';
import { cartRoutes } from './routes/carts.ts';
import { catalogRoutes } from './routes/catalog.ts';
import { checkoutRoutes } from './routes/checkout.ts';
import { customerRoutes } from './routes/customers.ts';
import { inventoryRoutes } from './routes/inventory.ts';
import { newsletterRoutes } from './routes/newsletter.ts';
import { orderRoutes } from './routes/orders.ts';
import { reportRoutes } from './routes/reports.ts';

/** Builds one independent app with its own database connection. */
export async function buildApp(databaseUrl = process.env.DATABASE_URL ?? ''): Promise<FastifyInstance> {
  const db = connect(databaseUrl);
  const app = Fastify();
  traceRequests(app);
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ShopError) return reply.status(error.status).send({ code: error.code, message: error.message });
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status < 500) return reply.status(status).send({ code: 'bad-request', message: (error as Error).message });
    return reply.status(500).send({ code: 'internal', message: 'Something went wrong' });
  });
  app.addHook('onClose', async () => db.$disconnect());
  app.get('/api/health', async () => ({ ok: true }));
  catalogRoutes(app, db);
  cartRoutes(app, db);
  checkoutRoutes(app, db);
  customerRoutes(app, db);
  inventoryRoutes(app, db);
  newsletterRoutes(app, db);
  orderRoutes(app, db);
  reportRoutes(app, db);
  return app;
}
