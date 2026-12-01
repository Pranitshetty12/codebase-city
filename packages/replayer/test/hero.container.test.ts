import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig } from '@codecity/analyzer';
import { receiver, SpanStore } from '@codecity/collector';
import { analyse, modelLoader } from '@codecity/correlator';
import { applyReplay, docker, dockerAvailable, replayFinding } from '../src/index.ts';

// Needs the shop's packages and a Postgres it may write to. CI provides both.
const url = process.env.DATABASE_URL;
const root = join(import.meta.dirname, '../../..');
const ready = (await dockerAvailable()) && url !== undefined && existsSync(join(root, 'demo-shop/src/generated'));

describe.skipIf(!ready)('the hero incident, end to end', () => {
  const dir = mkdtempSync(join(tmpdir(), 'codecity-hero-'));
  let before = '';
  beforeAll(async () => {
    before = (await docker(['ps', '-aq', '--filter', 'label=codecity.run'])).stdout;
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const play = async (id: string) => {
    const { addIncident, buildRepo } = await import('../../../fixtures/build.mjs' as string);
    const { runIncident } = await import('../../../fixtures/run-incident.mjs' as string);
    const { INCIDENTS } = await import('../../../fixtures/incidents/demo.mjs' as string);
    const incident = INCIDENTS.find((item: { id: string }) => item.id === id);
    const repo = join(dir, 'repo');
    if (!existsSync(repo)) buildRepo(repo);
    const hashes: string[] = addIncident(repo, incident);
    const store = new SpanStore();
    const app = receiver(store, parseConfig(readFileSync(join(root, 'demo-shop/codecity.config.json'), 'utf8')));
    const endpoint = await app.listen({ port: 0, host: '127.0.0.1' });
    await runIncident({ repo, incident, hashes, databaseUrl: url, endpoint, workDir: join(dir, 'work'), seed: 7 });
    await app.close();
    const spans = store.all();
    store.close();
    const { modelFor } = await modelLoader(repo, [...new Set(spans.map((span) => span.revision))]);
    const analysis = await analyse(repo, spans, modelFor);
    const findings = [];
    for (const finding of analysis.findings) findings.push({ finding, replay: await replayFinding(repo, finding, analysis.traces) });
    return { hashes, analysis, findings: findings.map(({ finding, replay }) => ({ finding: applyReplay(finding, replay), replay })) };
  };

  it('confirms the bad commit 5 of 5 with controls that agree', async () => {
    const { hashes, findings } = await play('checkout-null-crash');
    expect(findings).toHaveLength(1);
    const { finding, replay } = findings[0]!;
    expect(finding.label, JSON.stringify(replay).slice(0, 2500)).toBe('CONFIRMED');
    expect(finding.causes.suspects[0]!.commit).toBe(hashes[3]);
    const { confirmation } = replay.attempts.at(-1)!;
    expect(confirmation.suspect.failed).toEqual([true, true, true, true, true]);
    expect(confirmation.parent.failed).toEqual([false, false, false, false, false]);
    expect([confirmation.suspect.control, confirmation.parent.control]).toEqual([true, true]);
    expect(replay.test, JSON.stringify(replay.test)).toMatchObject({ onSuspect: 'failed', onParent: 'passed' });
    expect(finding.sentence).toContain('confirmed cause');
  });

  it('confirms nothing for a harmless error and a traffic spike', async () => {
    for (const id of ['noisy-newsletter', 'traffic-spike']) {
      const { findings } = await play(id);
      expect(findings.filter(({ finding }) => finding.label === 'CONFIRMED')).toEqual([]);
    }
  });

  it('leaves no container behind', async () => {
    expect((await docker(['ps', '-aq', '--filter', 'label=codecity.run'])).stdout).toBe(before);
  });
});
