import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { featuresFor, findRoute, inferPath, loadCity } from '../src/index.ts';
import { Repo } from './fixture.ts';

const repo = new Repo();
let head = '';
beforeAll(() => {
  head = repo.commit({
    'prisma/schema.prisma': 'model Order {\n  id Int @id\n}\n',
    'src/app.ts': "import Fastify from 'fastify';\nimport { orders } from './routes.ts';\nconst app = Fastify();\napp.register(orders, { prefix: '/api' });\n",
    'src/routes.ts': "import type { FastifyInstance } from 'fastify';\nimport { load, unused } from './service.js';\nexport async function orders(app: FastifyInstance) {\n  app.get('/orders/:id', async () => load(db));\n  app.get('/orders/recent', async () => unused());\n}\n",
    'src/service.ts': 'export const load = (db) => db.order.findMany();\nexport const unused = () => 1;\n',
    'src/web/App.tsx': "import { Home } from './Home.tsx';\nexport const App = () => <Routes><Route path=\"/\" element={<Home />} /></Routes>;\n",
    'src/web/Home.tsx': "import { get } from './data.ts';\nexport const Home = () => <p onClick={() => get(1)} />;\n",
    'src/web/data.ts': 'export const get = (id) => fetch(`/api/orders/${id}`);\n',
    'src/broken.ts': 'export function (',
    'scripts/job.py': 'print(1)\n',
    'node_modules/x/index.ts': 'export {};\n',
  });
});
afterAll(() => repo.remove());

describe('loadCity', () => {
  it('reads the commit and ignores the working tree', async () => {
    writeFileSync(join(repo.dir, 'src/service.ts'), 'throw new Error("not committed")');
    const { files, model } = await loadCity(repo.dir, head);
    expect(files.get('src/service.ts')).toContain('db.order');
    expect(model.commit).toBe(head);
    expect(model.buildings.some((item) => item.path.includes('node_modules'))).toBe(false);
  });

  it('gives every edge a place, a reason and a confidence', async () => {
    const { model } = await loadCity(repo.dir, head);
    expect(model.edges.length).toBeGreaterThan(8);
    for (const edge of model.edges) {
      expect(edge.file).not.toBe('');
      expect(edge.line).toBeGreaterThan(0);
      expect(edge.reason).not.toBe('');
      expect(['certain', 'likely', 'guess']).toContain(edge.confidence);
    }
  });

  it('joins prefixes onto routes and follows a request to its table', async () => {
    const { model } = await loadCity(repo.dir, head);
    const route = findRoute(model, 'GET', '/api/orders/7')!;
    expect(route.id).toBe('route:GET /api/orders/:id');
    expect(inferPath(model, route.id).map((step) => step.building)).toEqual(['src/routes.ts', 'src/service.ts', 'table:Order']);
    expect(findRoute(model, 'GET', '/api/orders/recent')!.path).toBe('/api/orders/recent');
  });

  it('finds the feature a request belongs to', async () => {
    const { model } = await loadCity(repo.dir, head);
    const found = featuresFor(model, 'route:GET /api/orders/:id');
    expect(found.map((item) => item.feature.name)).toEqual(['Home']);
    expect(found[0]!.via.map((edge) => edge.kind)).toEqual(['imports', 'fetches']);
  });

  it('marks what it cannot read as unknown, never as healthy', async () => {
    const { model } = await loadCity(repo.dir, head);
    const unknown = Object.fromEntries(model.buildings.filter((item) => item.unknown).map((item) => [item.path, item.unknown]));
    expect(unknown['scripts/job.py']).toContain('not supported');
    expect(unknown['src/broken.ts']).toContain('syntax error');
  });
});
