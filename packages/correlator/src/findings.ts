import { featuresFor } from '@codecity/analyzer';
import type { CityModel } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';
import { rankCauses } from './cause.ts';
import type { CauseResult } from './cause.ts';
import { findFires, findNoise } from './fires.ts';
import type { Cause, Fire, Noise, Window } from './fires.ts';
import { decideLabel } from './labels.ts';
import type { Label } from './labels.ts';
import { mapAll } from './map.ts';
import type { Mapping, MappingReport } from './map.ts';
import { buildTraces } from './traces.ts';
import type { Trace } from './traces.ts';
import { measureTraffic } from './traffic.ts';
import type { Traffic } from './traffic.ts';

export interface ExampleSpan {
  id: string;
  parent: string | null;
  name: string;
  /** Milliseconds after the request began. */
  at: number;
  ms: number;
  error: boolean;
  building: string | null;
  function: string | null;
  line: number | null;
  origin: 'observed' | 'inferred' | 'unmapped';
  exception: { type: string; message: string } | null;
}

export interface Example {
  traceId: string;
  at: number;
  method: string;
  route: string;
  path: string;
  query: string;
  status: number | null;
  ms: number;
  body: string | null;
  session: string | null;
  spans: ExampleSpan[];
}

export interface RouteWindow {
  route: string;
  before: Window;
  during: Window;
  after: Window;
}

export interface AffectedFeature {
  name: string;
  page: string;
  via: { file: string; line: number; reason: string }[];
}

export interface Finding {
  id: string;
  title: string;
  sentence: string;
  action: string;
  label: Label;
  labelReason: string;
  state: 'burning' | 'out' | 'unknown';
  since: number;
  last: number;
  cause: Cause;
  before: Window;
  during: Window;
  after: Window;
  baseline: 'measured' | 'unknown';
  strength: number;
  routes: RouteWindow[];
  features: AffectedFeature[];
  sessions: number;
  causes: CauseResult;
  example: Example;
  /** The buildings that burn: where the error is thrown, or where the time went. */
  buildings: string[];
}

export interface Analysis {
  generatedAt: string;
  from: number;
  to: number;
  traces: Trace[];
  mappings: Map<Span, Mapping>;
  mapping: MappingReport;
  fires: Fire[];
  findings: Finding[];
  noise: Noise[];
  traffic: Traffic;
}

const nameOfRoutes = (model: CityModel, routes: readonly string[], features: readonly AffectedFeature[]): string => {
  if (routes.length === 1) {
    const last = routes[0]!.split(' ')[1]!.split('/').filter((part) => part !== '' && part !== 'api' && !part.startsWith(':'));
    const word = (last[0] ?? '').replace(/[-_]/g, ' ');
    // One plain word reads better than a path, but only when it says everything.
    return last.length === 1 ? word[0]!.toUpperCase() + word.slice(1) : routes[0]!;
  }
  if (features.length === 1) return features[0]!.name;
  return `${routes.length} routes`;
};

const percent = (window: Window): string => {
  if (window.requests === 0) return 'not measured';
  const value = (window.failed / window.requests) * 100;
  return value === 0 ? '0%' : value < 1 ? 'under 1%' : `${Math.round(value)}%`;
};

export const clock = (at: number): string => new Date(at).toISOString().slice(11, 16);

function exampleOf(trace: Trace, mappings: ReadonlyMap<Span, Mapping>): Example {
  const spans = [...trace.spans].sort((a, b) => a.start - b.start).slice(0, 120);
  return {
    traceId: trace.id, at: trace.at, route: trace.route, status: trace.status, session: trace.session,
    method: String(trace.root.attributes['http.request.method'] ?? ''),
    path: String(trace.root.attributes['url.path'] ?? ''),
    query: String(trace.root.attributes['url.query'] ?? ''),
    ms: Math.round((trace.root.end - trace.root.start) * 10) / 10,
    body: typeof trace.root.attributes['codecity.request.body'] === 'string' ? trace.root.attributes['codecity.request.body'] : null,
    spans: spans.map((span) => {
      const mapping = mappings.get(span);
      const exception = span.exceptions[0];
      return {
        id: span.spanId, parent: span.parentId, name: span.name, at: Math.round((span.start - trace.at) * 10) / 10, ms: Math.round((span.end - span.start) * 10) / 10, error: span.error,
        building: mapping ? (mapping.table ?? mapping.building) : null, function: mapping?.function ?? null, line: mapping?.line ?? null, origin: mapping?.origin ?? 'unmapped',
        exception: exception ? { type: exception.type, message: exception.message } : null,
      };
    }),
  };
}

export const LABEL_REASONS: Record<Label, string> = {
  CONFIRMED: 'It fails on this commit and passes on its parent, 5 times out of 5, and each version agrees with itself.',
  LIKELY: 'The evidence points here, but a replay has not proved it.',
  UNSTABLE: 'A version did not agree with itself when it was run twice, so no replay can be trusted.',
  UNKNOWN: 'Nothing in the code could be linked to this with evidence.',
  'NO SIGNAL': 'Nothing was seen in this period. That does not mean it works.',
};

