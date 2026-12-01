import { invalid } from './errors.ts';

export interface PageRange {
  skip: number;
  take: number;
}

/** Reads page and size from a query string. */
export function pageRange(query: { page?: string; size?: string }): PageRange {
  const page = query.page === undefined ? 1 : Number(query.page);
  const size = query.size === undefined ? 12 : Number(query.size);
  if (!Number.isInteger(page) || page < 1 || page > 500) throw invalid('page must be from 1 to 500');
  if (!Number.isInteger(size) || size < 1 || size > 50) throw invalid('size must be from 1 to 50');
  return { skip: (page - 1) * size, take: size };
}
