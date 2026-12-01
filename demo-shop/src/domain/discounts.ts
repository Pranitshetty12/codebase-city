import { allocate, percentOf, sum } from './money.ts';

export interface DiscountRule {
  code: string;
  kind: string;
  value: number;
  minSpendCents: number;
  categorySlug: string | null;
  active: boolean;
}

export interface PricedLine {
  sku: string;
  categorySlug: string;
  taxClass: string;
  quantity: number;
  lineCents: number;
}

/** Why a code cannot be used, or null when it can. */
export function refusal(rule: DiscountRule, lines: readonly PricedLine[]): string | null {
  if (!rule.active) return 'This code has ended';
  const subtotal = sum(lines.map((line) => line.lineCents));
  if (subtotal < rule.minSpendCents) return 'The basket is below the minimum spend';
  if (rule.categorySlug && !lines.some((line) => line.categorySlug === rule.categorySlug)) return 'Nothing in the basket qualifies';
  return null;
}

/** The discount for each line, in the same order as the lines. */
export function discountLines(rule: DiscountRule | null, lines: readonly PricedLine[]): number[] {
  if (!rule || refusal(rule, lines)) return lines.map(() => 0);
  const weights = lines.map((line) => (rule.categorySlug && line.categorySlug !== rule.categorySlug ? 0 : line.lineCents));
  const eligible = sum(weights);
  const total = rule.kind === 'percent' ? percentOf(eligible, rule.value) : Math.min(rule.value, eligible);
  return allocate(total, weights);
}
