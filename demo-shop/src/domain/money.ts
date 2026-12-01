export const percentOf = (cents: number, percent: number): number => Math.round((cents * percent) / 100);

export const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}£${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

/** Splits an amount over weights so that the parts always add up to the whole. */
export function allocate(total: number, weights: readonly number[]): number[] {
  const all = sum(weights);
  if (all === 0) return weights.map(() => 0);
  const parts = weights.map((weight) => Math.floor((total * weight) / all));
  let left = total - sum(parts);
  for (let i = 0; left > 0; i = (i + 1) % parts.length) {
    if (weights[i]! > 0) {
      parts[i]! += 1;
      left--;
    }
  }
  return parts;
}
