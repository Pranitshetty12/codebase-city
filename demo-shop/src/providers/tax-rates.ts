import { traced } from '../telemetry/traced.ts';

// Stands in for a remote tax service. The delay is simulated; nothing leaves the process.
const LATENCY_MS = 12;
const RATES: Record<string, Record<string, number>> = {
  north: { standard: 20, reduced: 5, books: 0 },
  south: { standard: 20, reduced: 5, books: 0 },
  east: { standard: 21, reduced: 6, books: 0 },
  west: { standard: 19, reduced: 5, books: 0 },
  islands: { standard: 15, reduced: 0, books: 0 },
};

/** One call returns every rate for a region. */
export const fetchRates = traced('tax-rates.fetchRates', async function fetchRates(region: string): Promise<Map<string, number>> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
  const rates = RATES[region];
  if (!rates) throw new Error(`The tax service does not know region ${region}`);
  return new Map(Object.entries(rates));
});
