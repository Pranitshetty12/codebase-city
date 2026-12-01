// Turns recorded incidents into the reports the interface shows.
// node scripts/report.mjs [recordings folder] [out folder] [set]. REPLAY=1 replays in containers.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildReport } from '../packages/api/src/index.ts';
import { SpanStore } from '../packages/collector/src/index.ts';
import { applyReplay, removeStaleRuns, replayFinding } from '../packages/replayer/src/index.ts';

const root = join(import.meta.dirname, '..');
const [recordings = join(root, '.codecity/recordings'), out = join(root, 'data'), setName = 'demo'] = process.argv.slice(2);
const { INCIDENTS } = await import(`../fixtures/incidents/${setName}.mjs`);
const repo = join(root, '.codecity', setName === 'demo' ? 'demo-repo' : `${setName}-repo`);
const coverageFile = join(root, 'demo-shop/coverage/coverage-final.json');
const coverage = existsSync(coverageFile) ? readFileSync(coverageFile, 'utf8') : null;
mkdirSync(out, { recursive: true });
if (process.env.REPLAY) await removeStaleRuns();
for (const incident of INCIDENTS) {
  const file = join(recordings, `${incident.id}.sqlite`);
  if (!readdirSync(recordings).includes(`${incident.id}.sqlite`)) continue;
  const store = new SpanStore(file);
  const spans = store.all();
  store.close();
  const report = await buildReport({
    repo, spans, coverage, id: incident.id, title: incident.title, kind: incident.kind, hero: incident.hero ?? false, source: 'recorded',
    ...(process.env.REPLAY
      ? {
          replay: async (finding, analysis) => {
            const replay = await replayFinding(repo, finding, analysis.traces);
            return { finding: applyReplay(finding, replay), replay };
          },
        }
      : {}),
  });
  const text = JSON.stringify(report);
  writeFileSync(join(out, `${incident.id}.json`), text);
  console.log(incident.id, `${Math.round(text.length / 1024)} KB`, report.findings.map((finding) => `${finding.label} ${finding.causes.suspects[0]?.subject ?? '-'} (${finding.replay?.seconds ?? 0}s)`).join('; ') || 'no findings');
}
