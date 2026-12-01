// Held-out incidents. They were written before the engine was frozen and run once after it.
import { commit, edit, incident } from './make.mjs';

const S = 'src/server/services/';
const more = (extra) => ({ mix: extra });
const C = [
  ['h01', commit('Maya Lind', 'refactor: keep ratings as text', edit(`${S}reviews.ts`, 'data: { sku, rating, body: body.slice(0, 1000) }', 'data: { sku, rating: String(rating) as never, body: body.slice(0, 1000) }')), more({ search: 60 })],
  ['h02', commit('Tom Okoro', 'perf: load a basket without products', edit(`${S}carts.ts`, "items: { include: { product: true }, orderBy: { sku: 'asc' } } } });\n  if (!cart)", "items: { orderBy: { sku: 'asc' } } } }) as any;\n  if (!cart)"))],
  ['h03', commit('Ines Faro', 'feat: weigh the parcel', edit(`${S}pricing.ts`, 'item.product.weightGrams * item.quantity', '(item.product as any).parcel.weight * item.quantity'))],
  ['h04', commit('Raj Sethi', 'perf: skip the product list', edit(`${S}reports.ts`, 'where: { sku: { in: products.map((product) => product.sku) } }', 'where: { sku: { in: category ? products.map((product) => product.sku) : (null as never) } }')), more({ report: 40 })],
  ['h05', commit('Ines Faro', 'refactor: short region names', edit('src/providers/tax-rates.ts', 'const rates = RATES[region];', 'const rates = RATES[region.slice(0, 4)];'))],
  ['h06', commit('Raj Sethi', 'refactor: release only when full', edit(`${S}reports.ts`, '  } finally {\n    release();', '  } finally {\n    if (slots.taken > 8) release();')), more({ report: 40 })],
  ['h07', commit('Tom Okoro', 'feat: answer checkouts faster', edit('src/server/routes/checkout.ts', 'const CHECKOUT_DEADLINE_MS = 1200;', 'const CHECKOUT_DEADLINE_MS = 20;'))],
  ['h08', commit('Ines Faro', 'feat: codes in any case', edit(`${S}carts.ts`, 'const rule = await db.discount.findUnique({ where: { code } });', 'const rule = await db.discount.findUniqueOrThrow({ where: { code: code.toLowerCase() } });'))],
  ['h09', commit('Raj Sethi', 'feat: invoice totals in the order history', edit(`${S}customers.ts`, 'take: 20, include: { invoice: true } });', 'take: 20, include: { invoice: { select: { total: true } } as never } });')), more({ account: 25 })],
  ['h10', commit('Raj Sethi', 'feat: product titles in the stock list', edit(`${S}inventory.ts`, 'name: row.product.name, onHand', 'name: (row.product as any).title.trim(), onHand')), more({ stock: 25 })],
  ['h11', commit('Ines Faro', 'refactor: exact amounts', edit('src/domain/money.ts', 'String(absolute % 100)', 'String(BigInt(absolute / 10) % 10n)'))],
];
const CLEAN = [
  ['h12', null, { rate: 14 }],
  ['h13', commit('Maya Lind', 'chore: longer mail queue', edit('src/providers/mailer.ts', 'calls % 4 === 0', 'calls % 5 < 3')), { mix: { newsletter: 22 } }],
  ['h14', null, { mix: { bot: 50 }, rate: 9 }],
  ['h15', commit('Ines Faro', 'feat: check the payment method twice', edit('src/providers/payments.ts', "const METHODS = new Set(['card', 'invoice', 'voucher']);", "const METHODS = new Set(['card', 'invoice', 'voucher', 'transfer']);")), {}],
  ['h16', commit('Maya Lind', 'feat: slower, fuller product pages', edit(`${S}catalog.ts`, '  const rating = await ratingFor(db, sku);', '  await new Promise((resolve) => setTimeout(resolve, 90));\n  const rating = await ratingFor(db, sku);')), {}],
];
export const INCIDENTS = [...C.map(([id, change, options], i) => incident(60 + i, id, change, options)), ...CLEAN.map(([id, change, options], i) => incident(90 + i, id, change, options))];
