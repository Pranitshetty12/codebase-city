import type { CityModel } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';
import { buildingState } from './labels.ts';
import type { BuildingState } from './labels.ts';
import type { Mapping } from './map.ts';
import type { Trace } from './traces.ts';

export interface RouteTraffic {
  route: string;
  requests: number;
  failed: number;
  /** Milliseconds. */
  median: number;
  p95: number;
}

export interface TrafficEdge {
  from: string;
  to: string;
  requests: number;
  failed: number;
}

export interface TrafficBucket {
  at: number;
  requests: number;
  failed: number;
  /** Building to requests, failing requests. */
  buildings: Record<string, [number, number]>;
}

export interface BuildingTraffic {
  path: string;
  requests: number;
  failed: number;
  share: number;
  observed: number;
  inferred: number;
  state: BuildingState;
}

export interface Traffic {
  from: number;
  to: number;
  bucketMs: number;
  requests: number;
  failed: number;
  buildings: BuildingTraffic[];
  routes: RouteTraffic[];
  edges: TrafficEdge[];
  buckets: TrafficBucket[];
}

const quantile = (sorted: readonly number[], q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;

/** The buildings a request ran code in, in order, with the link from one to the next. */
export function buildingPath(trace: Trace, mappings: ReadonlyMap<Span, Mapping>): { building: string; from: string | null; span: Span; mapping: Mapping }[] {
  const steps: { building: string; from: string | null; span: Span; mapping: Mapping }[] = [];
  const visit = (span: Span, from: string | null): void => {
    const mapping = mappings.get(span);
    let here = from;
    if (mapping) {
      here = mapping.table ?? mapping.building;
      if (here !== from) steps.push({ building: here, from, span, mapping });
    }
    for (const child of trace.children.get(span.spanId) ?? []) visit(child, here);
  };
  visit(trace.root, null);
  return steps;
}

export function measureTraffic(model: CityModel, traces: readonly Trace[], mappings: ReadonlyMap<Span, Mapping>, burning: ReadonlySet<string>, buckets = 60): Traffic {
  const from = traces[0]?.at ?? 0;
  const to = Math.max(from + 1, ...traces.slice(-200).map((trace) => trace.root.end));
  const bucketMs = Math.max(250, (to - from) / buckets);
  const result: Traffic = { from, to, bucketMs, requests: traces.length, failed: 0, buildings: [], routes: [], edges: [], buckets: [] };
  const totals = new Map<string, { requests: number; failed: number; observed: number; inferred: number }>();
  const edges = new Map<string, TrafficEdge>();
  const routes = new Map<string, { failed: number; times: number[] }>();
  for (let i = 0; i < Math.ceil((to - from) / bucketMs); i++) result.buckets.push({ at: Math.round(from + i * bucketMs), requests: 0, failed: 0, buildings: {} });
  for (const trace of traces) {
    if (trace.failed) result.failed++;
    const route = routes.get(trace.route) ?? { failed: 0, times: [] };
    route.times.push(trace.root.end - trace.root.start);
    if (trace.failed) route.failed++;
    routes.set(trace.route, route);
    const bucket = result.buckets[Math.min(result.buckets.length - 1, Math.floor((trace.at - from) / bucketMs))];
    if (bucket) {
      bucket.requests++;
      if (trace.failed) bucket.failed++;
    }
    const seen = new Set<string>();
    const seenEdges = new Set<string>();
    for (const step of buildingPath(trace, mappings)) {
      const key = step.from ? `${step.from}>${step.building}` : null;
      if (key && !seenEdges.has(key)) {
        seenEdges.add(key);
        const edge = edges.get(key) ?? { from: step.from!, to: step.building, requests: 0, failed: 0 };
        edge.requests++;
        if (trace.failed) edge.failed++;
        edges.set(key, edge);
      }
      if (seen.has(step.building)) continue;
      seen.add(step.building);
      const entry = totals.get(step.building) ?? { requests: 0, failed: 0, observed: 0, inferred: 0 };
      entry.requests++;
      entry[step.mapping.origin]++;
      if (trace.failed) entry.failed++;
      totals.set(step.building, entry);
      if (bucket) {
        const cell = (bucket.buildings[step.building] ??= [0, 0]);
        cell[0]++;
        if (trace.failed) cell[1]++;
      }
    }
  }
  const ids = [...model.buildings.map((item) => item.id), ...model.tables.map((item) => item.id)];
  const fog = new Set(model.buildings.filter((item) => item.unknown).map((item) => item.id));
  result.buildings = ids.map((path) => {
    const entry = totals.get(path) ?? { requests: 0, failed: 0, observed: 0, inferred: 0 };
    return { path, ...entry, share: traces.length === 0 ? 0 : entry.requests / traces.length, state: buildingState({ unknown: fog.has(path), burning: burning.has(path), requests: entry.requests }) };
  });
  result.edges = [...edges.values()].sort((a, b) => b.requests - a.requests);
  result.routes = [...routes]
    .map(([route, { failed, times }]) => {
      const sorted = times.sort((a, b) => a - b);
      return { route, requests: sorted.length, failed, median: Math.round(quantile(sorted, 0.5) * 10) / 10, p95: Math.round(quantile(sorted, 0.95) * 10) / 10 };
    })
    .sort((a, b) => b.requests - a.requests);
  return result;
}
