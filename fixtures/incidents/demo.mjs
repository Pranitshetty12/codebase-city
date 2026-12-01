// The six incidents shown in the demo. Each phase runs a deployed version under load.
import { DECOYS } from '../decoys.mjs';

const phases = (bad, after, fix) => [
  { deploy: 0, seconds: 24, rate: 6 },
  { deploy: bad, seconds: 26, rate: 6, ...after },
  ...(fix ? [{ deploy: fix, seconds: 18, rate: 6 }] : []),
];

export const INCIDENTS = [
  {
    id: 'checkout-null-crash',
    title: 'Checkout crashes for customers without a company',
    kind: 'null crash',
    hero: true,
    commits: [
      DECOYS.shippingNames,
      DECOYS.webCopy,
      { by: 'Raj Sethi', msg: 'feat: tidy company names on invoices', edits: [['src/domain/addresses.ts', '  return party.company ? `${party.company.trim()} (${party.name})` : party.name;', "  const company = party.company!.trim().replace(/\\s+/g, ' ');\n  return company.length > 0 ? `${company} (${party.name})` : party.name;"]] },
      DECOYS.stockNames,
      { by: 'Raj Sethi', msg: 'fix: customers without a company can have invoices', edits: [['src/domain/addresses.ts', "  const company = party.company!.trim().replace(/\\s+/g, ' ');", "  const company = (party.company ?? '').trim().replace(/\\s+/g, ' ');"]] },
    ],
    phases: phases(4, {}, 5),
  },
  {
    id: 'tax-report-query',
    title: 'The tax report sends a query Postgres refuses',
    kind: 'failing query',
    commits: [
      DECOYS.catalogTake,
      { by: 'Raj Sethi', msg: 'perf: one query for the tax report', edits: [['src/server/services/reports.ts', "    const result = await db.order.aggregate({ _sum: { taxCents: true, totalCents: true }, _count: true });\n    const total = result._sum.totalCents ?? 0;\n    const tax = result._sum.taxCents ?? 0;\n    return { orders: result._count, taxCents: tax,", "    const [row] = await db.$queryRaw<{ orders: bigint; tax: bigint; total: bigint }[]>`SELECT count(*) AS orders, sum(\"taxCents\") AS tax, sum(\"totalCents\") AS total, \"status\" FROM \"Order\"`;\n    const total = Number(row?.total ?? 0);\n    const tax = Number(row?.tax ?? 0);\n    return { orders: Number(row?.orders ?? 0), taxCents: tax,"]] },
      DECOYS.emailLower,
    ],
    phases: phases(3, { mix: { report: 45 } }),
  },
  {
    id: 'tax-timeout-chain',
    title: 'Slow tax lookups push checkout past its deadline',
    kind: 'timeout chain',
    commits: [
      DECOYS.ratingDoc,
      { by: 'Ines Faro', msg: 'feat: wait for a settled tax rate', edits: [['src/server/services/pricing.ts', '  const rates = await fetchRates(cart.customer.region);', "  let rates = await fetchRates(cart.customer.region);\n  for (const line of lines) {\n    for (let attempt = 0; attempt < 3; attempt++) {\n      await new Promise((resolve) => setTimeout(resolve, 220));\n      rates = await fetchRates(cart.customer.region);\n    }\n    if (!rates.has(line.taxClass)) break;\n  }"]] },
      DECOYS.orderPick,
      DECOYS.footer,
    ],
    phases: phases(4, {}),
  },
  {
    id: 'report-slot-leak',
    title: 'Empty reports keep their slot until none are left',
    kind: 'slow leak',
    commits: [
      DECOYS.moneyDoc,
      { by: 'Raj Sethi', msg: 'perf: answer empty sales reports early', edits: [['src/server/services/reports.ts', "  return inSlot(async () => {\n    const products = await db.product.findMany({ where: category ? { categorySlug: category } : {}, select: { sku: true, categorySlug: true } });\n    const totals", "  const release = await slots.acquire();\n  const products = await db.product.findMany({ where: category ? { categorySlug: category } : {}, select: { sku: true, categorySlug: true } });\n  if (products.length < 2) return { units: 0, categories: [] };\n  release();\n  return inSlot(async () => {\n    const totals"]] },
      DECOYS.routeOrder,
    ],
    phases: phases(3, { seconds: 34, mix: { report: 60 } }),
  },
  {
    id: 'noisy-newsletter',
    title: 'The mail list is busy twice as often, and nobody is affected',
    kind: 'noisy harmless error',
    commits: [
      DECOYS.lowStockLimit,
      { by: 'Maya Lind', msg: 'chore: the mail list is busy more often', edits: [['src/providers/mailer.ts', 'calls % 4 === 0', 'calls % 2 === 0']] },
      DECOYS.cartTypes,
    ],
    phases: phases(3, { mix: { newsletter: 16 } }),
  },
  {
    id: 'traffic-spike',
    title: 'Four times the traffic and no fault',
    kind: 'traffic spike',
    commits: [DECOYS.taxSum, DECOYS.pageLimits],
    phases: phases(2, { rate: 16 }),
  },
];
