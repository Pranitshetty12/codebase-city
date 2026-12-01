import { findRoute } from '@codecity/analyzer';
import type { CityModel } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';

/** OBSERVED: the span says where its code is. INFERRED: worked out from a route or a table. */
export type Origin = 'observed' | 'inferred';

export interface Mapping {
  building: string;
  function: string | null;
  line: number | null;
  origin: Origin;
  /** A table, when the span is a query. */
  table: string | null;
}

export interface Frame {
  building: string;
  function: string;
  line: number;
}

/** A path in a span or a stack, matched to a file in the model by its ending. */
export function buildingFor(model: CityModel, path: string): string | null {
  const clean = path.replace(/^file:\/\//, '').replace(/\\/g, '/');
  let best: string | null = null;
  for (const { path: own } of model.buildings) if ((clean === own || clean.endsWith(`/${own}`)) && (!best || own.length > best.length)) best = own;
  return best;
}

/** The innermost named function around a line. */
export function functionAt(model: CityModel, building: string, line: number): string | null {
  const functions = model.buildings.find((item) => item.id === building)?.functions ?? [];
  const around = functions.filter((item) => item.line <= line && line <= item.endLine).sort((a, b) => a.endLine - a.line - (b.endLine - b.line));
  return around[0]?.name ?? null;
}

/** The frames of a stack that are in this repository, innermost first. */
export function appFrames(model: CityModel, stack: string): Frame[] {
  const frames: Frame[] = [];
  for (const line of stack.split('\n')) {
    const match = /^\s*at (?:(.*?) )?\(?([^()]+?):(\d+):\d+\)?$/.exec(line);
    if (!match || match[2]!.includes('node_modules/')) continue;
    const building = buildingFor(model, match[2]!);
    if (!building) continue;
    const at = Number(match[3]);
    frames.push({ building, line: at, function: functionAt(model, building, at) ?? (match[1]?.replace(/^(?:async |new |Object\.)+/, '') || 'this file') });
  }
  return frames;
}

/** Maps one span. Null means it could not be mapped, which is reported and never counted as healthy. */
export function mapSpan(model: CityModel, span: Span): Mapping | null {
  const file = span.attributes['code.file.path'];
  if (typeof file === 'string') {
    const building = buildingFor(model, file);
    if (building) {
      const line = typeof span.attributes['code.line.number'] === 'number' ? span.attributes['code.line.number'] : null;
      const named = span.attributes['code.function.name'];
      const name = typeof named === 'string' ? (named.split('.').pop() ?? named) : line === null ? null : functionAt(model, building, line);
      return { building, function: name, line, origin: 'observed', table: null };
    }
  }
  if (span.kind === 'server') {
    const method = String(span.attributes['http.request.method'] ?? '');
    const path = String(span.attributes['http.route'] || span.attributes['url.path'] || '');
    const route = path ? (model.routes.find((item) => item.method === method && item.path === path) ?? findRoute(model, method, path)) : null;
    if (route) return { building: route.file, function: null, line: route.line, origin: 'inferred', table: null };
  }
  const named = String(span.attributes.model ?? span.attributes['db.collection.name'] ?? '') || String(span.attributes['codecity.db.tables'] ?? '').split(',')[0]!;
  const table = named ? model.tables.find((item) => item.name === named) : undefined;
  if (table) return { building: table.file, function: null, line: table.line, origin: 'inferred', table: table.id };
  return null;
}

export interface MappingReport {
  spans: number;
  observed: number;
  inferred: number;
  unmapped: number;
  /** Names of the spans that were not mapped, most frequent first. */
  unmappedNames: { name: string; count: number }[];
}

export function mapAll(modelFor: (revision: string | null) => CityModel, spans: readonly Span[]): { mappings: Map<Span, Mapping>; report: MappingReport } {
  const mappings = new Map<Span, Mapping>();
  const names = new Map<string, number>();
  const report: MappingReport = { spans: spans.length, observed: 0, inferred: 0, unmapped: 0, unmappedNames: [] };
  for (const span of spans) {
    const mapping = mapSpan(modelFor(span.revision), span);
    if (mapping) {
      mappings.set(span, mapping);
      report[mapping.origin]++;
    } else {
      report.unmapped++;
      names.set(span.name, (names.get(span.name) ?? 0) + 1);
    }
  }
  report.unmappedNames = [...names].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }));
  return { mappings, report };
}
