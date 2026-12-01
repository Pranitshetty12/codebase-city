import { describe, expect, it } from 'vitest';
import { shippingFor } from '../src/domain/shipping.ts';
import { taxForLine, taxForLines } from '../src/domain/tax.ts';
import { pageRange } from '../src/domain/ranges.ts';

describe('tax', () => {
  const rates = new Map([['standard', 20], ['books', 0]]);

  it('adds up every line', () => {
    expect(taxForLines([{ netCents: 1000, taxClass: 'standard' }, { netCents: 700, taxClass: 'books' }], rates)).toBe(200);
  });

  it('refuses a class it does not know', () => {
    expect(() => taxForLine(100, 'luxury', rates)).toThrow('luxury');
  });
});

describe('shipping', () => {
  it('charges by weight', () => {
    expect(shippingFor(800, 1000, 'north')).toBe(395);
    expect(shippingFor(1500, 1000, 'north')).toBe(595);
  });

  it('is free above the limit, except for the islands', () => {
    expect(shippingFor(800, 7500, 'north')).toBe(0);
    expect(shippingFor(800, 7500, 'islands')).toBe(450);
  });
});

describe('page range', () => {
  it('reads a page', () => {
    expect(pageRange({ page: '3', size: '10' })).toEqual({ skip: 20, take: 10 });
  });

  it('refuses nonsense', () => {
    expect(() => pageRange({ page: '0' })).toThrow();
    expect(() => pageRange({ size: '900' })).toThrow();
  });
});