/** The plain sentence and the one action, from the label and the evidence. */
export function describe(subject: string, finding: Pick<Finding, 'since' | 'state' | 'last' | 'label' | 'causes'>): { sentence: string; action: string } {
  const suspect = finding.causes.suspects[0];
  const short = suspect?.commit.slice(0, 7);
  const when = finding.state === 'burning' ? `${subject} has been failing since ${clock(finding.since)}` : finding.state === 'out' ? `${subject} failed from ${clock(finding.since)} until ${clock(finding.last)}` : `${subject} was failing when last seen at ${clock(finding.last)}`;
  const why =
    finding.label === 'CONFIRMED' ? `commit ${short} is the confirmed cause` :
    finding.label === 'LIKELY' ? (suspect ? `commit ${short} is the most likely cause, not confirmed` : 'the cause is not confirmed') :
    finding.label === 'UNSTABLE' ? 'a replay gave different answers each time, so the cause is not settled' :
    'no commit could be linked to it';
  const action =
    finding.label === 'CONFIRMED' ? (finding.state === 'out' ? `Keep the failing test for ${short} so it cannot come back.` : `Revert or fix ${short}, starting in ${suspect!.files[0] ?? 'the changed file'}.`) :
    finding.label === 'LIKELY' && suspect ? `Read ${suspect.files[0] ?? short} as changed by ${short} first.` :
    finding.label === 'UNSTABLE' ? 'Look at the two runs that disagree before trusting any replay.' :
    'Open the example request and follow it through the code.';
  return { sentence: `${when}, and ${why}.`, action };
}

/** Turns recorded spans into findings. Replay results are added afterwards. */
export async function analyse(repo: string, spans: readonly Span[], modelFor: (revision: string | null) => CityModel, prefix = ''): Promise<Analysis> {
  const traces = buildTraces(spans);
  const { mappings, report } = mapAll(modelFor, spans);
  const fires = findFires(modelFor, traces, mappings);
  const findings: Finding[] = [];
  for (const fire of fires) {
    const model = modelFor(fire.traces[0]?.revision ?? null);
    const causes = await rankCauses(repo, fire, traces, mappings, modelFor, prefix);
    const features = new Map<string, AffectedFeature>();
    for (const name of fire.routes) {
      const [method, path] = name.split(' ');
      const route = model.routes.find((item) => item.method === method && item.path === path);
      if (!route) continue;
      for (const { feature, via } of featuresFor(model, route.id)) features.set(feature.id, { name: feature.name, page: feature.path, via: via.map(({ file, line, reason }) => ({ file, line, reason })) });
    }
    const during = fire.traces.filter((trace) => trace.at <= fire.last);
    const example = [...during].sort((a, b) => a.spans.length - b.spans.length)[Math.floor(during.length / 2)] ?? fire.traces[0]!;
    const mapped = fire.cause.frames.length > 0 || fire.cause.slow !== null || causes.suspects.length > 0;
    const label = decideLabel({ mapped, suspects: causes.suspects.length, replay: null });
    const state = fire.out === null ? 'unknown' : fire.out ? 'out' : 'burning';
    const routes = fire.routes.map((route): RouteWindow => {
      const all = traces.filter((trace) => trace.route === route);
      const mine = new Set(fire.traces);
      const count = (list: Trace[]): Window => ({ requests: list.length, failed: list.filter((trace) => mine.has(trace)).length });
      return { route, before: count(all.filter((trace) => trace.at < fire.since)), during: count(all.filter((trace) => trace.at >= fire.since && trace.at <= fire.last)), after: count(all.filter((trace) => trace.at > fire.last)) };
    });
    const list = [...features.values()];
    const subject = nameOfRoutes(model, fire.routes, list);
    const place = fire.cause.slow ? fire.cause.slow.building : fire.cause.frames[0]?.building;
    const finding: Finding = {
      id: fire.id, title: subject, sentence: '', action: '', label, labelReason: LABEL_REASONS[label],
      // With no requests afterwards and none of them passing, the fire counts as still burning.
      state: state === 'unknown' && fire.during.failed > 0 ? 'burning' : state,
      since: fire.since, last: fire.last, cause: fire.cause, before: fire.before, during: fire.during, after: fire.after, baseline: fire.baseline, strength: fire.strength, routes,
      features: list, sessions: new Set(during.map((trace) => trace.session).filter(Boolean)).size, causes, example: exampleOf(example, mappings), buildings: place ? [place] : [],
    };
    Object.assign(finding, describe(subject, finding));
    findings.push(finding);
  }
  const burning = new Set(findings.filter((finding) => finding.state === 'burning').flatMap((finding) => finding.buildings));
  const traffic = measureTraffic(modelFor(traces.at(-1)?.revision ?? null), traces, mappings, burning);
  return { generatedAt: new Date().toISOString(), from: traffic.from, to: traffic.to, traces, mappings, mapping: report, fires, findings, noise: findNoise(modelFor, traces), traffic };
}

/** The share of failing requests, in words. */
export const rateText = percent;
