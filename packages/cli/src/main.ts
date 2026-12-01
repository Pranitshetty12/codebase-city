import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { checkMerge, ConfigError, explainRisk, historyByFile, loadCity, parseCoverage, readHistory, resolveCommit, scoreRisk } from '@codecity/analyzer';
import { apiApp, buildReport, reportHtml } from '@codecity/api';
import type { Report } from '@codecity/api';
import { receiver, SpanStore } from '@codecity/collector';
import { applyReplay, dockerAvailable, removeOwnRuns, removeStaleRuns, replayFinding } from '@codecity/replayer';
import { mergeMarkdown, reportMarkdown } from './markdown.ts';

const HELP = `codecity findings   What is failing, why, and what to do
  --spans FILE      Recorded spans (SQLite, from "codecity collect")
  --replay          Replay failing requests in containers to confirm the cause
codecity risk BASE HEAD   What a change touches
  --spans FILE      Adds busy and burning code
codecity collect    Receive OTLP/HTTP traces and store them, redacted
  --spans FILE      Where to store them    --port N   (default 4318)
codecity serve      Open the city for a repository
  --spans FILE      --port N (default 4500)  --otlp N (default 4318)

Common: --repo DIR  --project FOLDER  --coverage FILE  --json FILE  --html FILE  --markdown FILE
Exit codes: 0 nothing stands out, 1 worth a look, 2 burning or confirmed, 64 wrong usage, 70 failed`;

class UsageError extends Error {}

function output(path: string | undefined, text: string): void {
  if (path === undefined) return;
  if (path === '-') return void process.stdout.write(`${text}\n`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      repo: { type: 'string', default: '.' }, project: { type: 'string', default: '' }, spans: { type: 'string' }, coverage: { type: 'string' }, json: { type: 'string' }, html: { type: 'string' }, markdown: { type: 'string' },
      replay: { type: 'boolean', default: false }, port: { type: 'string' }, otlp: { type: 'string' }, help: { type: 'boolean', default: false }, title: { type: 'string', default: 'Findings' },
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return values.help ? 0 : 64;
  }
  const { repo, project: prefix } = values;
  const coverage = values.coverage ? readFileSync(values.coverage, 'utf8') : null;
  const portOf = (text: string | undefined, otherwise: number): number => {
    const port = text === undefined ? otherwise : Number(text);
    if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new UsageError('A port is a number up to 65535');
    return port;
  };
  const report = async (store: SpanStore, replay: boolean): Promise<Report> =>
    buildReport({
      repo, prefix, spans: store.all(), coverage, id: 'live', title: values.title, kind: 'live', source: 'live',
      ...(replay
        ? {
            replay: async (finding, analysis) => {
              const result = await replayFinding(repo, finding, analysis.traces, prefix);
              return { finding: applyReplay(finding, result), replay: result };
            },
          }
        : {}),
    });

  if (command === 'findings') {
    if (!values.spans) throw new UsageError('findings needs --spans FILE');
    if (values.replay && !(await dockerAvailable())) throw new UsageError('--replay needs Docker with Linux containers');
    if (values.replay) await removeStaleRuns();
    const store = new SpanStore(values.spans);
    const result = await report(store, values.replay);
    store.close();
    output(values.json, JSON.stringify(result));
    output(values.html, reportHtml(result));
    const markdown = reportMarkdown(result);
    output(values.markdown, markdown);
    if (values.json !== '-' && values.markdown !== '-') console.log(markdown);
    return result.findings.some((finding) => finding.state === 'burning' || finding.label === 'CONFIRMED') ? 2 : result.findings.length > 0 ? 1 : 0;
  }

  if (command === 'risk') {
    const [base, head] = rest;
    if (!base || !head) throw new UsageError('risk needs BASE and HEAD');
    const [from, to] = [await resolveCommit(repo, base), await resolveCommit(repo, head)];
    const { model } = await loadCity(repo, to, { prefix });
    const commits = await readHistory(repo, to, { prefix });
    const risks = scoreRisk(model, historyByFile(commits), coverage ? parseCoverage(coverage, model.buildings.map((item) => item.path)) : null, Date.parse(commits[0]?.date ?? '') || Date.now());
    let heat: Map<string, number> | null = null;
    const burning = new Map<string, string>();
    if (values.spans) {
      const store = new SpanStore(values.spans);
      const live = await report(store, false);
      store.close();
      heat = new Map(live.traffic.buildings.map((item) => [item.path, item.share]));
      for (const finding of live.findings) if (finding.state === 'burning') for (const path of finding.buildings) burning.set(path, finding.sentence);
    }
    const check = await checkMerge(repo, from, to, model, risks, { heat, burning }, prefix);
    const top = risks.slice(0, 5).map((risk) => ({ ...risk, why: explainRisk(risk) }));
    output(values.json, JSON.stringify({ check, top }));
    const markdown = mergeMarkdown(check, top);
    output(values.markdown, markdown);
    if (values.json !== '-' && values.markdown !== '-') console.log(markdown);
    return check.level;
  }

  if (command === 'collect' || command === 'serve') {
    const otlpPort = portOf(command === 'collect' ? values.port : values.otlp, 4318);
    const webPort = portOf(command === 'serve' ? values.port : undefined, 4500);
    const { config } = await loadCity(repo, 'HEAD', { prefix });
    const store = new SpanStore(values.spans ?? join('.codecity', 'spans.sqlite'));
    const collector = receiver(store, config);
    const otlp = await collector.listen({ port: otlpPort, host: '127.0.0.1' });
    console.log(`Receiving OTLP/HTTP JSON at ${otlp}/v1/traces`);
    const closers = [() => collector.close()];
    if (command === 'serve') {
      let cached: { count: number; report: Report } | null = null;
      const root = join(import.meta.dirname, '../../..');
      const api = apiApp({
        data: join(root, 'data'), web: join(root, 'packages/web/dist'), store,
        live: async () => {
          if (store.count === 0) return null;
          if (cached?.count !== store.count) cached = { count: store.count, report: await report(store, false) };
          return cached.report;
        },
      });
      console.log(`Codebase City is at ${await api.listen({ port: webPort, host: '127.0.0.1' })}`);
      closers.push(() => api.close());
    }
    await new Promise<void>((resolve) => {
      for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve());
    });
    for (const close of closers) await close();
    store.close();
    return 0;
  }
  throw new UsageError(`There is no command called ${command}`);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void removeOwnRuns().finally(() => process.exit(130));
  });
}
try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const usage = error instanceof UsageError || error instanceof ConfigError || (error as { code?: string }).code?.startsWith('ERR_PARSE_ARGS');
  console.error((error as Error).message);
  if (usage) console.error('\n' + HELP);
  process.exitCode = usage ? 64 : 70;
}
