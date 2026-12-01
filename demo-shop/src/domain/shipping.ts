const FREE_ABOVE_CENTS = 7500;
const BANDS = [
  { upToGrams: 1000, cents: 395 },
  { upToGrams: 5000, cents: 595 },
  { upToGrams: 30000, cents: 1250 },
];

const SURCHARGE: Record<string, number> = { islands: 450 };

export function shippingFor(weightGrams: number, spendCents: number, region: string): number {
  const surcharge = SURCHARGE[region] ?? 0;
  if (spendCents >= FREE_ABOVE_CENTS) return surcharge;
  const band = BANDS.find((item) => weightGrams <= item.upToGrams) ?? BANDS[BANDS.length - 1]!;
  return band.cents + surcharge;
}
