import type { FindingReport, Report } from '@codecity/api';

/** What the city shows for one stretch of time. A null time means the whole recording. */
export interface Moment {
  /** Building to requests in this stretch. */
  requests: Map<string, number>;
  failed: Map<string, number>;
  burning: Set<string>;
  total: number;
  totalFailed: number;
}

export function momentAt(report: Report, time: number | null): Moment {
  const moment: Moment = { requests: new Map(), failed: new Map(), burning: new Set(), total: 0, totalFailed: 0 };
  if (time === null) {
    for (const item of report.traffic.buildings) {
      if (item.requests > 0) moment.requests.set(item.path, item.requests);
      if (item.failed > 0) moment.failed.set(item.path, item.failed);
    }
    moment.total = report.traffic.requests;
    moment.totalFailed = report.traffic.failed;
    for (const finding of report.findings) for (const path of finding.buildings) moment.burning.add(path);
    return moment;
  }
  const { buckets, bucketMs, from } = report.traffic;
  const index = Math.max(0, Math.min(buckets.length - 1, Math.floor((time - from) / bucketMs)));
  // Two buckets on each side keep the picture steady while the time moves.
  for (let i = Math.max(0, index - 2); i <= Math.min(buckets.length - 1, index + 2); i++) {
    const bucket = buckets[i]!;
    moment.total += bucket.requests;
    moment.totalFailed += bucket.failed;
    for (const [path, [requests, failed]] of Object.entries(bucket.buildings)) {
      moment.requests.set(path, (moment.requests.get(path) ?? 0) + requests);
      if (failed > 0) moment.failed.set(path, (moment.failed.get(path) ?? 0) + failed);
    }
  }
  for (const finding of report.findings) if (time >= finding.since && time <= finding.last + bucketMs) for (const path of finding.buildings) moment.burning.add(path);
  return moment;
}

export type Phase = 'before' | 'during' | 'after';

export function phaseOf(finding: FindingReport, time: number): Phase {
  return time < finding.since ? 'before' : time <= finding.last ? 'during' : 'after';
}

/** The chain from the page a person is on to the place that fails, in order. */
export function chainOf(finding: FindingReport): string[] {
  const chain: string[] = [];
  const add = (id: string | null | undefined): void => {
    if (id && !chain.includes(id)) chain.push(id);
  };
  add(finding.features[0]?.via[0]?.file);
  const byId = new Map(finding.example.spans.map((span) => [span.id, span]));
  const root = finding.example.spans.find((span) => span.parent === null || !byId.has(span.parent));
  add(root?.building);
  // Down the spans that failed, then down the error's own stack.
  const { slow } = finding.cause;
  const deepest = [...finding.example.spans].reverse().find((span) => (slow ? span.building === slow.building && span.function === slow.function : span.error && span.exception));
  const up: string[] = [];
  for (let span = deepest; span; span = span.parent ? byId.get(span.parent) : undefined) if (span.building) up.unshift(span.building);
  up.forEach(add);
  // Frames without a span of their own are wrappers, except where the error starts.
  const ran = new Set(finding.example.spans.map((span) => span.building));
  if (!slow) for (const frame of [...finding.cause.frames].reverse()) if (ran.has(frame.building)) add(frame.building);
  for (const id of finding.buildings) {
    const at = chain.indexOf(id);
    if (at >= 0) chain.splice(at, 1);
    chain.push(id);
  }
  return chain;
}

/** Only what matters: the chain, and the files the likeliest commit changed. */
export function focusOf(report: Report, finding: FindingReport | null): Set<string> {
  if (!finding) return new Set();
  const known = new Set(report.buildings.map((building) => building.id));
  return new Set([...chainOf(finding), ...(finding.causes.suspects[0]?.files ?? [])].filter((id) => known.has(id)));
}

/** The order a request visits buildings in, without repeats in a row. */
export function pathOf(spans: FindingReport['example']['spans']): string[] {
  const path: string[] = [];
  const children = new Map<string | null, typeof spans>();
  const ids = new Set(spans.map((span) => span.id));
  for (const span of spans) {
    const parent = span.parent && ids.has(span.parent) ? span.parent : null;
    children.set(parent, [...(children.get(parent) ?? []), span]);
  }
  const visit = (parent: string | null): void => {
    for (const span of children.get(parent) ?? []) {
      if (span.building && path.at(-1) !== span.building) path.push(span.building);
      visit(span.id);
    }
  };
  visit(null);
  return path;
}
