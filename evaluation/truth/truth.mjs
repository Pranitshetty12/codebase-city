// The independent truth. It shares no code with the engine: no traces, no syntax trees, no diffs of its
// own. It runs the shop at every commit of an incident, sends the incident's load, and counts what
// clients were answered. The first commit where requests start to fail is the cause.
// A claim the short run missed is settled by running it again with ONLY=<id> SECONDS=<longer load>.
// node evaluation/truth/truth.mjs <dev|held-out> <out folder>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addIncident, buildRepo } from '../../fixtures/build.mjs';
import { runIncident } from '../../fixtures/run-incident.mjs';

const root = join(import.meta.dirname, '../..');
const [setName, out] = process.argv.slice(2);
const { INCIDENTS } = await import(`../../fixtures/incidents/${setName}.mjs`);
const repo = join(root, '.codecity', `truth-${setName}`);
if (!existsSync(join(repo, '.git'))) buildRepo(repo);
mkdirSync(out, { recursive: true });
const [part, parts] = (process.env.SHARD ?? '1/1').split('/').map(Number);

for (const [i, incident] of INCIDENTS.entries()) {
  if (i % parts !== part - 1 || (process.env.ONLY && incident.id !== process.env.ONLY)) continue;
  const hashes = addIncident(repo, incident);
  const last = incident.phases.at(-1);
  const counts = [];
  for (let n = 0; n <= incident.commits.length; n++) {
    const [phase] = await runIncident({ repo, hashes, databaseUrl: process.env.DATABASE_URL, workDir: join(root, '.codecity/truth-work'), port: 4200, seed: 91, incident: { phases: [{ ...last, deploy: n, seconds: Number(process.env.SECONDS ?? 12) }] } });
    const failed = {};
    for (const [route, statuses] of Object.entries(phase.byRoute)) {
      let bad = 0;
      for (const [status, count] of Object.entries(statuses)) if (Number(status) >= 500 || status === 'none') bad += count;
      if (bad > 0) failed[route] = bad;
    }
    counts.push({ n, requests: phase.requests, failed });
  }
  const total = (entry) => Object.values(entry.failed).reduce((sum, value) => sum + value, 0);
  const first = counts.find((entry, n) => n > 0 && total(entry) >= 3 && total(entry) >= 5 * Math.max(0.5, total(counts[n - 1])));
  const commit = first ? hashes[first.n] : null;
  const files = commit ? execFileSync('git', ['-C', repo, 'diff-tree', '--no-commit-id', '--name-only', '-r', commit], { encoding: 'utf8' }).trim().split('\n') : [];
  writeFileSync(join(out, `${incident.id}.truth.json`), JSON.stringify({ id: incident.id, seconds: Number(process.env.SECONDS ?? 12), fault: first !== undefined, position: first?.n ?? null, commit, files, counts }));
  console.log(incident.id, first ? `commit ${first.n} of ${incident.commits.length} ${files.join()}` : 'no fault', counts.map(total).join(' '));
}
