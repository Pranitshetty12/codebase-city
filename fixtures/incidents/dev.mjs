// Development incidents. The engine may be changed after looking at these. Labels live in fixtures/labels.
import { commit, edit, incident } from './make.mjs';

const S = 'src/server/services/';
const more = (extra) => ({ mix: extra });
const C = [
  ['d01', commit('Maya Lind', 'refactor: shorter rating', edit(`${S}reviews.ts`, '  return average === null ? null : { average: Math.round(average * 10) / 10, count: result._count };', '  return { average: Number(average!.toFixed(1)), count: result._count };'))],
  ['d02', commit('Raj Sethi', 'feat: capital company names', edit(`${S}customers.ts`, 'customer.company?.toUpperCase() ?? null', 'customer.company!.toUpperCase()')), more({ account: 25 })],
  ['d03', commit('Tom Okoro', 'refactor: always look up the code', edit(`${S}pricing.ts`, 'const rule = cart.discountCode ? await db.discount.findUnique({ where: { code: cart.discountCode } }) : null;', 'const rule = await db.discount.findUnique({ where: { code: cart.discountCode! } });'))],
  ['d04', commit('Ines Faro', 'feat: tolerate tax class spelling', edit('src/domain/tax.ts', 'rates.get(taxClass);', "rates.get(taxClass.toLowerCase().replace('books', 'book'));"))],
  ['d05', commit('Ines Faro', 'feat: only small parcels for now', edit('src/domain/shipping.ts', 'const band = BANDS.find((item) => weightGrams <= item.upToGrams) ?? BANDS[BANDS.length - 1]!;', 'const band = BANDS.slice(0, 1).find((item) => weightGrams <= item.upToGrams)!;'))],
  ['d06', commit('Raj Sethi', 'perf: load less for an order', edit(`${S}orders.ts`, "include: { items: { include: { product: true }, orderBy: { sku: 'asc' } }, invoice: true } });", "include: { items: { orderBy: { sku: 'asc' } }, invoice: true } }) as any;"), edit(`${S}orders.ts`, 'items: order.items.map((item) =>', 'items: order.items.map((item: any) =>'))],
  ['d07', commit('Raj Sethi', 'feat: show the paid amount on invoices', edit(`${S}invoices.ts`, 'discount: formatMoney(-order.discountCents),', 'discount: formatMoney(-(order as any).payment.amountCents),'))],
  ['d08', commit('Maya Lind', 'perf: search with SQL', edit(`${S}catalog.ts`, "const items = await db.product.findMany({ where: { name: { contains: term, mode: 'insensitive' } }, orderBy: { sku: 'asc' }, take: 20 });", "const items = await db.$queryRaw<{ sku: string; name: string; priceCents: number }[]>`SELECT \"sku\", \"title\" AS \"name\", \"priceCents\" FROM \"Product\" WHERE \"title\" ILIKE ${'%' + term + '%'}`;")), more({ search: 22 })],
  ['d09', commit('Raj Sethi', 'feat: sort low stock by quantity', edit(`${S}inventory.ts`, "orderBy: { onHand: 'asc' }, take: 20", "orderBy: { quantity: 'asc' } as never, take: 20")), more({ stock: 25 })],
  ['d10', commit('Raj Sethi', 'refactor: shorter delivery record', edit(`${S}inventory.ts`, "data: { sku, change: quantity, reason: 'delivery' }", 'data: { sku, change: quantity } as never')), more({ stock: 45 })],
  ['d11', commit('Tom Okoro', 'feat: readable basket ids', edit(`${S}carts.ts`, 'data: { id: randomUUID(), customerId }', 'data: { id: `cart-${customerId}-${randomUUID().slice(0, 0)}`, customerId }'))],
  ['d12', commit('Raj Sethi', 'feat: check each stock level', edit(`${S}reports.ts`, 'return { valueCents: sum(rows.map((row) => row.onHand * row.product.priceCents)), items: rows.length };', 'for (const row of rows) if (row.onHand >= 0) await new Promise((resolve) => setTimeout(resolve, 60));\n    return { valueCents: sum(rows.map((row) => row.onHand * row.product.priceCents)), items: rows.length };')), more({ report: 40 })],
  ['d13', commit('Ines Faro', 'feat: ask the payment service three times', edit('src/providers/payments.ts', '  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));', '  for (let attempt = 0; attempt < 3; attempt++) await new Promise((resolve) => setTimeout(resolve, LATENCY_MS * 25));'))],
  ['d14', commit('Tom Okoro', 'refactor: simpler slot release', edit('src/server/slots.ts', 'if (!released) this.#taken--;', 'if (released) this.#taken--;')), more({ report: 40 })],
  ['d15', commit('Tom Okoro', 'refactor: use the cached categories', edit(`${S}catalog.ts`, '  if (known) return known;', '  if (known!.length > 0) return known!;'))],
  ['d16', commit('Maya Lind', 'fix: first product was skipped', edit(`${S}catalog.ts`, "orderBy: { sku: 'asc' }, ...range })", "orderBy: { sku: 'asc' }, take: range.take, skip: range.skip - 1 })"))],
  ['d17', commit('Maya Lind', 'refactor: plain insert for subscribers', edit(`${S}newsletter.ts`, 'await db.subscriber.upsert({ where: { email }, create: { email, source }, update: { source } });', 'await db.subscriber.create({ data: { email, source } });')), more({ newsletter: 24 })],
  ['d18', commit('Raj Sethi', 'feat: number the invoice first', edit(`${S}checkout.ts`, '    const created = await createOrder(tx, cart, price, reference);\n    await createInvoice(tx, created.id, cart.customer);', '    await createInvoice(tx, cartId, cart.customer);\n    const created = await createOrder(tx, cart, price, reference);'))],
  ['d19', commit('Raj Sethi', 'feat: notice stock changing underneath', edit(`${S}inventory.ts`, 'if (taken.count === 0) throw conflict(`There is not enough ${line.sku} in stock`);', 'if (taken.count <= 1) throw new Error(`Stock of ${line.sku} changed underneath`);'))],
  ['d20', commit('Maya Lind', 'refactor: recommendations without a catch', edit(`${S}recommendations.ts`, '  try {\n    return { items: await pickPeers(db, sku) };\n  } catch (error) {\n    trace.getActiveSpan()?.recordException(error as Error);\n    return { items: [] };\n  }', '  return { items: await pickPeers(db, sku) };')), more({ browse: 40 })],
  ['d21', commit('Raj Sethi', 'feat: print the legal form', edit('src/domain/addresses.ts', '`${party.company.trim()} (${party.name})`', '`${party.company.trim()} ${/Ltd|Inc/.exec(party.company)![0]} (${party.name})`'))],
];
const CLEAN = [
  ['d22', null, {}],
  ['d23', null, { rate: 15 }],
  ['d24', null, { mix: { bot: 60 } }],
  ['d25', commit('Maya Lind', 'chore: the mail list is busy more often', edit('src/providers/mailer.ts', 'calls % 4 === 0', 'calls % 3 !== 0')), { mix: { newsletter: 20 } }],
  ['d26', commit('Maya Lind', 'feat: wait for search to settle', edit(`${S}catalog.ts`, "  const term = query.trim();\n", "  const term = query.trim();\n  await new Promise((resolve) => setTimeout(resolve, 120));\n")), {}],
  ['d27', commit('Tom Okoro', 'feat: friendlier basket message', edit(`${S}carts.ts`, "  if (!rule) throw invalid('That code does not exist');", "  if (!rule) throw invalid('We could not find that code');")), {}],
  ['d28', null, { mix: { report: 45 }, rate: 8 }],
  ['d29', commit('Raj Sethi', 'feat: cap the stock list', edit(`${S}inventory.ts`, "const rows = await db.stock.findMany({ orderBy: { sku: 'asc' }, include: { product: { select: { name: true } } } });", "const rows = await db.stock.findMany({ orderBy: { sku: 'asc' }, take: 200, include: { product: { select: { name: true } } } });")), { mix: { stock: 25 } }],
  ['d30', commit('Maya Lind', 'feat: refuse very long searches', edit(`${S}catalog.ts`, "  if (term.length < 2) return { items: [] };", "  if (term.length < 2 || term.length > 80) return { items: [] };")), { rate: 12 }],
  ['d31', commit('Maya Lind', 'feat: two recommendations are enough', edit(`${S}recommendations.ts`, 'take: 3 });', 'take: 2 });')), { mix: { browse: 45 } }],
  ['d32', null, { baseRate: 10, rate: 3 }],
];
export const INCIDENTS = [...C.map(([id, change, options], i) => incident(i, id, change, options)), ...CLEAN.map(([id, change, options], i) => incident(40 + i, id, change, options))];
