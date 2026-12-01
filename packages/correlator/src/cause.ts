import { git, loadCity, parseFile, readBlobs, readDiff, readHistory, listTree } from '@codecity/analyzer';
import type { CityModel, CommitInfo, FactCache, FileDiff, FunctionFact } from '@codecity/analyzer';
import type { Span } from '@codecity/collector';
import type { Fire } from './fires.ts';
import type { Mapping } from './map.ts';
import type { Trace } from './traces.ts';

export interface Reason {
  text: string;
  points: number;
  file: string | null;
  line: number | null;
}

export interface Suspect {
  commit: string;
  subject: string;
  author: string;
  date: string;
  score: number;
  reasons: Reason[];
  /** Files in this commit that the evidence touches, strongest first. */
  files: string[];
}

export interface BuildingSuspect {
  path: string;
  score: number;
  reasons: Reason[];
}

export interface Deploy {
  from: string | null;
  to: string;
  at: number;
  commits: number;
}

/** When each version first answered a request. */
export function deploys(traces: readonly Trace[]): { revision: string; first: number; last: number; requests: number }[] {
  const seen = new Map<string, { revision: string; first: number; last: number; requests: number }>();
  for (const trace of traces) {
    if (!trace.revision) continue;
    const entry = seen.get(trace.revision);
    if (entry) {
      entry.last = trace.at;
      entry.requests++;
    } else seen.set(trace.revision, { revision: trace.revision, first: trace.at, last: trace.at, requests: 1 });
  }
  return [...seen.values()].sort((a, b) => a.first - b.first);
}

interface Footprint {
  diff: FileDiff;
  functions: Set<string>;
}

const inside = (functions: readonly FunctionFact[], start: number, lines: number): string | null => {
  const last = start + Math.max(0, lines - 1);
  return functions.filter((item) => item.line <= last && item.endLine >= start).sort((a, b) => a.endLine - a.line - (b.endLine - b.line))[0]?.name ?? null;
};

/** The functions a commit changed, named on both sides of the change. */
async function footprint(repo: string, commit: string, prefix: string): Promise<Footprint[]> {
  const diffs = await readDiff(repo, null, commit, prefix);
  const sides = await Promise.all(
    [commit, `${commit}^`].map(async (revision) => {
      const tree = await listTree(repo, revision, prefix).catch(() => []);
      const wanted = tree.filter((entry) => /\.[cm]?tsx?$/.test(entry.path) && entry.size < 1_000_000 && diffs.some((diff) => diff.path === entry.path || diff.from === entry.path));
      const blobs = await readBlobs(repo, wanted.map((entry) => entry.blob));
      return new Map(wanted.map((entry) => [entry.path, parseFile(entry.path, blobs.get(entry.blob)!.toString('utf8')).functions]));
    }),
  );
  return diffs.map((diff) => {
    const functions = new Set<string>();
    for (const hunk of diff.hunks) {
      const now = inside(sides[0]!.get(diff.path) ?? [], hunk.newStart, hunk.newLines);
      const then = hunk.oldLines > 0 ? inside(sides[1]!.get(diff.from ?? diff.path) ?? [], hunk.oldStart, hunk.oldLines) : null;
      if (now) functions.add(now);
      if (then) functions.add(then);
    }
    return { diff, functions };
  });
}

/** Functions near the failure in the call graph: what it calls and what calls it. */
function neighbours(model: CityModel, building: string, name: string): Map<string, string> {
  const near = new Map<string, string>();
  for (const edge of model.edges) {
    if (edge.kind !== 'calls' || !edge.symbol) continue;
    if (edge.to === building && edge.symbol === name && edge.within) near.set(`${edge.from}#${edge.within}`, `${edge.within} calls ${name}`);
    if (edge.from === building && edge.within === name) near.set(`${edge.to}#${edge.symbol}`, `${name} calls ${edge.symbol}`);
  }
  return near;
}

/** How much more often a function ran in failing requests than in others on the same routes, from 0 to 1. */
function spectrum(fire: Fire, traces: readonly Trace[], mappings: ReadonlyMap<Span, Mapping>): Map<string, number> {
  const failing = new Set(fire.traces);
  const counts = new Map<string, { failed: number; passed: number }>();
  for (const trace of traces) {
    if (!fire.routes.includes(trace.route) || trace.at < fire.since || trace.at > fire.last) continue;
    const seen = new Set<string>();
    for (const span of trace.spans) {
      const mapping = mappings.get(span);
      if (mapping?.origin === 'observed' && mapping.function) seen.add(`${mapping.building}#${mapping.function}`);
    }
    for (const key of seen) {
      const entry = counts.get(key) ?? { failed: 0, passed: 0 };
      entry[failing.has(trace) ? 'failed' : 'passed']++;
      counts.set(key, entry);
    }
  }
  return new Map([...counts].map(([key, { failed, passed }]) => [key, failed === 0 ? 0 : failed / Math.sqrt(failing.size * (failed + passed))]));
}

export interface CauseResult {
  deploy: Deploy | null;
  suspects: Suspect[];
  buildings: BuildingSuspect[];
  /** Why nothing in the code is suspected, when that is so. */
  note: string | null;
}

const POINTS = { frame: 6, outerFrame: 3, slow: 6, ran: 2, near: 2, sameFile: 1, onPath: 0.6 };

