import { notFound } from '../../domain/errors.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

export const ratingFor = traced('reviews.ratingFor', async function ratingFor(db: Db, sku: string) {
  const result = await db.review.aggregate({ where: { sku }, _avg: { rating: true }, _count: true });
  const average = result._avg.rating;
  return average === null ? null : { average: Math.round(average * 10) / 10, count: result._count };
});

export const addReview = traced('reviews.addReview', async function addReview(db: Db, sku: string, rating: number, body: string) {
  const product = await db.product.findUnique({ where: { sku }, select: { sku: true } });
  if (!product) throw notFound('That product');
  const review = await db.review.create({ data: { sku, rating, body: body.slice(0, 1000) } });
  return { id: review.id, rating: review.rating };
});
