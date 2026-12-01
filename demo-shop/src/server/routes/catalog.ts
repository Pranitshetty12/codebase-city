import type { FastifyInstance } from 'fastify';
import { pageRange } from '../../domain/ranges.ts';
import { positiveInt } from '../../domain/validation.ts';
import type { Db } from '../db.ts';
import { listCategories, listProducts, productDetail, searchProducts } from '../services/catalog.ts';
import { recommend } from '../services/recommendations.ts';
import { addReview } from '../services/reviews.ts';

export function catalogRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/categories', async () => listCategories(db));

  app.get<{ Querystring: { category?: string; page?: string; size?: string } }>('/api/products', async (request) => {
    return listProducts(db, request.query.category ?? null, pageRange(request.query));
  });

  app.get<{ Querystring: { q?: string } }>('/api/search', async (request) => searchProducts(db, request.query.q ?? ''));

  app.get<{ Params: { sku: string } }>('/api/products/:sku', async (request) => productDetail(db, request.params.sku));

  app.get<{ Params: { sku: string } }>('/api/products/:sku/recommendations', async (request) => recommend(db, request.params.sku));

  app.post<{ Params: { sku: string }; Body: { rating?: unknown; body?: unknown } }>('/api/products/:sku/reviews', async (request, reply) => {
    const review = await addReview(db, request.params.sku, positiveInt(request.body?.rating, 'rating', 5), String(request.body?.body ?? ''));
    return reply.status(201).send(review);
  });
}
