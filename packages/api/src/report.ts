import { checkMerge, emptyLayout, explainRisk, git, historyByFile, inferPath, loadCity, nextLayout, parseCoverage, readDiff, readHistory, scorable, scoreRisk, uncovered } from '@codecity/analyzer';
import type { Building, Cell, CommitInfo, Coverage, Edge, Feature, MergeCheck, RiskScore, Route, Table } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';
import { analyse, buildingPath, deploys, modelLoader } from '@codecity/correlator';
import type { Analysis, Example, Finding, MappingReport, Noise, Traffic } from '@codecity/correlator';
import type { ReplayReport } from '@codecity/replayer';

export const REPORT_VERSION = 1;

export interface RiskItem extends RiskScore {
  why: string;
  /** Who and what changed it last. */
  recent: { hash: string; subject: string; author: string; date: string; isFix: boolean }[];
}

export interface HistoryStep {
  hash: string;
  subject: string;
  author: string;
  date: string;
  isFix: boolean;
  /** Path to its line count after this commit. Null means it is gone. */
  files: Record<string, number | null>;
}

export interface DeployStep {
  commit: string;
  subject: string;
  at: number;
  last: number;
  requests: number;
  failed: number;
  commits: { hash: string; subject: string; author: string; files: string[] }[];
}

export interface RequestExample {
  route: string;
  requests: number;
  failed: number;
  passing: Example | null;
  failing: Example | null;
  /** What the code alone says, for parts no trace showed. */
  inferred: { building: string; depth: number; reason: string; file: string; line: number; confidence: Edge['confidence'] }[];
}

export interface FindingReport extends Finding {
  replay: ReplayReport | null;
  /** Requests and failures of this finding on its routes, one pair for each traffic bucket. */
  series: [number, number][];
  /** Files as they were in the version that failed, where they differ from the newest one. */
  code: Record<string, string>;
  /** The version the example request ran on. */
  revision: string | null;
  /** The change itself, for the suspects that are shown. */
  patches: Record<string, { path: string; patch: string }[]>;
}

export interface Report {
  version: number;
  id: string;
  title: string;
  kind: string;
  hero: boolean;
  source: 'recorded' | 'live';
  generatedAt: string;
  from: number;
  to: number;
  commit: string;
  buildings: (Building & { lot: Cell; uncovered: number | null })[];
  blocks: { x: number; y: number; district: string }[];
  routes: Route[];
  tables: (Table & { lot: Cell })[];
  features: Feature[];
  edges: Edge[];
  skipped: { path: string; reason: string }[];
  risks: RiskItem[];
  coverageMeasured: boolean;
  traffic: Traffic;
  mapping: MappingReport;
  findings: FindingReport[];
  noise: Noise[];
  deploys: DeployStep[];
  history: HistoryStep[];
  merges: (MergeCheck & { subject: string })[];
  requests: RequestExample[];
  /** Every recorded request, for moving traffic: [ms after start, pattern, failed]. */
  moves: [number, number, 0 | 1][];
  patterns: string[][];
  code: Record<string, string>;
}

export interface ReportInput {
  repo: string;
  prefix?: string;
  spans: readonly Span[];
  coverage?: string | null;
  id: string;
  title: string;
  kind: string;
  hero?: boolean;
  source: 'recorded' | 'live';
  replay?: (finding: Finding, analysis: Analysis) => Promise<{ finding: Finding; replay: ReplayReport }>;
}

const LAND = '(tables)';

function example(analysis: Analysis, route: string, failed: boolean): Example | null {
  const list = analysis.traces.filter((trace) => trace.route === route && trace.failed === failed && (failed || (trace.status ?? 500) < 400));
  // The trace with the most spans shows the most of the path.
  const trace = [...list].sort((a, b) => b.spans.length - a.spans.length || a.at - b.at)[0];
  if (!trace) return null;
  const finding = analysis.findings.find((item) => item.example.traceId === trace.id);
  if (finding) return finding.example;
  return {
    traceId: trace.id, at: trace.at, route: trace.route, status: trace.status, session: trace.session,
    method: String(trace.root.attributes['http.request.method'] ?? ''), path: String(trace.root.attributes['url.path'] ?? ''), query: String(trace.root.attributes['url.query'] ?? ''),
    ms: Math.round((trace.root.end - trace.root.start) * 10) / 10, body: null,
    spans: [...trace.spans].sort((a, b) => a.start - b.start).slice(0, 80).map((span) => {
      const mapping = analysis.mappings.get(span);
      const exception = span.exceptions[0];
      return {
        id: span.spanId, parent: span.parentId, name: span.name, at: Math.round((span.start - trace.at) * 10) / 10, ms: Math.round((span.end - span.start) * 10) / 10, error: span.error,
        building: mapping ? (mapping.table ?? mapping.building) : null, function: mapping?.function ?? null, line: mapping?.line ?? null, origin: mapping?.origin ?? 'unmapped',
        exception: exception ? { type: exception.type, message: exception.message } : null,
      };
    }),
  };
}

