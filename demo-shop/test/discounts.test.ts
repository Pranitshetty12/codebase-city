import { describe, expect, it } from 'vitest';
import { discountLines, refusal } from '../src/domain/discounts.ts';
import type { DiscountRule, PricedLine } from '../src/domain/discounts.ts';

const line = (categorySlug: string, lineCents: number): PricedLine => ({ sku: categorySlug, categorySlug, taxClass: 'standard', quantity: 1, lineCents });
const rule = (extra: Partial<DiscountRule>): DiscountRule => ({ code: 'X', kind: 'percent', value: 10, minSpendCents: 0, categorySlug: null, active: true, ...extra });

describe('discounts', () => {
  it('takes a percentage across every line', () => {
    expect(discountLines(rule({}), [line('pens', 1000), line('bags', 500)])).toEqual([100, 50]);
  });

  it('keeps a category code on its own lines', () => {
    expect(discountLines(rule({ categorySlug: 'pens', value: 20 }), [line('pens', 1000), line('bags', 500)])).toEqual([200, 0]);
  });

  it('never takes more than the basket', () => {
    expect(discountLines(rule({ kind: 'amount', value: 900 }), [line('pens', 400)])).toEqual([400]);
  });

  it('explains a refusal', () => {
    expect(refusal(rule({ active: false }), [])).toContain('ended');
    expect(refusal(rule({ minSpendCents: 5000 }), [line('pens', 100)])).toContain('minimum');
    expect(refusal(rule({ categorySlug: 'books' }), [line('pens', 100)])).toContain('qualifies');
  });

  it('gives nothing without a rule', () => {
    expect(discountLines(null, [line('pens', 100)])).toEqual([0]);
  });
});
