import type { Building, CityModel } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';

const building = (path: string, functions: [string, number, number][], extra: Partial<Building> = {}): Building => ({
  id: path, path, district: path.slice(0, path.lastIndexOf('/')), kind: 'server', lines: 100, complexity: 5, exports: [], components: [], unknown: null,
  functions: functions.map(([name, line, endLine]) => ({ name, line, endLine, complexity: 1, exported: true })), ...extra,
});

export const model: CityModel = {
  commit: 'c', districts: ['src'], features: [], edges: [], skipped: [],
  buildings: [building('src/routes.ts', []), building('src/pay.ts', [['pay', 1, 20], ['tax', 30, 40]]), building('src/cart.ts', [['load', 1, 9]]), building('src/old.py', [], { unknown: 'not supported' })],
  routes: [{ id: 'route:POST /api/pay', method: 'POST', path: '/api/pay', file: 'src/routes.ts', line: 3, endLine: 8, confidence: 'certain' }],
  tables: [{ id: 'table:Order', name: 'Order', file: 'schema.prisma', line: 1 }],
};

let next = 0;
const id = (length: number): string => (++next).toString(16).padStart(length, '0');

export interface RequestOptions {
  at: number;
  route?: string;
  status?: number;
  revision?: string | null;
  ms?: number;
  error?: { type?: string; message?: string; stack?: string; handled?: boolean };
  session?: string;
  extra?: Partial<Span>[];
}

/** One request: a server span, a pay span with a location, and a span nobody can place. */
export function request(options: RequestOptions): Span[] {
  const traceId = id(32);
  const root = id(16);
  const { at, status = 200, revision = 'a'.repeat(40), ms = 10, error } = options;
  const base = { traceId, service: 's', revision, error: false, exceptions: [] as Span['exceptions'], attributes: {} as Span['attributes'] };
  const exception = error ? [{ type: error.type ?? 'TypeError', message: error.message ?? 'boom', stack: error.stack ?? '    at pay (src/pay.ts:12:3)\n    at run (node_modules/x/y.js:1:1)', at: at + 5 }] : [];
  return [
    { ...base, spanId: root, parentId: null, name: 'POST', kind: 'server', start: at, end: at + ms, error: status >= 500, attributes: { 'http.request.method': 'POST', 'http.route': options.route ?? '/api/pay', 'http.response.status_code': status, 'session.hash': options.session ?? 's' } },
    { ...base, spanId: id(16), parentId: root, name: 'pay', kind: 'internal', start: at + 1, end: at + ms - 1, error: Boolean(error) && !error?.handled, exceptions: exception, attributes: { 'code.file.path': 'src/pay.ts', 'code.line.number': 1, 'code.function.name': 'pay' } },
    { ...base, spanId: id(16), parentId: root, name: 'mystery', kind: 'internal', start: at + 2, end: at + 3 },
    ...(options.extra ?? []).map((extra) => ({ ...base, spanId: id(16), parentId: root, name: 'extra', kind: 'internal' as const, start: at, end: at + 1, ...extra })),
  ];
}
