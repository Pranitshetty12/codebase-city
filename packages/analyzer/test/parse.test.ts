import { describe, expect, it } from 'vitest';
import { parseFile } from '../src/parse.ts';

describe('parseFile', () => {
  it('finds functions with their lines and branches', () => {
    const facts = parseFile('a.ts', `export function one(a: number) {
  if (a > 1 && a < 5) return a;
  return a ? 1 : 2;
}
const two = wrap('two', async function inner() { for (const x of []) x ?? 1; });
class Box { get size() { return 1; } open() {} }
`);
    expect(facts.functions.map((item) => [item.name, item.complexity])).toEqual([['one', 4], ['inner', 3], ['Box.size', 1], ['Box.open', 1]]);
    expect(facts.functions[0]).toMatchObject({ line: 1, endLine: 4, exported: true });
    expect(facts.exports).toEqual(['one']);
  });

  it('names a wrapped arrow after its variable', () => {
    expect(parseFile('a.ts', 'export const run = traced("x", () => 1);\nconst View = React.memo(() => 1);').functions.map((item) => item.name)).toEqual(['run', 'View']);
  });

  it('does not take a callback for a function of its own', () => {
    expect(parseFile('a.ts', 'const total = sum(list.map((item) => item.n));\nconst names = list.map((item) => item.name);').functions).toEqual([]);
  });

  it('finds Fastify routes and is sure only when the receiver is known', () => {
    const facts = parseFile('r.ts', `import type { FastifyInstance } from 'fastify';
export function routes(app: FastifyInstance) {
  app.get('/api/a', async () => 1);
  app.route({ method: 'POST', url: '/api/b', handler });
  other.get('/api/c', () => 1);
  map.get('/api/d');
}`);
    expect(facts.routes.map((route) => [route.method, route.path, route.confidence])).toEqual([['GET', '/api/a', 'certain'], ['POST', '/api/b', 'certain'], ['GET', '/api/c', 'likely']]);
  });

  it('finds Prisma queries and raw SQL', () => {
    const facts = parseFile('q.ts', 'async function f(db) { await db.order.findMany({}); await db.$queryRaw`SELECT 1`; list.create(); }');
    expect(facts.queries).toEqual([{ client: 'order', operation: 'findMany', line: 1, within: 'f' }]);
    expect(facts.rawQueries).toEqual([{ line: 1, within: 'f' }]);
  });

  it('finds requests to the API, with holes and methods', () => {
    const facts = parseFile('w.tsx', 'const a = useApi(`/api/carts/${id}/quote?v=1`); send("PUT", `/api/carts/${id}`, {}); fetch("/api/x", { method: "POST" });');
    expect(facts.fetches).toEqual([{ method: null, path: '/api/carts/:any/quote', line: 1 }, { method: 'PUT', path: '/api/carts/:any', line: 1 }, { method: 'POST', path: '/api/x', line: 1 }]);
  });

  it('finds components and pages', () => {
    const facts = parseFile('App.tsx', 'export function App() { return <Routes><Route path="/a" element={<Home />} /></Routes>; }\nfunction helper() { return 1; }');
    expect(facts.components).toEqual(['App']);
    expect(facts.pages).toEqual([{ path: '/a', component: 'Home', line: 1 }]);
  });

  it('counts syntax errors instead of guessing', () => {
    expect(parseFile('bad.ts', 'export function (').parseErrors).toBeGreaterThan(0);
  });
});
