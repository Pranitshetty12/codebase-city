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

/** The buildings that matter for a finding: where it burns and what the failing request ran through. */
export function focusOf(report: Report, finding: FindingReport | null): Set<string> {
  const focus = new Set<string>();
  if (!finding) return focus;
  for (const path of finding.buildings) focus.add(path);
  for (const span of finding.example.spans) if (span.building && span.origin !== 'unmapped') focus.add(span.building);
  const commit = finding.causes.suspects[0];
  for (const path of commit?.files ?? []) focus.add(path);
  for (const feature of finding.features) for (const step of feature.via) focus.add(step.file);
  void report;
  return focus;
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
