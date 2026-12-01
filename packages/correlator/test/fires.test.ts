import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Span } from '@codecity/collector';
import { buildTraces, findFires, findNoise, mapAll, strongestStretch } from '../src/index.ts';
import { model, request } from './helpers.ts';

const modelFor = () => model;
const fires = (spans: Span[]) => findFires(modelFor, buildTraces(spans), mapAll(modelFor, spans).mappings);
const many = (count: number, from: number, options: (i: number) => object = () => ({})): Span[] => Array.from({ length: count }, (_, i) => request({ at: from + i * 100, ...options(i) })).flat();

describe('fires', () => {
  it('finds a rise above the baseline, when it began, and that it went out', () => {
    const spans = [...many(50, 0), ...many(30, 10_000, (i) => (i % 3 === 0 ? {} : { status: 500, error: {} })), ...many(20, 20_000)];
    const [fire, ...rest] = fires(spans);
    expect(rest).toEqual([]);
    expect(fire).toMatchObject({ since: 10_100, out: true, baseline: 'measured', routes: ['POST /api/pay'] });
    expect(fire!.before).toEqual({ requests: 51, failed: 0 });
    expect(fire!.during.failed).toBe(20);
  });

  it('stays quiet about a route that always fails a little', () => {
    expect(fires(many(300, 0, (i) => (i % 12 === 0 ? { status: 500, error: {} } : {})))).toEqual([]);
  });

  it('stays quiet about more traffic, client errors and slow answers', () => {
    expect(fires([...many(40, 0), ...many(400, 10_000, (i) => ({ status: i % 4 === 0 ? 404 : 200, ms: 900 }))])).toEqual([]);
  });

  it('stays quiet about one or two failures', () => {
    expect(fires([...many(60, 0), ...request({ at: 9000, status: 500, error: {} }), ...request({ at: 9100, status: 500, error: {} }), ...many(60, 10_000)])).toEqual([]);
  });

  it('groups by where the error came from, not by its message', () => {
    const spans = [...many(40, 0), ...many(20, 10_000, (i) => ({ status: 500, error: { message: `order ${i} broke` } }))];
    expect(fires(spans)).toHaveLength(1);
  });

  it('separates two causes with the same message', () => {
    const spans = [...many(40, 0), ...many(40, 10_000, (i) => ({ status: 500, error: i % 2 ? { stack: '    at tax (src/pay.ts:33:1)' } : {} }))];
    expect(fires(spans).map((fire) => fire.cause.key).sort()).toEqual(['exception|TypeError|src/pay.ts#pay', 'exception|TypeError|src/pay.ts#tax']);
  });

  it('says the baseline is unknown when there was nothing before', () => {
    expect(fires(many(40, 0, () => ({ status: 500, error: {} })))[0]).toMatchObject({ baseline: 'unknown', out: null });
  });

  it('blames the function that used the time for a timeout', () => {
    const slow = (i: number): Span[] => {
      const [root, pay, other] = request({ at: 10_000 + i * 2000, status: 504, ms: 1300 });
      root!.exceptions = [{ type: 'DeadlineError', message: 'late', stack: '', at: root!.start + 1200 }];
      return [root!, { ...pay!, end: pay!.start + 1800 }, other!];
    };
    const [fire] = fires([...many(40, 0), ...Array.from({ length: 12 }, (_, i) => slow(i)).flat()]);
    expect(fire!.cause).toMatchObject({ kind: 'timeout', slow: { building: 'src/pay.ts', function: 'pay' } });
  });

  it('lists handled errors as noise and never as fires', () => {
    const spans = [...many(40, 0), ...many(40, 10_000, () => ({ error: { handled: true } }))];
    expect(fires(spans)).toEqual([]);
    expect(findNoise(modelFor, buildTraces(spans))).toMatchObject([{ type: 'TypeError', building: 'src/pay.ts', function: 'pay', requests: 40 }]);
  });

  it('finds the stretch a brute force search finds', () => {
    const term = (k: number, n: number): number => (k === 0 || k === n || n === 0 ? 0 : k * Math.log(k / n) + (n - k) * Math.log(1 - k / n));
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 40 }), (failed) => {
        const total = failed.filter(Boolean).length;
        let best = -Infinity;
        for (let from = 0; from < failed.length; from++) {
          for (let to = from; to < failed.length; to++) {
            if (!failed[from] || !failed[to]) continue;
            const inside = to - from + 1;
            const k = failed.slice(from, to + 1).filter(Boolean).length;
            if (inside < failed.length && k / inside <= (total - k) / (failed.length - inside)) continue;
            best = Math.max(best, term(k, inside) + term(total - k, failed.length - inside) - term(total, failed.length));
          }
        }
        const found = strongestStretch(failed);
        if (total === 0) expect(found).toBeNull();
        else expect(found!.strength).toBeCloseTo(best, 6);
      }),
    );
  });
});
