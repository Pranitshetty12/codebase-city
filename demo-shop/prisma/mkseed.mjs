// Writes the synthetic seed. Run once: node prisma/mkseed.mjs
import { writeFileSync } from 'node:fs';

const categories = [['notebooks', 'Notebooks'], ['pens', 'Pens & Pencils'], ['desk', 'Desk Tools'], ['paper', 'Paper Goods'], ['bags', 'Bags'], ['books', 'Books'], ['archive', 'Archive Boxes']];
const names = {
  notebooks: ['Field Notebook', 'Dot Grid Journal', 'Reporter Pad', 'Hardback Ledger', 'Pocket Sketchbook', 'Meeting Log'],
  pens: ['Brass Ballpoint', 'Drafting Pencil', 'Fountain Pen', 'Ink Bottle', 'Fineliner Set', 'Pencil Tin'],
  desk: ['Steel Ruler', 'Desk Lamp', 'Tape Dispenser', 'Brass Clip Set', 'Letter Tray', 'Bookend Pair'],
  paper: ['Letter Set', 'Card Stock Pack', 'Wrapping Roll', 'Index Cards', 'Envelopes'],
  bags: ['Canvas Tote', 'Document Folio', 'Pencil Roll'],
  books: ['Lettering Handbook', 'Paper Craft Guide', 'A History of Ink'],
  archive: ['Archive Box'],
};
const quote = (value) => (value === null ? 'NULL' : typeof value === 'number' || typeof value === 'boolean' ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
const insert = (table, columns, rows) => `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES\n${rows.map((row) => `  (${row.map(quote).join(', ')})`).join(',\n')};\n`;

const products = [];
for (const [slug] of categories) {
  names[slug].forEach((name, i) => {
    products.push([`${slug.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(2, '0')}`, name, 450 + ((i * 737 + slug.length * 911) % 5200), slug === 'books' ? 'books' : slug === 'paper' ? 'reduced' : 'standard', 120 + ((i * 311 + slug.length * 97) % 1900), slug]);
  });
}
const regions = ['north', 'south', 'east', 'west', 'islands'];
const people = ['Ada', 'Ben', 'Cleo', 'Dev', 'Esme', 'Finn', 'Gita', 'Hugo', 'Iris', 'Jude', 'Kira', 'Leo', 'Mina', 'Noor', 'Omar', 'Pia', 'Quin', 'Rosa', 'Sol', 'Tess'];
const customers = people.map((name, i) => [name, `${name.toLowerCase()}@example.test`, regions[i % 5], i % 4 === 0 ? 'trade' : 'standard', i % 4 === 0 ? `${name} & Co` : null]);
const orders = people.slice(0, 16).map((_, i) => {
  const quantity = 1 + (i % 3);
  const subtotal = products[i][2] * quantity;
  const tax = Math.round(subtotal * 0.2);
  return { id: `seed-order-${i + 1}`, customer: i + 1, sku: products[i][0], price: products[i][2], quantity, subtotal, tax, total: subtotal + tax + 495 };
});

const sql = [
  '-- Synthetic data. No real people.\n',
  insert('Category', ['slug', 'name'], categories),
  insert('Product', ['sku', 'name', 'priceCents', 'taxClass', 'weightGrams', 'categorySlug'], products),
  insert('Stock', ['sku', 'onHand', 'reorderPoint'], products.map((product, i) => [product[0], i % 11 === 10 ? 12 : 100000, 20])),
  insert('Customer', ['name', 'email', 'region', 'tier', 'company'], customers),
  insert('Discount', ['code', 'kind', 'value', 'minSpendCents', 'categorySlug', 'active'], [
    ['WELCOME10', 'percent', 10, 0, null, true],
    ['FIVEOFF', 'amount', 500, 3000, null, true],
    ['INKWEEK', 'percent', 20, 0, 'pens', true],
    ['SUMMER', 'percent', 25, 0, null, false],
  ]),
  insert('Review', ['sku', 'rating', 'body'], products.slice(0, 18).map((product, i) => [product[0], 3 + (i % 3), 'Good quality.'])),
  insert('Order', ['id', 'customerId', 'subtotalCents', 'discountCents', 'taxCents', 'shippingCents', 'totalCents', 'status'], orders.map((o) => [o.id, o.customer, o.subtotal, 0, o.tax, 495, o.total, 'paid'])),
  insert('OrderItem', ['orderId', 'sku', 'quantity', 'priceCents'], orders.map((o) => [o.id, o.sku, o.quantity, o.price])),
  insert('Payment', ['orderId', 'reference', 'amountCents'], orders.map((o) => [o.id, `pay_${o.id}`, o.total])),
  insert('Invoice', ['number', 'orderId', 'billTo'], orders.map((o, i) => [`INV-${1001 + i}`, o.id, customers[i][0]])),
].join('');
writeFileSync(new URL('seed.sql', import.meta.url), sql);
