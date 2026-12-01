import { createHash } from 'node:crypto';
import type { CityModel } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';
import { appFrames } from './map.ts';
import type { Frame, Mapping } from './map.ts';
import { selfTime } from './traces.ts';
import type { Trace } from './traces.ts';

export interface Cause {
  key: string;
  kind: 'exception' | 'timeout' | 'status';
  type: string;
  message: string;
  frames: Frame[];
  /** For a timeout: the function that used the time. */
  slow: { building: string; function: string; ms: number } | null;
}

const TIMEOUT = /timeout|deadline|abort|ETIMEDOUT/i;

/** Why one request failed. The message is kept for people but is not part of the identity. */
export function causeOf(model: CityModel, trace: Trace, mappings: ReadonlyMap<Span, Mapping>): Cause {
  // The innermost span that failed is closest to the cause.
  const depth = (span: Span): number => {
    let steps = 0;
    for (let id = span.parentId; id; id = trace.spans.find((item) => item.spanId === id)?.parentId ?? null) steps++;
    return steps;
  };
  // A handled error leaves its request working, so spans that did not fail are ignored.
  const failing = trace.spans.filter((span) => span.exceptions.length > 0 && (span.error || span === trace.root)).sort((a, b) => depth(b) - depth(a) || a.exceptions[0]!.at - b.exceptions[0]!.at);
  const rootException = trace.root.exceptions[0];
  const timedOut = rootException !== undefined && TIMEOUT.test(rootException.type);
  const chosen = timedOut ? rootException : failing[0]?.exceptions[0];
  if (!chosen) return { key: `status|${trace.route}|${trace.status}`, kind: 'status', type: `HTTP ${trace.status ?? 'error'}`, message: 'The request failed and no exception was recorded', frames: [], slow: null };
  const frames = appFrames(model, chosen.stack);
  if (timedOut) {
    let slow: Cause['slow'] = null;
    for (const span of trace.spans) {
      const mapping = mappings.get(span);
      if (!mapping || mapping.origin !== 'observed' || span === trace.root) continue;
      const ms = selfTime(trace, span, chosen.at);
      if (!slow || ms > slow.ms) slow = { building: mapping.building, function: mapping.function ?? span.name, ms: Math.round(ms) };
    }
    return { key: `timeout|${trace.route}|${slow ? `${slow.building}#${slow.function}` : chosen.type}`, kind: 'timeout', type: chosen.type, message: chosen.message, frames, slow };
  }
  const top = frames[0];
  return { key: `exception|${chosen.type}|${top ? `${top.building}#${top.function}` : trace.route}`, kind: 'exception', type: chosen.type, message: chosen.message, frames, slow: null };
}

export interface Window {
  requests: number;
  failed: number;
}

export interface Fire {
  id: string;
  cause: Cause;
  since: number;
  /** When the last failing request of the fire began. */
  last: number;
  /** Whether requests after the fire went through. Null means there were none, so nobody knows. */
  out: boolean | null;
  before: Window;
  during: Window;
  after: Window;
  /** How much better "something changed here" explains the numbers than "nothing changed". */
  strength: number;
  baseline: 'measured' | 'unknown';
  routes: string[];
  traces: Trace[];
}

/** Fixed before the held-out evaluation ran. */
export const FIRE = { strength: 9, minFailed: 3, minRise: 0.03, minBaseline: 20 };

const term = (k: number, n: number): number => (k === 0 || k === n || n === 0 ? 0 : k * Math.log(k / n) + (n - k) * Math.log(1 - k / n));

/** Finds the stretch of requests whose failure rate is most unlike the rest. */
export function strongestStretch(failed: readonly boolean[]): { from: number; to: number; strength: number } | null {
  const n = failed.length;
  const sums = [0];
  for (const item of failed) sums.push(sums.at(-1)! + (item ? 1 : 0));
  const total = sums[n]!;
  if (total === 0) return null;
  const base = term(total, n);
  const positions = failed.flatMap((item, i) => (item ? [i] : []));
  // A fire begins and ends at a failing request. Thin out long lists so the search stays quick.
  const step = Math.max(1, Math.ceil(positions.length / 160));
  const starts = positions.filter((_, i) => i % step === 0);
  const ends = positions.filter((_, i) => (positions.length - 1 - i) % step === 0);
  let best: { from: number; to: number; strength: number } | null = null;
  for (const from of starts) {
    for (const to of ends) {
      if (to < from) continue;
      const inside = to - from + 1;
      const k = sums[to + 1]! - sums[from]!;
      const outside = n - inside;
      const rest = total - k;
      if (outside > 0 && k / inside <= rest / outside) continue;
      const strength = term(k, inside) + term(rest, outside) - base;
      if (!best || strength > best.strength + 1e-9 || (Math.abs(strength - best.strength) <= 1e-9 && inside > best.to - best.from + 1)) best = { from, to, strength };
    }
  }
  return best;
}

export function findFires(modelFor: (revision: string | null) => CityModel, traces: readonly Trace[], mappings: ReadonlyMap<Span, Mapping>): Fire[] {
  const groups = new Map<string, { cause: Cause; traces: Trace[] }>();
  for (const trace of traces) {
    if (!trace.failed) continue;
    const cause = causeOf(modelFor(trace.revision), trace, mappings);
    const group = groups.get(cause.key);
    if (group) group.traces.push(trace);
    else groups.set(cause.key, { cause, traces: [trace] });
  }
  const fires: Fire[] = [];
  for (const { cause, traces: failing } of groups.values()) {
    const routes = [...new Set(failing.map((trace) => trace.route))].sort();
    const mine = new Set(failing);
    const all = traces.filter((trace) => routes.includes(trace.route));
    const stretch = strongestStretch(all.map((trace) => mine.has(trace)));
    if (!stretch) continue;
    const count = (list: readonly Trace[]): Window => ({ requests: list.length, failed: list.filter((trace) => mine.has(trace)).length });
    const before = count(all.slice(0, stretch.from));
    const during = count(all.slice(stretch.from, stretch.to + 1));
    const after = count(all.slice(stretch.to + 1));
    const outside = { requests: before.requests + after.requests, failed: before.failed + after.failed };
    const baseline = before.requests >= FIRE.minBaseline ? 'measured' : 'unknown';
    const rate = (window: Window): number => (window.requests === 0 ? 0 : window.failed / window.requests);
    // Without a baseline there is nothing to rise above, so many failures are needed instead.
    const rises = baseline === 'measured' ? stretch.strength >= FIRE.strength && rate(during) - rate(before) >= FIRE.minRise && rate(during) > rate(outside) : during.failed >= 10 && rate(during) >= 0.1;
    if (during.failed < FIRE.minFailed || !rises) continue;
    const start = all[stretch.from]!;
    const first = failing.find((trace) => trace.at >= start.at) ?? failing[0]!;
    fires.push({
      id: createHash('sha256').update(`${cause.key}|${first.revision ?? ''}`).digest('hex').slice(0, 12),
      cause, routes, before, during, after, baseline, strength: Math.round(stretch.strength * 10) / 10,
      since: first.at, last: all[stretch.to]!.at, out: after.requests >= 5 ? rate(after) <= Math.max(rate(before), 0.01) : after.requests === 0 ? null : false,
      traces: failing.filter((trace) => trace.at >= start.at),
    });
  }
  return fires.sort((a, b) => b.during.failed - a.during.failed);
}

export interface Noise {
  type: string;
  building: string | null;
  function: string | null;
  count: number;
  requests: number;
  message: string;
}

/** Errors that were recorded inside requests that still worked. They are listed, never called fires. */
export function findNoise(modelFor: (revision: string | null) => CityModel, traces: readonly Trace[]): Noise[] {
  const groups = new Map<string, Noise & { seen: Set<string> }>();
  for (const trace of traces) {
    if (trace.failed || (trace.status ?? 500) >= 400) continue;
    for (const span of trace.spans) {
      for (const exception of span.exceptions) {
        const frame = appFrames(modelFor(trace.revision), exception.stack)[0];
        const key = `${exception.type}|${frame?.building}|${frame?.function}`;
        const noise = groups.get(key) ?? { type: exception.type, building: frame?.building ?? null, function: frame?.function ?? null, count: 0, requests: 0, message: exception.message, seen: new Set<string>() };
        noise.seen.add(trace.id);
        noise.requests = noise.seen.size;
        noise.count++;
        groups.set(key, noise);
      }
    }
  }
  return [...groups.values()].map(({ seen: _seen, ...noise }) => noise).sort((a, b) => b.requests - a.requests);
}
