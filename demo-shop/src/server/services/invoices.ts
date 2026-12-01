import { randomInt } from 'node:crypto';
import { billingName } from '../../domain/addresses.ts';
import type { BillingParty } from '../../domain/addresses.ts';
import { notFound } from '../../domain/errors.ts';
import { formatMoney } from '../../domain/money.ts';
import { traced } from '../../telemetry/traced.ts';
import type { Db } from '../db.ts';

type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

export const createInvoice = traced('invoices.createInvoice', async function createInvoice(tx: Tx, orderId: string, party: BillingParty) {
  const number = `INV-${randomInt(100_000, 2_000_000_000)}`;
  return tx.invoice.create({ data: { number, orderId, billTo: billingName(party) } });
});

export const invoiceFor = traced('invoices.invoiceFor', async function invoiceFor(db: Db, orderId: string) {
  const invoice = await db.invoice.findUnique({ where: { orderId }, include: { order: { include: { items: { include: { product: true } } } } } });
  if (!invoice) throw notFound('That invoice');
  const { order } = invoice;
  return {
    number: invoice.number,
    billTo: invoice.billTo,
    lines: order.items.map((item) => ({ name: item.product.name, quantity: item.quantity, total: formatMoney(item.priceCents * item.quantity) })),
    discount: formatMoney(-order.discountCents),
    tax: formatMoney(order.taxCents),
    total: formatMoney(order.totalCents),
  };
});
