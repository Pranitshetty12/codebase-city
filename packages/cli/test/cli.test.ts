import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SpanStore } from '@codecity/collector';
import { Repo } from '../../analyzer/test/fixture.ts';
import { request } from '../../correlator/test/helpers.ts';
import { mergeMarkdown, plain } from '../src/markdown.ts';

const repo = new Repo();
const dir = mkdtempSync(join(tmpdir(), 'codecity-cli-'));
let base = '';
let head = '';
const main = join(import.meta.dirname, '../src/main.ts');
const run = (...args: string[]) => spawnSync(process.execPath, ['--no-warnings', main, ...args, '--repo', repo.dir], { encoding: 'utf8' });

beforeAll(() => {
  base = repo.commit({ 'src/routes.ts': "import type { FastifyInstance } from 'fastify';\nimport { pay } from './pay.ts';\nexport function r(app: FastifyInstance) {\n  app.post('/api/pay', async () => pay());\n}\n", 'src/pay.ts': 'export function pay() {\n  return 1;\n}\n' });
  head = repo.commit({ 'src/pay.ts': 'export function pay() {\n  return null!.x;\n}\n' }, 'feat: pay faster');
  const store = new SpanStore(join(dir, 'spans.sqlite'));
  for (let i = 0; i < 40; i++) store.add(request({ at: 1_796_000_000_000 + i * 100, revision: base }));
  for (let i = 0; i < 20; i++) store.add(request({ at: 1_796_000_010_000 + i * 100, revision: head, status: 500, error: { stack: '    at pay (src/pay.ts:2:15)' } }));
  store.close();
});
afterAll(() => {
  repo.remove();
  rmSync(dir, { recursive: true, force: true });
});

describe('codecity', () => {
  it('reports findings, writes files and exits with 2 when something burns', () => {
    const result = run('findings', '--spans', join(dir, 'spans.sqlite'), '--json', join(dir, 'out/r.json'), '--html', join(dir, 'out/r.html'));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(2);
    expect(result.stdout).toContain('is the most likely cause, not confirmed');
    const report = JSON.parse(readFileSync(join(dir, 'out/r.json'), 'utf8'));
    expect(report.findings[0].causes.suspects[0].commit).toBe(head);
    expect(readFileSync(join(dir, 'out/r.html'), 'utf8')).toContain('<!doctype html>');
  });

  it('checks a change', () => {
    const result = run('risk', base, head, '--spans', join(dir, 'spans.sqlite'));
    expect(result.status).toBe(2);
    expect(result.stdout).toContain('BURNING');
    expect(run('risk', base, base).status).toBe(0);
  });

  it('explains wrong usage', () => {
    for (const args of [['findings'], ['risk', 'a'], ['nope'], ['serve', '--port', 'x']]) expect(run(...args).status).toBe(64);
    expect(run('risk', '--output=/tmp/x', head).status).toBe(64);
    expect(run('risk', 'missing', head).status).toBe(70);
  });

  it('cannot be made to write Markdown or HTML by a hostile repository', () => {
    const text = mergeMarkdown({ base, head, sentence: '<img src=x> [a](javascript:1)\n# big', action: '@everyone `x`', touched: [{ path: '|a|<b>', functions: ['*x*'], lines: 1, reasons: [{ kind: 'hot', text: '![x](y)' }] }], level: 1 }, []);
    expect(text).not.toMatch(/<img|\]\(|@everyone|\n# big|<b>/);
    expect(plain('a\nb')).toBe('a b');
  });
});
