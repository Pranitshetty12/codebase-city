import { randomBytes } from 'node:crypto';
import { listTree, parseConfig, pathProblem, readBlobs, resolveCommit } from '@codecity/analyzer';
import type { CityConfig } from '@codecity/analyzer';
import { decideLabel, describe, LABEL_REASONS } from '@codecity/correlator';
import type { Finding, Label, Trace } from '@codecity/correlator';
import { confirm, reproduced } from './confirm.ts';
import type { Confirmation, Run, Side } from './confirm.ts';
import { DependencyError, prepareImage } from './dependencies.ts';
import { failingTest } from './failing-test.ts';
import { makePlans } from './plan.ts';
import type { Plan } from './plan.ts';
import { Sandbox } from './sandbox.ts';
import type { TarEntry } from './tar.ts';

const MAX_SUSPECTS = 3;
const MAX_FILE = 2_000_000;
// Generating a client needs no engine. Naming one stops Prisma from trying to download it.
const PRISMA_ENV = { PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1', DATABASE_URL: 'postgresql://localhost/none', PRISMA_SCHEMA_ENGINE_BINARY: '/bin/true' };

export interface ReplayAttempt {
  commit: string;
  parent: string;
  subject: string;
  label: Label;
  mode: Plan['mode'];
  confirmation: Confirmation;
}

export interface FailingTest {
  file: string;
  code: string;
  /** What the test did on each version when it was really run. Null means it was not run. */
  onSuspect: 'failed' | 'passed' | null;
  onParent: 'failed' | 'passed' | null;
  /** Why the test could not be run, when it could not. */
  note: string | null;
}

export interface ReplayReport {
  attempts: ReplayAttempt[];
  /** Why nothing was replayed, when nothing was. */
  note: string | null;
  test: FailingTest | null;
  seconds: number;
}

interface Version {
  commit: string;
  sandbox: Sandbox;
  config: CityConfig;
  side: Side;
}

class NotReplayable extends Error {}

/** Starts one commit in its own sandbox with its migrations and seed applied. */
async function startVersion(repo: string, commit: string, prefix: string): Promise<Version> {
  const entries = (await listTree(repo, commit, prefix)).filter((entry) => !pathProblem(entry.path) && entry.mode !== '120000' && entry.size <= MAX_FILE && !entry.path.startsWith('node_modules/'));
  const blobs = await readBlobs(repo, entries.map((entry) => entry.blob));
  const files = new Map(entries.map((entry) => [entry.path, blobs.get(entry.blob)!]));
  const text = (path: string): string | null => files.get(path)?.toString('utf8') ?? null;
  const config = parseConfig(text('codecity.config.json'));
  const { replay } = config;
  if (!replay) throw new NotReplayable('codecity.config.json has no replay section');
  if (!files.has(replay.app)) throw new NotReplayable(`${replay.app} does not exist in ${commit.slice(0, 7)}`);
  const image = await prepareImage(new Map([['package.json', text('package.json') ?? ''], ['package-lock.json', text('package-lock.json') ?? '']].filter(([, value]) => value !== '') as [string, string][]));
  const sandbox = new Sandbox();
  try {
    const tarred: TarEntry[] = [...files].map(([path, data]) => ({ path, data }));
    const usesPrisma = [...files.keys()].some((path) => path.endsWith('.prisma'));
    await Promise.all([
      sandbox.start(image, tarred).then(async () => {
        if (!usesPrisma) return;
        const generated = await sandbox.exec(['node', 'node_modules/prisma/build/index.js', 'generate'], { env: PRISMA_ENV, seconds: 120 });
        if (generated.code !== 0) throw new NotReplayable(`The database client could not be generated for ${commit.slice(0, 7)}: ${(generated.stderr || generated.stdout).trim().slice(-300)}`);
      }),
    ]);
    const migrations = replay.migrations ? [...files.keys()].filter((path) => path.startsWith(`${replay.migrations}/`) && path.endsWith('.sql')).sort() : [];
    await sandbox.startDatabase([...migrations, ...(replay.seed ? [replay.seed] : [])].map((path) => text(path) ?? ''));
  } catch (error) {
    await sandbox.close();
    throw error;
  }
  const run = async (plan: Plan): Promise<Run> => {
    const database = await sandbox.newDatabase();
    try {
      const nonce = randomBytes(18).toString('base64url');
      const input = `${JSON.stringify({ nonce, app: replay.app, export: replay.export, steps: plan.steps, stepTimeoutMs: 8000 })}\n`;
      const result = await sandbox.exec(['node', '--no-warnings', '/cc/replay.mjs'], { env: { DATABASE_URL: database.url, NODE_ENV: 'test' }, seconds: 90, input });
      const line = result.stdout.split('\n').find((item) => item.startsWith(`${nonce} `));
      if (!line) return { broken: (result.stderr || 'no result').trim().slice(-300) };
      const parsed = JSON.parse(line.slice(nonce.length + 1)) as { results?: never[]; broken?: { name: string; message: string } };
      return parsed.results ? { results: parsed.results } : { broken: `${parsed.broken?.name}: ${parsed.broken?.message}` };
    } finally {
      await sandbox.dropDatabase(database.name);
    }
  };
  return { commit, sandbox, config, side: { commit, run } };
}

interface TestRun {
  state: 'failed' | 'passed' | null;
  note: string | null;
}

async function runTest(version: Version, file: string, code: string): Promise<TestRun> {
  const database = await version.sandbox.newDatabase();
  try {
    const write = await version.sandbox.exec(['sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', `/work/${file}`], { input: code });
    if (write.code !== 0) return { state: null, note: 'The test file could not be written' };
    const result = await version.sandbox.exec(['node', 'node_modules/vitest/vitest.mjs', 'run', file, '--reporter=json', '--outputFile=/tmp/codecity-test.json'], { env: { DATABASE_URL: database.url, CI: '1' }, seconds: 90 });
    const output = await version.sandbox.exec(['cat', '/tmp/codecity-test.json']);
    if (output.code !== 0) return { state: null, note: (result.stderr || result.stdout).trim().slice(-400) || 'The test run wrote no report' };
    const report = JSON.parse(output.stdout) as { numTotalTests?: number; numPassedTests?: number; numFailedTests?: number };
    if (report.numTotalTests !== 1) return { state: null, note: `The test run reported ${report.numTotalTests ?? 0} tests: ${(result.stderr || result.stdout).trim().slice(-300)}` };
    return { state: report.numFailedTests === 1 ? 'failed' : report.numPassedTests === 1 ? 'passed' : null, note: null };
  } catch (error) {
    return { state: null, note: (error as Error).message.slice(0, 300) };
  } finally {
    await version.sandbox.dropDatabase(database.name);
  }
}

/** Replays a finding's failing request on its suspects, strongest first, until one is settled. */
export async function replayFinding(repo: string, finding: Finding, traces: readonly Trace[], prefix = ''): Promise<ReplayReport> {
  const started = Date.now();
  const report: ReplayReport = { attempts: [], note: null, test: null, seconds: 0 };
  const plans = makePlans(finding, traces);
  if (finding.causes.suspects.length === 0) report.note = 'There was no commit to replay.';
  else if (plans.length === 0) report.note = 'No failing request was recorded with enough detail to send again.';
  else {
    try {
      for (const suspect of finding.causes.suspects.slice(0, MAX_SUSPECTS)) {
        if (await replaySuspect(repo, finding, suspect.commit, suspect.subject, plans, prefix, report)) break;
      }
    } catch (error) {
      if (!(error instanceof NotReplayable) && !(error instanceof DependencyError)) throw error;
      report.note = error.message;
    }
  }
  report.seconds = Math.round((Date.now() - started) / 1000);
  return report;
}

/** Returns true when the suspect is settled and no other suspect needs to be tried. */
async function replaySuspect(repo: string, finding: Finding, commit: string, subject: string, plans: readonly Plan[], prefix: string, report: ReplayReport): Promise<boolean> {
  const versions: Version[] = [];
  const before = await resolveCommit(repo, `${commit}^`).catch(() => null);
  if (before === null) throw new NotReplayable(`${commit.slice(0, 7)} has no parent to compare with`);
  try {
    const both = await Promise.allSettled([startVersion(repo, commit, prefix), startVersion(repo, before, prefix)]);
    for (const item of both) if (item.status === 'fulfilled') versions.push(item.value);
    for (const item of both) if (item.status === 'rejected') throw item.reason;
    const [suspect, parent] = versions as [Version, Version];
    for (const plan of plans) {
      // One quick look decides whether this plan can bring the failure back at all.
      if (plan !== plans.at(-1) && reproduced(await suspect.side.run(plan), plan) !== true) continue;
      const confirmation = await confirm(plan, suspect.side, parent.side);
      const label = decideLabel({ mapped: true, suspects: finding.causes.suspects.length, replay: confirmation });
      report.attempts.push({ commit, parent: parent.commit, subject, label, mode: plan.mode, confirmation });
      if (label !== 'CONFIRMED') return label === 'UNSTABLE';
      const { replay, tests } = suspect.config;
      const folder = tests[0] ?? 'test';
      const file = `${folder}/codecity-${finding.id}.test.ts`;
      const code = failingTest(plan, { app: replay!.app, export: replay!.export, testFolder: folder, title: `${plan.route} answers` });
      const [bad, good] = [await runTest(suspect, file, code), await runTest(parent, file, code)];
      report.test = { file, code, onSuspect: bad.state, onParent: good.state, note: bad.note ?? good.note };
      return true;
    }
    return false;
  } finally {
    await Promise.all(versions.map((version) => version.sandbox.close()));
  }
}

/** Puts the replay's answer into the finding: its label, its cause and its sentence. */
export function applyReplay(finding: Finding, replay: ReplayReport): Finding {
  const settled = replay.attempts.find((attempt) => attempt.label === 'CONFIRMED') ?? replay.attempts.find((attempt) => attempt.label === 'UNSTABLE');
  const mapped = finding.cause.frames.length > 0 || finding.cause.slow !== null || finding.causes.suspects.length > 0;
  const label = settled?.label ?? decideLabel({ mapped, suspects: finding.causes.suspects.length, replay: null });
  const suspects = settled ? [...finding.causes.suspects].sort((a, b) => Number(b.commit === settled.commit) - Number(a.commit === settled.commit)) : finding.causes.suspects;
  const tried = replay.attempts.length;
  const both = replay.attempts.filter((attempt) => attempt.confirmation.parent.failed.some(Boolean)).length;
  let labelReason = LABEL_REASONS[label];
  if (label === 'LIKELY' && tried > 0) labelReason = both > 0 ? 'It was replayed, and it also fails on the version before, so this commit did not start it.' : 'It was replayed and the failure did not come back, so it is not confirmed.';
  else if (label === 'LIKELY' && replay.note) labelReason = `The evidence points here. It was not replayed: ${replay.note}`;
  const next: Finding = { ...finding, label, labelReason, causes: { ...finding.causes, suspects } };
  return { ...next, ...describe(finding.title, next) };
}
