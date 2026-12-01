import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { parseConfig } from '@codecity/analyzer';
import { Budget, LIMITS, parseOtlp, receiver, redactBody, Redactor, scrub, scrubStack, SpanStore, tablesInSql } from '../src/index.ts';
import type { Span } from '../src/index.ts';

const attr = (key: string, value: string | number) => ({ key, value: typeof value === 'number' ? { intValue: value } : { stringValue: value } });
const otlpSpan = (extra: object = {}) => ({ traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), name: 'GET /api/x', kind: 2, startTimeUnixNano: '1796000000000000000', endTimeUnixNano: '1796000000012500000', attributes: [], ...extra });
const wrap = (spans: object[], resource: object[] = [attr('service.name', 'shop'), attr('vcs.ref.head.revision', 'abc1234')]) => ({ resourceSpans: [{ resource: { attributes: resource }, scopeSpans: [{ spans }] }] });
const config = parseConfig(JSON.stringify({ source: ['src'], replay: { app: 'src/app.ts', keep: { 'POST /api/checkout': { request: ['cartId'], response: ['orderId'] }, 'GET /api/search': { query: ['q'] } } } }));
const span = (attributes: Record<string, string>, exceptions: Span['exceptions'] = []): Span => ({ traceId: 'a', spanId: 'b', parentId: null, name: 'x', kind: 'server', start: 0, end: 1, error: false, service: 's', revision: null, attributes, exceptions });

describe('OTLP', () => {
  it('reads spans, times, the revision and exceptions', () => {
    const { spans } = parseOtlp(wrap([otlpSpan({ status: { code: 2 }, events: [{ name: 'exception', timeUnixNano: '1796000000001000000', attributes: [attr('exception.type', 'TypeError'), attr('exception.message', 'no')] }] })]));
    expect(spans[0]).toMatchObject({ kind: 'server', error: true, revision: 'abc1234', start: 1796000000000, end: 1796000000012.5, exceptions: [{ type: 'TypeError', message: 'no' }] });
  });

  it('leaves out spans that make no sense', () => {
    expect(parseOtlp(wrap([otlpSpan({ traceId: 'zz' }), otlpSpan({ endTimeUnixNano: '1' }), otlpSpan({ startTimeUnixNano: 'x' }), null as never]))).toEqual({ spans: [], rejected: 4 });
  });

  it('never throws anything unexpected', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (body) => {
        try {
          parseOtlp(body);
        } catch (error) {
          expect((error as { status?: number }).status).toBe(400);
        }
      }),
    );
  });

  it('refuses an export with too many spans', () => {
    expect(() => parseOtlp(wrap(Array.from({ length: LIMITS.spans + 1 }, () => otlpSpan())))).toThrow('at most');
  });
});

