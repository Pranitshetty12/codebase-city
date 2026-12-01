import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { historyByFile, isFixMessage, loadCity, parseCoverage, readDiff, readHistory, scoreRisk, checkMerge, explainRisk } from '../src/index.ts';
import { Repo } from './fixture.ts';

const repo = new Repo();
let first = '';
let head = '';
beforeAll(() => {
  first = repo.commit({ 'src/calm.ts': 'export const calm = 1;\n', 'src/busy.ts': 'export function busy(a) {\n  return a;\n}\n', 'src/a b.ts': 'export {};\n' }, 'feat: start', 'Ada', '2026-01-01T10:00:00Z');
  repo.commit({ 'src/busy.ts': 'export function busy(a) {\n  if (a) return 1;\n  return a;\n}\n' }, 'fix: crash on empty input', 'Ben', '2026-02-01T10:00:00Z');
  repo.git('mv', 'src/busy.ts', 'src/moved.ts');
  repo.commit({}, 'refactor: move', 'Cleo', '2026-02-02T10:00:00Z');
  head = repo.commit({ 'src/moved.ts': 'export function busy(a) {\n  if (a) return 2;\n  return a ?? 1;\n}\n' }, 'bugfix for totals', 'Ada', '2026-03-01T10:00:00Z');
});
afterAll(() => repo.remove());

describe('history', () => {
  it('follows a file through a move', async () => {
    const files = historyByFile(await readHistory(repo.dir, head));
    expect(files.get('src/moved.ts')!.commits.map((commit) => commit.subject)).toEqual(['bugfix for totals', 'refactor: move', 'fix: crash on empty input', 'feat: start']);
    expect(files.has('src/a b.ts')).toBe(true);
  });

  it('tells fixes from other commits', () => {
    expect(['fix: a', 'Fixes the total', 'bug in cart', 'crash on start'].every(isFixMessage)).toBe(true);
    expect(['feat: prefix names', 'docs: fix typo', 'chore: fix lint', 'add suffix', 'fixture data'].some(isFixMessage)).toBe(false);
  });

  it('reads hunks with line numbers', async () => {
    const [diff] = await readDiff(repo.dir, null, head);
    expect(diff).toMatchObject({ path: 'src/moved.ts', hunks: [{ newStart: 2, newLines: 2 }] });
    expect(diff!.patch).toContain('+  if (a) return 2;');
  });
});

describe('risk', () => {
  const score = async (coverage: string | null) => {
    const { model } = await loadCity(repo.dir, head);
    return scoreRisk(model, historyByFile(await readHistory(repo.dir, head)), coverage ? parseCoverage(coverage, model.buildings.map((item) => item.path)) : null, Date.parse('2026-03-02'));
  };

  it('puts the file with fixes, changes and people first and shows every part', async () => {
    const risks = await score(null);
    expect(risks[0]!.id).toBe('src/moved.ts');
    expect(risks[0]!.parts).toHaveLength(5);
    expect(risks[0]!.parts.find((part) => part.key === 'fixes')!.value).toBe(2);
    expect(explainRisk(risks[0]!)).toMatch(/commits/);
  });

  it('keeps unmeasured coverage unknown and widens the range', async () => {
    const [risk] = await score(null);
    expect(risk!.parts.find((part) => part.key === 'uncovered')).toMatchObject({ value: null, rank: null, text: 'Coverage was not measured' });
    expect(risk!.range[1] - risk!.range[0]).toBe(15);
  });

  it('uses coverage when there is some', async () => {
    const [risk] = await score(JSON.stringify({ '/ci/work/src/moved.ts': { s: { 0: 1, 1: 0, 2: 0, 3: 0 }, f: { 0: 1 } }, '/ci/work/src/calm.ts': { s: { 0: 1 }, f: {} }, '/ci/work/src/a b.ts': { s: { 0: 1 }, f: {} } }));
    expect(risk!.parts.find((part) => part.key === 'uncovered')!.text).toBe('75% of it ran in no test');
    expect(risk!.range[0]).toBe(risk!.range[1]);
  });
});

describe('merge check', () => {
  it('says what a change touches and what to do', async () => {
    const { model } = await loadCity(repo.dir, head);
    const risks = scoreRisk(model, historyByFile(await readHistory(repo.dir, head)), null, Date.parse('2026-03-02'));
    const check = await checkMerge(repo.dir, first, head, model, risks, { heat: new Map([['src/moved.ts', 0.4]]), burning: new Map([['src/moved.ts', 'Checkout is failing']]) });
    expect(check.level).toBe(2);
    expect(check.touched[0]!.functions).toEqual(['busy']);
    expect(check.touched[0]!.reasons.map((reason) => reason.kind)).toEqual(['burning', 'cracked', 'hot']);
    expect(check.action).toContain('src/moved.ts');
  });

  it('does not call an unmeasured change safe', async () => {
    const { model } = await loadCity(repo.dir, head);
    const check = await checkMerge(repo.dir, head, head, model, [], { heat: null, burning: new Map() });
    expect(check.sentence).toContain('busy code is unknown');
    expect(JSON.stringify(check)).not.toMatch(/safe|healthy/i);
  });
});
