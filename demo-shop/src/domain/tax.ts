import { percentOf, sum } from './money.ts';

export type RateTable = ReadonlyMap<string, number>;

export function taxForLine(netCents: number, taxClass: string, rates: RateTable): number {
  const rate = rates.get(taxClass);
  if (rate === undefined) throw new Error(`No tax rate for class ${taxClass}`);
  return percentOf(netCents, rate);
}

export function taxForLines(lines: readonly { netCents: number; taxClass: string }[], rates: RateTable): number {
  return sum(lines.map((line) => taxForLine(line.netCents, line.taxClass, rates)));
}