describe('redaction', () => {
  const secrets = ['ada@example.test', 'Bearer abcdef123456', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc', 'ghp_abcdefghijklmnop', 'password=hunter22', 'Cookie: sid=12345', '4111 1111 1111 1111', 'postgres://user:pass@host/db'];

  it('removes emails, tokens, cookies, cards and passwords from text', () => {
    for (const secret of secrets) {
      const value = /(?:=|: |Bearer )(.+)$/.exec(secret)?.[1] ?? secret;
      expect(scrub(`before ${secret} after`)).not.toContain(value === 'postgres://user:pass@host/db' ? 'user:pass' : value);
    }
    expect(scrub('Cannot read properties of null (reading trim)')).toBe('Cannot read properties of null (reading trim)');
  });

  it('drops every attribute that is not on the list', () => {
    const out = new Redactor(config).redact(span({ 'http.request.header.authorization': 'x', 'user.email': 'ada@example.test', 'enduser.id': '7', 'http.route': '/api/x' }));
    expect(out.attributes).toEqual({ 'http.route': '/api/x' });
  });

  it('keeps only listed body fields and the type of the rest', () => {
    expect(JSON.parse(redactBody('{"cartId":"c1","email":"a@b.test","note":"hi","n":4,"o":{"a":1},"__proto__":1}', ['cartId'])!)).toEqual({ cartId: 'c1', email: { $removed: 'email' }, note: { $removed: 'string' }, n: { $removed: 'number' }, o: { $removed: 'object' } });
    expect(redactBody('not json', [])).toBeNull();
  });

  it('keeps nothing of a body by default', () => {
    const out = new Redactor(config).redact(span({ 'http.request.method': 'POST', 'http.route': '/api/other', 'codecity.request.body': '{"a":"secret value"}' }));
    expect(JSON.stringify(out)).not.toContain('secret value');
  });

  it('keeps listed query values only, and hashes sessions', () => {
    const out = new Redactor(config).redact(span({ 'http.request.method': 'GET', 'http.route': '/api/search', 'url.path': '/api/search/ada@example.test', 'url.query': 'q=ink&me=ada', 'session.id': 'raw-session' }));
    expect(out.attributes['url.query']).toBe('q=ink&me=%5Bremoved%5D');
    expect(JSON.stringify(out)).not.toMatch(/raw-session|ada@/);
    expect(out.attributes['session.hash']).toMatch(/^[0-9a-f]{12}$/);
  });

  it('cuts stacks to repository paths', () => {
    const stack = 'TypeError: secret\n    at run (file:///home/ada/work/src/domain/a.ts:3:9)\n    at C:\\Users\\ada\\x\\src\\b.ts:1:2\n    at x (/home/ada/work/node_modules/fastify/lib/h.js:1:1)\n    at node:internal/y:1:1';
    expect(scrubStack(stack, ['src'])).toBe('    at run (src/domain/a.ts:3:9)\n    at src/b.ts:1:2\n    at x (node_modules/fastify/lib/h.js:1:1)\n    at node:internal/y:1:1');
  });

  it('names tables without keeping SQL', () => {
    expect(tablesInSql('SELECT "public"."Order"."id" FROM "public"."Order" JOIN "Cart" ON 1=1 WHERE email = \'a\'')).toEqual(['Order', 'Cart']);
  });
});

describe('receiver', () => {
  const stores: SpanStore[] = [];
  const make = (options = {}) => {
    const store = new SpanStore();
    stores.push(store);
    return { store, app: receiver(store, config, options) };
  };
  afterEach(() => stores.splice(0).forEach((store) => store.close()));

  it('stores redacted spans only', async () => {
    const { store, app } = make();
    const response = await app.inject({ method: 'POST', url: '/v1/traces', payload: wrap([otlpSpan({ attributes: [attr('http.request.method', 'POST'), attr('http.route', '/api/checkout'), attr('codecity.request.body', '{"cartId":"c1","email":"ada@example.test"}')] })]) });
    expect(response.statusCode).toBe(200);
    expect(JSON.stringify(store.all())).not.toContain('ada@example.test');
    expect(store.all()[0]!.attributes['codecity.request.body']).toContain('c1');
  });

  it('answers protobuf, compression, bad JSON and huge bodies with a plain reason', async () => {
    const { app } = make();
    const send = (payload: string, headers: Record<string, string>) => app.inject({ method: 'POST', url: '/v1/traces', payload, headers });
    expect((await send('x', { 'content-type': 'application/x-protobuf' })).statusCode).toBe(415);
    expect((await send('{}', { 'content-type': 'application/json', 'content-encoding': 'gzip' })).statusCode).toBe(415);
    expect((await send('{', { 'content-type': 'application/json' })).statusCode).toBe(400);
    expect((await send(`"${'x'.repeat(LIMITS.bodyBytes)}"`, { 'content-type': 'application/json' })).statusCode).toBe(413);
  });

  it('limits the rate', async () => {
    const { app } = make({ spansPerSecond: 1, now: () => 0 });
    const payload = wrap(Array.from({ length: 6 }, (_, i) => otlpSpan({ spanId: `${i + 1}`.padStart(16, '0') })));
    expect((await app.inject({ method: 'POST', url: '/v1/traces', payload })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/v1/traces', payload })).statusCode).toBe(429);
  });

  it('treats SQL in names as text', async () => {
    const { store, app } = make();
    await app.inject({ method: 'POST', url: '/v1/traces', payload: wrap([otlpSpan({ name: "'); DROP TABLE spans; --" })]) });
    expect(store.all()).toHaveLength(1);
  });

  it('remembers what a person thinks of a finding', () => {
    const { store } = make();
    store.mark("f'1", 'real');
    store.mark('f2', 'not-useful');
    store.mark('f2', null);
    expect([...store.marks()]).toEqual([["f'1", 'real']]);
  });

  it('refills its budget over time', () => {
    let now = 0;
    const budget = new Budget(10, 20, () => now);
    expect(budget.take(20)).toBe(true);
    expect(budget.take(1)).toBe(false);
    now = 500;
    expect(budget.take(5)).toBe(true);
  });
});