/** Line counts per commit, as differences, oldest first. */
async function historySteps(repo: string, commits: readonly CommitInfo[], prefix: string, wanted: (path: string) => boolean): Promise<HistoryStep[]> {
  const lines = new Map<string, number>();
  const steps: HistoryStep[] = [];
  for (const commit of [...commits].reverse()) {
    const files: Record<string, number | null> = {};
    for (const change of commit.files) {
      const before = lines.get(change.from ?? change.path) ?? 0;
      if (change.from) {
        lines.delete(change.from);
        if (wanted(change.from)) files[change.from] = null;
      }
      const now = before + change.added - change.deleted;
      if (now <= 0) lines.delete(change.path);
      else lines.set(change.path, now);
      if (wanted(change.path)) files[change.path] = now <= 0 ? null : now;
    }
    steps.push({ hash: commit.hash, subject: commit.subject, author: commit.author, date: commit.date, isFix: commit.isFix, files });
  }
  void repo;
  void prefix;
  return steps;
}

/** Everything the interface, the CLI and the HTML page show, as one JSON value. */
export async function buildReport(input: ReportInput): Promise<Report> {
  const { repo, spans, prefix = '' } = input;
  const revisions = [...new Set(spans.map((span) => span.revision))];
  const { modelFor } = await modelLoader(repo, revisions, prefix);
  const analysis = await analyse(repo, spans, modelFor, prefix);
  const versions = deploys(analysis.traces);
  const commit = versions.at(-1)?.revision ?? (await git(repo, ['rev-parse', 'HEAD'])).toString('utf8').trim();
  const city = await loadCity(repo, commit, { prefix });
  const { model } = city;
  const commits = await readHistory(repo, commit, { prefix });
  const coverage: Coverage | null = input.coverage ? parseCoverage(input.coverage, model.buildings.map((item) => item.path)) : null;
  const at = commits[0] ? Date.parse(commits[0].date) : Date.now();
  const past = historyByFile(commits);
  const risks = scoreRisk(model, past, coverage, at);

  const replays = new Map<string, ReplayReport>();
  const findings: Finding[] = [];
  for (const finding of analysis.findings) {
    const result = input.replay ? await input.replay(finding, analysis) : null;
    findings.push(result?.finding ?? finding);
    if (result) replays.set(finding.id, result.replay);
  }

  // The layout is carried through every commit, so a building is where it has always been.
  const known = new Set(model.buildings.map((item) => item.path));
  const history = await historySteps(repo, commits, prefix, (path) => known.has(path) || /\.(?:[cm]?tsx?|prisma)$/.test(path));
  let layout = emptyLayout();
  const present = new Set<string>();
  const byHash = new Map(commits.map((item) => [item.hash, item]));
  for (const step of history) {
    for (const [path, lines] of Object.entries(step.files)) lines === null ? present.delete(path) : present.add(path);
    const renames = new Map((byHash.get(step.hash)?.files ?? []).filter((file) => file.from).map((file) => [file.path, file.from!]));
    layout = nextLayout(layout, [...present].filter((path) => known.has(path)), renames);
  }
  layout = nextLayout(layout, [...known, ...model.tables.map((table) => `${LAND}/${table.name}`)]);

  const loadedRoutes = [...new Set([...model.routes.map((route) => `${route.method} ${route.path}`), ...analysis.traces.map((trace) => trace.route)])];
  const patterns = new Map<string, number>();
  const moves = analysis.traces.map((trace): [number, number, 0 | 1] => {
    const key = buildingPath(trace, analysis.mappings).map((step) => step.building).filter((item, i, list) => item !== list[i - 1]).slice(0, 24).join('>');
    if (!patterns.has(key)) patterns.set(key, patterns.size);
    return [Math.round(trace.at - analysis.from), patterns.get(key)!, trace.failed ? 1 : 0];
  });

  const reports: FindingReport[] = [];
  for (const finding of findings) {
    const patches: FindingReport['patches'] = {};
    for (const suspect of finding.causes.suspects.slice(0, 3)) patches[suspect.commit] = (await readDiff(repo, null, suspect.commit, prefix)).map(({ path, patch }) => ({ path, patch }));
    const failing = new Set(analysis.fires.find((fire) => fire.id === finding.id)?.traces.map((trace) => trace.id));
    const routes = new Set(finding.routes.map((item) => item.route));
    const series = analysis.traffic.buckets.map((): [number, number] => [0, 0]);
    for (const trace of analysis.traces) {
      if (!routes.has(trace.route)) continue;
      const cell = series[Math.min(series.length - 1, Math.floor((trace.at - analysis.traffic.from) / analysis.traffic.bucketMs))]!;
      cell[0]++;
      if (failing.has(trace.id)) cell[1]++;
    }
    const revision = analysis.traces.find((trace) => trace.id === finding.example.traceId)?.revision ?? null;
    const then = revision && revision !== commit ? (await loadCity(repo, revision, { prefix })).files : null;
    const involved = new Set([...finding.example.spans.map((span) => span.building), ...finding.cause.frames.map((frame) => frame.building)]);
    const old: Record<string, string> = {};
    for (const path of involved) {
      const text = path ? then?.get(path) : undefined;
      if (path && text !== undefined && text !== city.files.get(path) && text.length < 60_000) old[path] = text;
    }
    reports.push({ ...finding, replay: replays.get(finding.id) ?? null, series, patches, code: old, revision });
  }

  const heat = new Map(analysis.traffic.buildings.map((item) => [item.path, item.share]));
  const burning = new Map(findings.filter((finding) => finding.state === 'burning').flatMap((finding) => finding.buildings.map((path) => [path, finding.sentence] as const)));
  const merges: Report['merges'] = [];
  const steps: DeployStep[] = [];
  for (const [i, version] of versions.entries()) {
    const list = i === 0 ? [] : await readHistory(repo, version.revision, { range: `${versions[i - 1]!.revision}..${version.revision}`, limit: 100, prefix });
    const own = analysis.traces.filter((trace) => trace.revision === version.revision);
    const subject = commits.find((item) => item.hash === version.revision)?.subject ?? list[0]?.subject ?? '';
    steps.push({ commit: version.revision, subject, at: version.first, last: version.last, requests: own.length, failed: own.filter((trace) => trace.failed).length, commits: list.map(({ hash, subject: text, author, files }) => ({ hash, subject: text, author, files: files.map((file) => file.path) })) });
    for (const item of list) {
      const check = await checkMerge(repo, `${item.hash}^`, item.hash, model, risks, { heat: analysis.traces.length > 0 ? heat : null, burning }, prefix);
      merges.push({ ...check, subject: item.subject });
    }
  }

  const code: Record<string, string> = {};
  for (const building of model.buildings) {
    const text = city.files.get(building.path);
    if (text !== undefined && text.length < 60_000) code[building.path] = text;
  }

  return {
    version: REPORT_VERSION, id: input.id, title: input.title, kind: input.kind, hero: input.hero ?? false, source: input.source, generatedAt: analysis.generatedAt, from: analysis.from, to: analysis.to, commit,
    buildings: model.buildings.map((building) => ({ ...building, lot: layout.lots.get(building.path)!, uncovered: scorable(building) ? uncovered(coverage?.get(building.path)) : null })),
    blocks: [...layout.blocks].map(([key, district]) => ({ x: Number(key.split(',')[0]), y: Number(key.split(',')[1]), district })),
    routes: model.routes, tables: model.tables.map(({ id, name, file, line }) => ({ id, name, file, line, lot: layout.lots.get(`${LAND}/${name}`)! })), features: model.features, edges: model.edges, skipped: model.skipped,
    risks: risks.map((risk) => ({ ...risk, why: explainRisk(risk), recent: (past.get(risk.id)?.commits ?? []).slice(0, 8).map(({ hash, subject, author, date, isFix }) => ({ hash, subject, author, date, isFix })) })),
    coverageMeasured: coverage !== null && coverage.size > 0,
    traffic: analysis.traffic, mapping: analysis.mapping, findings: reports, noise: analysis.noise.slice(0, 12), deploys: steps, history, merges,
    requests: loadedRoutes.map((route): RequestExample => {
      const traces = analysis.traces.filter((trace) => trace.route === route);
      return {
        route, requests: traces.length, failed: traces.filter((trace) => trace.failed).length, passing: example(analysis, route, false), failing: example(analysis, route, true),
        inferred: inferPath(model, `route:${route}`).map(({ building, depth, edge }) => ({ building, depth, reason: edge.reason, file: edge.file, line: edge.line, confidence: edge.confidence })),
      };
    }).sort((a, b) => b.requests - a.requests),
    moves, patterns: [...patterns.keys()].map((key) => (key === '' ? [] : key.split('>'))), code,
  };
}
