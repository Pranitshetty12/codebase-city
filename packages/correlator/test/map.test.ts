import { describe, expect, it } from 'vitest';
import { appFrames, buildTraces, buildingState, decideLabel, mapAll, measureTraffic, selfTime } from '../src/index.ts';
import type { ReplayOutcome } from '../src/index.ts';
import { model, request } from './helpers.ts';

const modelFor = () => model;

describe('mapping', () => {
  it('keeps observed, inferred and unmapped apart', () => {
    const spans = request({ at: 0, extra: [{ attributes: { model: 'Order' } }] });
    const { report, mappings } = mapAll(modelFor, spans);
    expect(report).toMatchObject({ spans: 4, observed: 1, inferred: 2, unmapped: 1, unmappedNames: [{ name: 'mystery', count: 1 }] });
    expect([...mappings.values()].map((item) => item.origin)).toEqual(['inferred', 'observed', 'inferred']);
  });

  it('never invents a place for a path that is not in the repository', () => {
    expect(mapAll(modelFor, request({ at: 0, extra: [{ attributes: { 'code.file.path': '../../etc/passwd' } }, { attributes: { 'code.file.path': 'elsewhere/pay.ts' } }] })).report.unmapped).toBe(3);
  });

  it('reads only frames from this repository', () => {
    expect(appFrames(model, '    at async Object.pay (src/pay.ts:12:3)\n    at src/cart.ts:4:1\n    at x (node_modules/src/pay.ts:1:1)\n    at node:internal/a:1:1')).toEqual([{ building: 'src/pay.ts', function: 'pay', line: 12 }, { building: 'src/cart.ts', function: 'load', line: 4 }]);
  });

  it('measures time spent outside children', () => {
    const [trace] = buildTraces(request({ at: 0, ms: 100 }));
    expect(selfTime(trace!, trace!.root)).toBe(2);
  });
});

describe('traffic', () => {
  const spans = [...request({ at: 0 }), ...request({ at: 1000, status: 500, error: {} })];
  const { mappings } = mapAll(modelFor, spans);
  const traffic = measureTraffic(model, buildTraces(spans), mappings, new Set(['src/pay.ts']));
  const state = Object.fromEntries(traffic.buildings.map((item) => [item.path, item.state]));

  it('counts each request once per building', () => {
    expect(traffic.buildings.find((item) => item.path === 'src/pay.ts')).toMatchObject({ requests: 2, failed: 1, observed: 2, inferred: 0 });
    expect(traffic.edges).toEqual([{ from: 'src/routes.ts', to: 'src/pay.ts', requests: 2, failed: 1 }]);
  });

  it('never turns silence into good news', () => {
    expect(state).toEqual({ 'src/routes.ts': 'active', 'src/pay.ts': 'burning', 'src/cart.ts': 'no-signal', 'src/old.py': 'unknown', 'table:Order': 'no-signal' });
    expect(buildingState({ unknown: true, burning: false, requests: 9 })).toBe('unknown');
  });

  it('does not count spans it could not place as traffic', () => {
    expect(traffic.buildings.reduce((sum, item) => sum + item.observed + item.inferred, 0)).toBe(4);
  });
});

describe('labels', () => {
  const side = (control: boolean, failed: (boolean | null)[]) => ({ commit: 'x', control, failed });
  const all = (value: boolean): boolean[] => Array(5).fill(value);
  const label = (replay: ReplayOutcome | null, suspects = 1, mapped = true) => decideLabel({ mapped, suspects, replay });

  it('confirms only 5 of 5 against 0 of 5 with both controls', () => {
    expect(label({ suspect: side(true, all(true)), parent: side(true, all(false)) })).toBe('CONFIRMED');
    for (const [a, b] of [[false, true], [true, false], [false, false]] as const) expect(label({ suspect: side(a, all(true)), parent: side(b, all(false)) })).toBe('UNSTABLE');
    expect(label({ suspect: side(true, [true, true, true, true]), parent: side(true, all(false)) })).toBe('LIKELY');
    expect(label({ suspect: side(true, [true, true, true, true, null]), parent: side(true, all(false)) })).toBe('LIKELY');
    expect(label({ suspect: side(true, all(true)), parent: side(true, [false, false, true, false, false]) })).toBe('UNSTABLE');
  });

  it('says unknown without a mapping or a suspect', () => {
    expect(label(null, 1, false)).toBe('UNKNOWN');
    expect(label(null, 0)).toBe('UNKNOWN');
    expect(label(null, 2)).toBe('LIKELY');
  });
});
