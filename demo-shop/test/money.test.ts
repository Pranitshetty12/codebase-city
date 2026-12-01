import { describe, expect, it } from 'vitest';
import { allocate, formatMoney, percentOf, sum } from '../src/domain/money.ts';

describe('money', () => {
  it('rounds percentages to a whole cent', () => {
    expect(percentOf(999, 10)).toBe(100);
    expect(percentOf(0, 20)).toBe(0);
  });

  it('splits without losing a cent', () => {
    for (const weights of [[1, 1, 1], [5, 0, 2], [100, 3], [7]]) {
      expect(sum(allocate(100, weights))).toBe(100);
    }
    expect(allocate(100, [0, 0])).toEqual([0, 0]);
  });

  it('gives nothing to a line with no weight', () => {
    expect(allocate(10, [3, 0, 3])[1]).toBe(0);
  });

  it('prints negative amounts', () => {
    expect(formatMoney(-105)).toBe('-£1.05');
    expect(formatMoney(120000)).toBe('£1200.00');
  });
});
