// Sends realistic visits to a running shop. The same seed always produces the same visits.

export interface LoadOptions {
  base: string;
  seed: number;
  seconds: number;
  /** New visits per second. */
  rate: number;
  /** How often each kind of visit happens. Missing kinds use the default. */
  mix?: Partial<Record<Visit, number>>;
}

export interface LoadResult {
  requests: number;
  /** Route to status code to count. */
  byRoute: Record<string, Record<string, number>>;
}

export type Visit = 'browse' | 'search' | 'buy' | 'account' | 'report' | 'stock' | 'newsletter' | 'bot';

export const DEFAULT_MIX: Record<Visit, number> = { browse: 22, search: 10, buy: 30, account: 10, report: 8, stock: 7, newsletter: 7, bot: 6 };
const SKUS = ['NOT-01', 'NOT-02', 'NOT-03', 'NOT-04', 'PEN-01', 'PEN-02', 'PEN-03', 'DES-01', 'DES-02', 'DES-03', 'PAP-01', 'PAP-02', 'BAG-01', 'BAG-03', 'BOO-01', 'BOO-02'];
const CATEGORIES = ['notebooks', 'pens', 'desk', 'paper', 'bags', 'books'];

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function runLoad(options: LoadOptions): Promise<LoadResult> {
  const next = random(options.seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
  const mix = { ...DEFAULT_MIX, ...options.mix };
  const kinds = Object.keys(mix) as Visit[];
  const total = kinds.reduce((sum, kind) => sum + mix[kind], 0);
  const result: LoadResult = { requests: 0, byRoute: {} };

  const request = async (session: string, route: string, path: string, method = 'GET', body?: object): Promise<any> => {
    const response = await fetch(options.base + path, {
      method,
      headers: { 'x-session-id': session, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const key = `${method} ${route}`;
    const counts = (result.byRoute[key] ??= {});
    const status = response ? String(response.status) : 'none';
    counts[status] = (counts[status] ?? 0) + 1;
    result.requests++;
    return response?.json().catch(() => null) ?? null;
  };

  // Every choice is made before any request is sent, so timing cannot change the visits.
  const plan = (kind: Visit, index: number): (() => Promise<void>) => {
    const s = `s${options.seed}-${index}`;
    const customer = 1 + Math.floor(next() * 20);
    const sku = pick(SKUS);
    const category = pick(CATEGORIES);
    const items = Array.from({ length: 1 + Math.floor(next() * 3) }, () => [pick(SKUS), 1 + Math.floor(next() * 3)] as const);
    const chance = next();
    switch (kind) {
      case 'browse':
        return async () => {
          await request(s, '/api/categories', '/api/categories');
          await request(s, '/api/products', `/api/products?category=${category}`);
          await request(s, '/api/products/:sku', `/api/products/${sku}`);
          await request(s, '/api/products/:sku/recommendations', `/api/products/${chance < 0.2 ? 'ARC-01' : sku}/recommendations`);
        };
      case 'search':
        return async () => {
          await request(s, '/api/search', `/api/search?q=${chance < 0.5 ? 'ink' : 'book'}`);
          await request(s, '/api/products/:sku', `/api/products/${sku}`);
          if (chance > 0.8) await request(s, '/api/products/:sku/reviews', `/api/products/${sku}/reviews`, 'POST', { rating: 4, body: 'Arrived quickly' });
        };
      case 'buy':
        return async () => {
          const cart = await request(s, '/api/carts', '/api/carts', 'POST', { customerId: customer });
          if (!cart?.id) return;
          for (const [item, quantity] of items) await request(s, '/api/carts/:id/items', `/api/carts/${cart.id}/items`, 'POST', { sku: item, quantity });
          if (chance < 0.45) await request(s, '/api/carts/:id/discount', `/api/carts/${cart.id}/discount`, 'PUT', { code: chance < 0.3 ? 'WELCOME10' : 'INKWEEK' });
          await request(s, '/api/carts/:id/quote', `/api/carts/${cart.id}/quote`);
          const order = await request(s, '/api/checkout', '/api/checkout', 'POST', { cartId: cart.id, paymentMethod: chance < 0.8 ? 'card' : 'invoice' });
          if (!order?.orderId) return;
          await request(s, '/api/orders/:id', `/api/orders/${order.orderId}`);
          if (chance < 0.5) await request(s, '/api/orders/:id/invoice', `/api/orders/${order.orderId}/invoice`);
        };
      case 'account':
        return async () => {
          await request(s, '/api/customers/:id', `/api/customers/${customer}`);
          await request(s, '/api/customers/:id/orders', `/api/customers/${customer}/orders`);
        };
      case 'report':
        return async () => {
          if (chance < 0.55) await request(s, '/api/reports/sales', `/api/reports/sales${chance < 0.2 ? '?category=archive' : chance < 0.4 ? `?category=${category}` : ''}`);
          else if (chance < 0.8) await request(s, '/api/reports/stock', '/api/reports/stock');
          else await request(s, '/api/reports/tax', '/api/reports/tax');
        };
      case 'stock':
        return async () => {
          await request(s, '/api/inventory', '/api/inventory');
          await request(s, '/api/inventory/low', '/api/inventory/low');
          if (chance < 0.4) await request(s, '/api/inventory/:sku/receive', `/api/inventory/${sku}/receive`, 'POST', { quantity: 3 });
        };
      case 'newsletter':
        return async () => {
          await request(s, '/api/newsletter', '/api/newsletter', 'POST', { email: `reader${index}@example.test`, source: 'footer' });
        };
      case 'bot':
        return async () => {
          await request(s, '/api/products/:sku', `/api/products/BOT-${index}`);
          await request(s, '/api/carts/:id', `/api/carts/none-${index}`);
          await request(s, '/api/newsletter', '/api/newsletter', 'POST', { email: 'not-an-address', source: 'bot' });
        };
    }
  };

  const count = Math.round(options.rate * options.seconds);
  const visits: (() => Promise<void>)[] = [];
  for (let i = 0; i < count; i++) {
    let roll = next() * total;
    const kind = kinds.find((item) => (roll -= mix[item]) < 0) ?? kinds[0]!;
    visits.push(plan(kind, i));
  }
  const started = Date.now();
  await Promise.all(
    visits.map(async (visit, i) => {
      const wait = started + (i / options.rate) * 1000 - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      await visit();
    }),
  );
  return result;
}

if (import.meta.main) {
  const result = await runLoad({ base: process.env.BASE ?? 'http://127.0.0.1:4100', seed: Number(process.env.SEED ?? 1), seconds: Number(process.env.SECONDS ?? 10), rate: Number(process.env.RATE ?? 6) });
  console.log(JSON.stringify(result, null, 1));
}
