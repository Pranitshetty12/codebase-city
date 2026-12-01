import { afterAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigError, joinPath, loadCity, parseConfig, pathProblem, readDiff, resolveCommit } from '../src/index.ts';
import { Repo } from './fixture.ts';

const repo = new Repo();
afterAll(() => repo.remove());

describe('hostile input', () => {
  it('refuses paths that leave the repository', () => {
    for (const path of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', '.git/config', 'a/.GIT/x', 'a\0b', 'x\u202eb', '', 'a//b']) expect(pathProblem(path)).not.toBeNull();
    expect(pathProblem('src/a.ts')).toBeNull();
    expect(joinPath('src', '../../etc')).toBeNull();
  });

  it('refuses revisions that look like options', async () => {
    const head = repo.commit({ 'a.ts': 'export {};\n' });
    for (const revision of ['--output=/tmp/x', '-n1', 'HEAD; touch x', '', 'a\0b']) await expect(resolveCommit(repo.dir, revision)).rejects.toThrow();
    await expect(resolveCommit(repo.dir, 'HEAD')).resolves.toBe(head);
  });

  it('runs nothing a repository asks git to run', async () => {
    const marker = join(repo.dir, 'ran');
    const head = repo.commit({ '.gitattributes': '*.ts diff=evil filter=evil\n', 'b.ts': 'export const b = 1;\n' });
    repo.git('config', 'diff.evil.textconv', `touch ${marker.replace(/\\/g, '/')}; cat`);
    repo.git('config', 'diff.evil.command', `touch ${marker.replace(/\\/g, '/')}`);
    repo.git('config', 'diff.external', `touch ${marker.replace(/\\/g, '/')}`);
    await loadCity(repo.dir, head);
    await readDiff(repo.dir, null, head);
    expect(existsSync(marker)).toBe(false);
  });

  it('keeps hostile file names as plain text', async () => {
    const head = repo.commit({ ['src/<img src=x onerror=alert(1)>.ts'.replace(/[<>]/g, process.platform === 'win32' ? '_' : '$&')]: 'export {};\n', 'src/__proto__.ts': 'export const constructor = 1;\n' });
    const { model } = await loadCity(repo.dir, head);
    expect(model.buildings.some((item) => item.path.includes('onerror'))).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('refuses a config that reaches outside or names odd things', () => {
    const bad = [
      '{', '[]', '{"replay":{"app":"../app.ts"}}', '{"replay":{"app":"a.ts","export":"x;y"}}', '{"source":["/etc"]}',
      '{"replay":{"app":"a.ts","keep":{"POST /a":{"request":["__proto__"]}}}}', '{"replay":{"app":"a.ts","keep":{"GET /a b":{}}}}',
    ];
    for (const text of bad) expect(() => parseConfig(text)).toThrow(ConfigError);
    expect(parseConfig(null).replay).toBeNull();
  });
});