/** Ranks the commits that could have started a fire. Every point has a reason. */
export async function rankCauses(repo: string, fire: Fire, traces: readonly Trace[], mappings: ReadonlyMap<Span, Mapping>, modelFor: (revision: string | null) => CityModel, prefix = ''): Promise<CauseResult> {
  const versions = deploys(traces);
  const revision = fire.traces[0]?.revision ?? null;
  const index = versions.findIndex((item) => item.revision === revision);
  if (revision === null || index < 0) return { deploy: null, suspects: [], buildings: [], note: 'The traces do not say which commit was running, so no commit can be suspected.' };
  const model = modelFor(revision);
  const version = versions[index]!;
  const previous = versions[index - 1] ?? null;
  const commits: CommitInfo[] = previous ? await readHistory(repo, revision, { range: `${previous.revision}..${revision}`, limit: 200, prefix }) : await readHistory(repo, revision, { limit: 10, prefix });
  const deploy: Deploy = { from: previous?.revision ?? null, to: revision, at: version.first, commits: commits.length };

  const frames = fire.cause.kind === 'timeout' && fire.cause.slow ? [{ building: fire.cause.slow.building, function: fire.cause.slow.function, line: 0 }] : fire.cause.frames;
  const top = frames[0];
  const near = top ? neighbours(model, top.building, top.function) : new Map<string, string>();
  const ran = spectrum(fire, traces, mappings);
  const ranFiles = new Set<string>();
  for (const trace of fire.traces.slice(0, 50)) for (const span of trace.spans) {
    const mapping = mappings.get(span);
    if (mapping && !mapping.table) ranFiles.add(mapping.building);
  }

  const buildings = new Map<string, BuildingSuspect>();
  const suspects: Suspect[] = [];
  for (const [age, commit] of commits.entries()) {
    const reasons: Reason[] = [];
    const perFile = new Map<string, number>();
    for (const { diff, functions } of await footprint(repo, commit.hash, prefix)) {
      const building = model.buildings.find((item) => item.path === diff.path);
      if (!building || building.kind === 'test') continue;
      const own: Reason[] = [];
      const add = (points: number, text: string, line: number | null = null): void => {
        own.push({ points: Math.round(points * 100) / 100, text, file: diff.path, line });
      };
      frames.forEach((frame, depth) => {
        if (frame.building !== diff.path) return;
        if (functions.has(frame.function)) {
          if (fire.cause.kind === 'timeout') add(POINTS.slow, `It changed ${frame.function}, which used ${fire.cause.slow!.ms} ms of the failing request`);
          else if (depth === 0) add(POINTS.frame, `It changed ${frame.function}, where the error was thrown`, frame.line);
          else add(POINTS.outerFrame / depth, `It changed ${frame.function}, which is in the error's stack`, frame.line);
        } else if (depth === 0) add(POINTS.sameFile, `It changed the file where the error was thrown, but not ${frame.function}`, frame.line);
      });
      for (const name of functions) {
        const key = `${diff.path}#${name}`;
        const link = near.get(key);
        if (link) add(POINTS.near, `It changed ${name}: ${link}`);
        const share = ran.get(key);
        if (share) add(POINTS.ran * share, `It changed ${name}, which ran in failing requests (link ${share.toFixed(2)} of 1)`);
      }
      if (own.length === 0 && ranFiles.has(diff.path)) add(POINTS.onPath, 'It changed a file the failing requests pass through');
      if (own.length === 0) continue;
      const points = own.reduce((sum, reason) => sum + reason.points, 0);
      perFile.set(diff.path, points);
      reasons.push(...own);
      const entry = buildings.get(diff.path) ?? { path: diff.path, score: 0, reasons: [] };
      if (points > entry.score) buildings.set(diff.path, { path: diff.path, score: Math.round(points * 100) / 100, reasons: own });
    }
    const score = reasons.reduce((sum, reason) => sum + reason.points, 0);
    // A newer commit wins only when the evidence is equal.
    suspects.push({ commit: commit.hash, subject: commit.subject, author: commit.author, date: commit.date, score: Math.round((score - age * 0.0001) * 10_000) / 10_000, reasons: reasons.sort((a, b) => b.points - a.points), files: [...perFile].sort((a, b) => b[1] - a[1]).map(([path]) => path) });
  }
  for (const frame of frames) {
    if (buildings.has(frame.building)) continue;
    buildings.set(frame.building, { path: frame.building, score: 0.5, reasons: [{ points: 0.5, text: `${frame.function} is in the error's stack and was not changed in this deploy`, file: frame.building, line: frame.line || null }] });
  }
  suspects.sort((a, b) => b.score - a.score);
  const supported = suspects.filter((suspect) => suspect.reasons.length > 0);
  return {
    deploy, suspects: supported, buildings: [...buildings.values()].sort((a, b) => b.score - a.score),
    note: supported.length > 0 ? null : commits.length === 0 ? 'No commit was deployed when this started.' : `${commits.length} commits were deployed and none of them touches the code that failed.`,
  };
}

/** Loads and keeps the city of every version that was seen running. */
export async function modelLoader(repo: string, revisions: readonly (string | null)[], prefix = ''): Promise<{ modelFor: (revision: string | null) => CityModel; newest: string }> {
  const cache: FactCache = new Map();
  const models = new Map<string, CityModel>();
  for (const revision of revisions) {
    if (!revision || models.has(revision)) continue;
    const known = await git(repo, ['cat-file', '-e', `${revision}^{commit}`]).then(() => true, () => false);
    if (known) models.set(revision, (await loadCity(repo, revision, { prefix, cache })).model);
  }
  const head = (await git(repo, ['rev-parse', 'HEAD'])).toString('utf8').trim();
  if (models.size === 0) models.set(head, (await loadCity(repo, head, { prefix, cache })).model);
  const newest = [...models.keys()].at(-1)!;
  return { modelFor: (revision) => models.get(revision ?? '') ?? models.get(newest)!, newest };
}
