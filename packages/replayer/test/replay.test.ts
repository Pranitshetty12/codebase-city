import { describe, expect, it } from 'vitest';
import type { Finding, Trace } from '@codecity/correlator';
import { decideLabel, REPEATS } from '@codecity/correlator';
import { confirm, failingTest, isolationFlags, makePlans, reproduced, signature } from '../src/index.ts';
import type { Plan, Run } from '../src/index.ts';

const plan: Plan = { mode: 'session', steps: [{ method: 'GET', url: '/a', body: null, returned: {} }], expect: { status: 500, type: 'TypeError' }, route: 'GET /a', traceId: 't', filled: [] };
const ok: Run = { results: [{ status: 200, ms: 1, error: null }] };
const bad = (type = 'TypeError'): Run => ({ results: [{ status: 500, ms: 1, error: { type, name: type, message: '', frame: '' } }] });
const side = (commit: string, runs: Run[]) => {
  let i = 0;
  const calls = { count: 0 };
  return { calls, commit, run: async () => (calls.count++, runs[Math.min(i++, runs.length - 1)]!) };
};
const label = (confirmation: Parameters<typeof decideLabel>[0]['replay']) => decideLabel({ mapped: true, suspects: 1, replay: confirmation });

describe('confirm', () => {
  it('confirms a failure that only the suspect has, 5 of 5', async () => {
    const suspect = side('a', [bad()]);
    const parent = side('b', [ok]);
    const result = await confirm(plan, suspect, parent);
    expect(label(result)).toBe('CONFIRMED');
    expect(suspect.calls.count).toBe(2 + REPEATS);
    expect(result.suspect.failed).toHaveLength(5);
  });

  it('runs controls first and stops when a version disagrees with itself', async () => {
    const suspect = side('a', [bad(), ok, bad()]);
    const result = await confirm(plan, suspect, side('b', [ok]));
    expect(result.suspect.control).toBe(false);
    expect(result.suspect.repeats).toHaveLength(0);
    expect(label(result)).toBe('UNSTABLE');
  });

  it('is unstable when the parent disagrees with itself, even if the suspect always fails', async () => {
    expect(label(await confirm(plan, side('a', [bad()]), side('b', [ok, bad(), ok, ok, ok, ok, ok])))).toBe('UNSTABLE');
  });

  it('does not confirm 4 of 5', async () => {
    expect(label(await confirm(plan, side('a', [bad(), bad(), bad(), bad(), bad(), bad(), ok]), side('b', [ok])))).toBe('UNSTABLE');
  });

  it('does not confirm a failure both versions have, or neither', async () => {
    expect(label(await confirm(plan, side('a', [bad()]), side('b', [bad()])))).toBe('LIKELY');
    expect(label(await confirm(plan, side('a', [ok]), side('b', [ok])))).toBe('LIKELY');
  });

  it('does not count a different failure as the observed one', async () => {
    expect(reproduced(bad('RangeError'), plan)).toBe(false);
    expect(label(await confirm(plan, side('a', [bad('RangeError')]), side('b', [ok])))).not.toBe('CONFIRMED');
  });

  it('does not confirm when a run breaks', async () => {
    expect(label(await confirm(plan, side('a', [bad()]), side('b', [{ broken: 'x' }])))).toBe('UNSTABLE');
    expect(reproduced({ results: [] }, plan)).toBeNull();
  });

  it('ignores times in a signature', () => {
    expect(signature({ results: [{ status: 200, ms: 1, error: null }] })).toBe(signature({ results: [{ status: 200, ms: 99, error: null }] }));
  });
});

const trace = (id: string, at: number, method: string, route: string, status: number, extra: object = {}): Trace =>
  ({ id, at, route: `${method} ${route}`, status, failed: status >= 500, session: 's1', revision: 'r', spans: [], children: new Map(), root: { attributes: { 'http.request.method': method, 'url.path': route, ...extra } } }) as unknown as Trace;
const finding = (example: string): Finding => ({ since: 0, last: 100, routes: [{ route: 'POST /api/checkout' }], example: { traceId: example, status: 500 }, cause: { kind: 'exception', type: 'TypeError' } }) as unknown as Finding;

describe('plans', () => {
  const traces = [
    trace('1', 1, 'POST', '/api/carts', 201, { 'codecity.request.body': '{"customerId":2,"email":{"$removed":"email"}}', 'codecity.response.body': '{"id":"cart-1234"}' }),
    trace('2', 2, 'POST', '/api/checkout', 500, { 'codecity.request.body': '{"cartId":"cart-1234"}' }),
  ];

  it('sends what the same visitor sent, and says what had to be filled in', () => {
    const [first] = makePlans(finding('2'), traces);
    expect(first!.steps.map((step) => step.url)).toEqual(['/api/carts', '/api/checkout']);
    expect(first!.filled).toEqual(['body field email']);
    expect(first!.steps[0]!.returned).toEqual({ id: 'cart-1234' });
  });

  it('refuses methods and addresses that are not plain requests', () => {
    expect(makePlans(finding('3'), [trace('3', 3, 'POST', '/api/checkout', 500, { 'http.request.method': 'CONNECT' })])[0]!.steps).toHaveLength(0);
    expect(makePlans(finding('3'), [trace('3', 3, 'POST', '/api/checkout', 500, { 'url.path': 'http://evil.test/' })])[0]!.steps).toHaveLength(0);
  });

  it('writes a test that uses the ids of its own run', () => {
    const code = failingTest(makePlans(finding('2'), traces)[0]!, { app: 'src/app.ts', export: 'buildApp', testFolder: 'test', title: 'checkout' });
    expect(code).toContain('const id1 = answer1.json().id;');
    expect(code).toContain('"cartId": `${id1}`');
    expect(code).toContain('toBeLessThan(500)');
  });

  it('cannot be made to write code by a hostile trace', () => {
    const evil = '"); process.exit(1); //</script>${process.exit()}`';
    const code = failingTest({ ...plan, steps: [{ method: 'POST', url: '/a', body: JSON.stringify({ x: 'v'.repeat(5), [evil]: evil }), returned: { x: 'vvvvv' } }, { method: 'GET', url: `/b/vvvvv/${evil}`, body: null, returned: {} }] }, { app: 'src/app.ts', export: 'buildApp', testFolder: 'test', title: evil });
    expect(code).not.toContain('</script>');
    expect(code).not.toMatch(/[^\\]\$\{process/);
    expect(() => failingTest(plan, { app: 'a.ts', export: 'x;y', testFolder: 'test', title: '' })).toThrow();
  });
});

describe('isolation', () => {
  it('always has every limit and never a mount or a socket', () => {
    const flags = isolationFlags('r', 'n').join(' ');
    for (const part of ['--user 1000:1000', '--read-only', '--cap-drop ALL', 'no-new-privileges', '--memory 640m', '--memory-swap 640m', '--cpus', '--pids-limit', '--network n']) expect(flags).toContain(part);
    expect(flags).not.toMatch(/docker\.sock|--volume|-v |--mount|--privileged/);
  });
});
