// Runs incidents against the real shop and stores the telemetry the collector received.
// node scripts/record.mjs <incident id | all> [out folder]. Needs DATABASE_URL and an installed demo-shop.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseConfig } from '../packages/analyzer/src/index.ts';
import { receiver, SpanStore } from '../packages/collector/src/index.ts';
import { addIncident, buildRepo, SHOP } from '../fixtures/build.mjs';
import { runIncident } from '../fixtures/run-incident.mjs';
import { readFileSync } from 'node:fs';

const root = join(import.meta.dirname, '..');
const [wanted = 'all', out = join(root, '.codecity/recordings'), setName = 'demo'] = process.argv.slice(2);
const { INCIDENTS } = await import(`../fixtures/incidents/${setName}.mjs`);
const repo = join(root, '.codecity', setName === 'demo' ? 'demo-repo' : `${setName}-repo`);
if (!existsSync(join(repo, '.git')) || process.env.REBUILD) buildRepo(repo);
mkdirSync(out, { recursive: true });
const config = parseConfig(readFileSync(join(SHOP, 'codecity.config.json'), 'utf8'));
const shard = (process.env.SHARD ?? '1/1').split('/').map(Number);
const chosen = INCIDENTS.filter((incident, i) => (wanted === 'all' ? i % shard[1] === shard[0] - 1 : incident.id === wanted));
for (const [n, incident] of chosen.entries()) {
  const hashes = addIncident(repo, incident);
  const file = join(out, `${incident.id}.sqlite`);
  for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
  const store = new SpanStore(file);
  const app = receiver(store, config);
  const endpoint = await app.listen({ port: 0, host: '127.0.0.1' });
  try {
    const phases = await runIncident({ repo, incident, hashes, databaseUrl: process.env.DATABASE_URL, endpoint, workDir: join(root, '.codecity/work'), seed: 7 + n, scale: Number(process.env.SCALE ?? 1) });
    writeFileSync(join(out, `${incident.id}.json`), JSON.stringify({ id: incident.id, hashes, phases }, null, 1));
    console.log(incident.id, store.count, 'spans', phases.map((phase) => phase.requests).join('+'), 'requests');
  } finally {
    await app.close();
    store.close();
  }
}
