import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SpanStore } from '@codecity/collector';
import { apiApp, escapeHtml, reportHtml } from '../src/index.ts';

const dir = mkdtempSync(join(tmpdir(), 'codecity-api-'));
const store = new SpanStore();
const minimal = { id: 'one', title: '<script>alert(1)</script>', kind: 'k', hero: true, source: 'recorded', from: 0, to: 1, traffic: { requests: 2, failed: 1 }, findings: [], noise: [] };
writeFileSync(join(dir, 'one.json'), JSON.stringify(minimal));
writeFileSync(join(dir, 'broken name.json'), '{}');
writeFileSync(join(dir, '..', 'codecity-outside.json'), '{"secret":1}');
const app = apiApp({ data: dir, store });
const get = (url: string, headers = {}) => app.inject({ url, headers: { host: 'localhost:4500', ...headers } });
afterAll(async () => {
  await app.close();
  store.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(join(dir, '..', 'codecity-outside.json'), { force: true });
});

describe('API', () => {
  it('lists reports and serves one', async () => {
    expect((await get('/api/reports')).json().reports).toMatchObject([{ id: 'one', requests: 2 }]);
    expect((await get('/api/reports/one')).json().id).toBe('one');
  });

  it('does not leave its data folder', async () => {
    for (const id of ['..%2Fcodecity-outside', '%2e%2e%2fcodecity-outside', '....//codecity-outside', 'a%00b', 'ONE']) expect((await get(`/api/reports/${id}`)).statusCode).toBe(404);
  });

  it('answers only this machine', async () => {
    expect((await get('/api/reports', { host: 'evil.test' })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: '/api/marks/abcdefabcdef', headers: { host: 'localhost', origin: 'https://evil.test' }, payload: { mark: 'real' } })).statusCode).toBe(403);
  });

  it('stores marks and refuses anything else', async () => {
    const put = (id: string, mark: unknown) => app.inject({ method: 'PUT', url: `/api/marks/${id}`, headers: { host: 'localhost' }, payload: { mark } });
    expect((await put('abcdefabcdef', 'real')).statusCode).toBe(200);
    expect((await put('abcdefabcdef', 'healthy')).statusCode).toBe(400);
    expect((await put("x';DROP", 'real')).statusCode).toBe(400);
    expect((await get('/api/marks')).json()).toEqual({ abcdefabcdef: 'real' });
  });

  it('sends a strict content policy', async () => {
    const { headers } = await get('/api/reports');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('HTML report', () => {
  it('escapes everything that came from a repository or a trace', () => {
    const html = reportHtml({ ...minimal, risks: [{ id: '"><img src=x onerror=alert(1)>', score: 1, range: [0, 1], parts: [], functions: [], why: "'`", recent: [] }], mapping: { spans: 3, observed: 1, inferred: 1, unmapped: 1, unmappedNames: [] }, commit: 'x' } as never);
    expect(html).not.toMatch(/<script|<img/);
    expect(escapeHtml('`\'"<>&')).not.toMatch(/[`'"<>]/);
  });

  it('never says that silence is good news', () => {
    expect(reportHtml({ ...minimal, risks: [], mapping: { spans: 0, observed: 0, inferred: 0, unmapped: 0, unmappedNames: [] }, commit: 'x' } as never)).toContain('not proof that everything works');
  });
});
