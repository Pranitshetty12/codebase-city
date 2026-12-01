import { randomUUID } from 'node:crypto';
import { ShopError } from '../domain/errors.ts';
import { traced } from '../telemetry/traced.ts';

// Stands in for a payment service. No card data and no network.
const LATENCY_MS = 18;
const METHODS = new Set(['card', 'invoice', 'voucher']);

export const authorise = traced('payments.authorise', async function authorise(method: string, amountCents: number): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
  if (!METHODS.has(method)) throw new ShopError(400, 'payment-method', 'That payment method is not available');
  if (amountCents <= 0) throw new ShopError(400, 'payment-amount', 'There is nothing to pay');
  return `pay_${randomUUID()}`;
});
