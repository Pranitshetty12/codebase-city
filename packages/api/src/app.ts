import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SpanStore } from '@codecity/collector';
import type { Report } from './report.ts';

export interface ApiOptions {
  /** Folder of recorded reports. */
  data: string;
  /** Built interface, when there is one. */
  web?: string;
  /** Holds what people think of findings. */
  store: SpanStore;
  /** Builds a report from spans received just now. */
  live?: () => Promise<Report | null>;
}

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const FINDING = /^[0-9a-f]{12}$/;

export function apiApp(options: ApiOptions): FastifyInstance {
  const app = Fastify({ bodyLimit: 10_000 });
  app.addHook('onSend', async (_request, reply) => {
    reply.header('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
  });
  // Only this machine may talk to the API, whatever name a web page uses for it.
  app.addHook('onRequest', async (request, reply) => {
    const host = (request.headers.host ?? '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return reply.status(403).send({ message: 'This address is not allowed' });
    const origin = request.headers.origin;
    if (origin && request.method !== 'GET' && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return reply.status(403).send({ message: 'This origin is not allowed' });
  });
  const read = (id: string): Report | null => {
    const file = join(options.data, `${id}.json`);
    return ID.test(id) && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Report) : null;
  };
  const summary = (report: Report) => ({
    id: report.id, title: report.title, kind: report.kind, hero: report.hero, source: report.source, from: report.from, to: report.to, requests: report.traffic.requests, failed: report.traffic.failed,
    findings: report.findings.map(({ id, sentence, label, state }) => ({ id, sentence, label, state })), noise: report.noise.length,
  });
  app.get('/api/reports', async () => {
    const files = existsSync(options.data) ? readdirSync(options.data).filter((name) => name.endsWith('.json') && ID.test(name.slice(0, -5)) && name !== 'evaluation.json').sort() : [];
    const reports = files.map((name) => read(name.slice(0, -5))).filter((report) => report !== null && Array.isArray(report.findings)).map((report) => summary(report!));
    reports.sort((a, b) => Number(b.hero) - Number(a.hero) || (a.id < b.id ? -1 : 1));
    return { reports, live: options.live !== undefined };
  });
  app.get<{ Params: { id: string } }>('/api/reports/:id', async (request, reply) => {
    if (request.params.id === 'live') {
      const report = await options.live?.();
      return report ?? reply.status(404).send({ message: 'No traces have been received yet' });
    }
    return read(request.params.id) ?? reply.status(404).send({ message: 'There is no report with that name' });
  });
  app.get('/api/evaluation', async (_request, reply) => {
    const file = join(options.data, 'evaluation.json');
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : reply.status(404).send({ message: 'The evaluation has not been run' });
  });
  app.get('/api/marks', async () => Object.fromEntries(options.store.marks()));
  app.put<{ Params: { id: string }; Body: { mark?: unknown } }>('/api/marks/:id', async (request, reply) => {
    const { mark } = request.body ?? {};
    if (!FINDING.test(request.params.id) || (mark !== 'real' && mark !== 'not-useful' && mark !== null)) return reply.status(400).send({ message: 'A mark is "real", "not-useful" or null' });
    options.store.mark(request.params.id, mark);
    return { mark };
  });
  if (options.web && existsSync(options.web)) {
    void app.register(fastifyStatic, { root: options.web });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/') || request.url.startsWith('/assets/') || request.method !== 'GET') return reply.status(404).send({ message: 'Not found' });
      return reply.type('text/html').send(readFileSync(join(options.web!, 'index.html')));
    });
  }
  return app;
}
