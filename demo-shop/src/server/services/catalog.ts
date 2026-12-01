import { notFound } from '../../domain/errors.ts';
import type { PageRange } from '../../domain/ranges.ts';
import { traced } from '../../telemetry/traced.ts';
import { Cache } from '../cache.ts';
import type { Db } from '../db.ts';
import { ratingFor } from './reviews.ts';

const categoryCache = new Cache<{ slug: string; name: string }[]>(5_000, 4);

export const listCategories = traced('catalog.listCategories', async function listCategories(db: Db) {
  const known = categoryCache.get('all');
  if (known) return known;
  const rows = await db.category.findMany({ orderBy: { slug: 'asc' } });
  categoryCache.set('all', rows);
  return rows;
});

export const listProducts = traced('catalog.listProducts', async function listProducts(db: Db, category: string | null, range: PageRange) {
  const where = category ? { categorySlug: category } : {};
  const [items, total] = await Promise.all([db.product.findMany({ where, orderBy: { sku: 'asc' }, ...range }), db.product.count({ where })]);
  return { items: items.map((item) => ({ sku: item.sku, name: item.name, priceCents: item.priceCents, category: item.categorySlug })), total };
});

export const searchProducts = traced('catalog.searchProducts', async function searchProducts(db: Db, query: string) {
  const term = query.trim();
  if (term.length < 2) return { items: [] };
  const items = await db.product.findMany({ where: { name: { contains: term, mode: 'insensitive' } }, orderBy: { sku: 'asc' }, take: 20 });
  return { items: items.map((item) => ({ sku: item.sku, name: item.name, priceCents: item.priceCents })) };
});

export const productDetail = traced('catalog.productDetail', async function productDetail(db: Db, sku: string) {
  const product = await db.product.findUnique({ where: { sku }, include: { stock: true, category: true } });
  if (!product) throw notFound('That product');
  const rating = await ratingFor(db, sku);
  return { sku: product.sku, name: product.name, priceCents: product.priceCents, category: product.category.name, inStock: (product.stock?.onHand ?? 0) > 0, rating };
});
