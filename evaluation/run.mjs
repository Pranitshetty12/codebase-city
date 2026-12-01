// Runs the engine on recorded incidents and writes one row each. It never reads truth or labels.
// node evaluation/run.mjs <dev|held-out> <recordings> <out folder>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readHistory } from '../packages/analyzer/src/index.ts';
import { SpanStore } from '../packages/collector/src/index.ts';
import { analyse, modelLoader } from '../packages/correlator/src/index.ts';
import { applyReplay, removeStaleRuns, replayFinding } from '../packages/replayer/src/index.ts';

const root = join(import.meta.dirname, '..');
const [setName, recordings, out] = process.argv.slice(2);
const { INCIDENTS } = await import(`../fixtures/incidents/${setName}.mjs`);
const repo = join(root, '.codecity', `${setName}-repo`);
mkdirSync(out, { recursive: true });
await removeStaleRuns();

for (const incident of INCIDENTS) {
  const file = join(recordings, `${incident.id}.sqlite`);
  if (!existsSync(file)) continue;
  const store = new SpanStore(file);
  const spans = store.all();
  store.close();
  const { modelFor } = await modelLoader(repo, [...new Set(spans.map((span) => span.revision))]);
  const analysis = await analyse(repo, spans, modelFor);
  const findings = [];
  for (const found of analysis.findings) {
    const replay = process.env.REPLAY ? await replayFinding(repo, found, analysis.traces) : { attempts: [], note: 'replay was off', test: null, seconds: 0 };
    const finding = applyReplay(found, replay);
    findings.push({
      sentence: finding.sentence, label: finding.label, state: finding.state, routes: finding.routes.map((item) => item.route), strength: finding.strength, baseline: finding.baseline, cause: finding.cause.key, before: finding.before, during: finding.during,
      ranking: found.causes.suspects.map((suspect) => suspect.commit), confirmed: replay.attempts.find((attempt) => attempt.label === 'CONFIRMED')?.commit ?? null,
      buildings: found.causes.buildings.map((building) => building.path), frames: found.cause.frames.map((frame) => frame.building), slow: found.cause.slow?.building ?? null,
      attempts: replay.attempts.map((attempt) => ({ commit: attempt.commit, label: attempt.label, mode: attempt.mode, suspect: attempt.confirmation.suspect.failed, parent: attempt.confirmation.parent.failed, controls: [attempt.confirmation.suspect.control, attempt.confirmation.parent.control] })),
      note: replay.note, seconds: replay.seconds, test: replay.test ? { onSuspect: replay.test.onSuspect, onParent: replay.test.onParent } : null,
    });
  }
  // Simple rules a person might use instead, on the same deploy.
  const revisions = [...new Set(analysis.traces.map((trace) => trace.revision))].filter(Boolean);
  const deployed = revisions.length > 1 ? await readHistory(repo, revisions.at(-1), { range: `${revisions.at(-2)}..${revisions.at(-1)}` }) : [];
  const size = (commit) => commit.files.reduce((sum, item) => sum + item.added + item.deleted, 0);
  const main = findings[0];
  const errors = new Map();
  for (const trace of analysis.traces) for (const span of trace.spans) {
    if (!span.error && span.exceptions.length === 0) continue;
    const building = analysis.mappings.get(span)?.building;
    if (building) errors.set(building, (errors.get(building) ?? 0) + 1);
  }
  const byErrors = [...errors].sort((a, b) => b[1] - a[1]).map(([path]) => path);
  const touching = (path) => deployed.filter((commit) => commit.files.some((item) => item.path === path)).map((commit) => commit.hash);
  const lines = new Map();
  for (const commit of deployed) for (const item of commit.files) lines.set(item.path, (lines.get(item.path) ?? 0) + item.added + item.deleted);
  const baselines = {
    newest: { commits: deployed.map((commit) => commit.hash), files: deployed.flatMap((commit) => commit.files.map((item) => item.path)) },
    mostChanged: { commits: [...deployed].sort((a, b) => size(b) - size(a)).map((commit) => commit.hash), files: [...lines].sort((a, b) => b[1] - a[1]).map(([path]) => path) },
    topFrame: { commits: main?.frames[0] ? touching(main.frames[0]) : [], files: main?.frames.slice(0, 3) ?? [] },
    errorCount: { commits: byErrors.slice(0, 3).flatMap(touching), files: byErrors.slice(0, 3) },
  };
  const row = { id: incident.id, set: setName, spans: spans.length, requests: analysis.traces.length, failed: analysis.traces.filter((trace) => trace.failed).length, mapping: analysis.mapping, findings, baselines, deployed: deployed.map((commit) => commit.hash) };
  writeFileSync(join(out, `${incident.id}.json`), JSON.stringify(row));
  console.log(incident.id, findings.map((item) => `${item.label} ${item.cause}`).join(' ; ') || 'no findings');
}
