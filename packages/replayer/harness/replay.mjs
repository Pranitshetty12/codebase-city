// Runs inside the sandbox. A new process for every repeat. Sends one sequence of requests to the
// project's own app and reports what came back, on a line that starts with a secret nonce.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const write = process.stdout.write.bind(process.stdout);
const line = await new Promise((resolve) => createInterface({ input: process.stdin }).once('line', resolve));
const { nonce, app: module, export: name, steps, stepTimeoutMs } = JSON.parse(line);
const done = (result) => {
  write(`\n${nonce} ${JSON.stringify(result)}\n`, () => process.exit(0));
};

const errors = [];
const describe = (error) => ({
  type: String(error?.code ?? error?.name ?? 'Error').slice(0, 200),
  name: String(error?.name ?? 'Error').slice(0, 200),
  message: String(error?.message ?? '').slice(0, 300),
  frame: (String(error?.stack ?? '').split('\n').find((item) => item.includes('/work/') && !item.includes('node_modules')) ?? '').trim().slice(0, 300),
});

try {
  const loaded = await import(pathToFileURL(`/work/${module}`).href);
  const app = await loaded[name](process.env.DATABASE_URL);
  app.addHook('onError', async (_request, _reply, error) => {
    errors.push(describe(error));
  });
  await app.ready();
  // Values the recorded run returned, and what this run returned in their place.
  const replaced = new Map();
  const swap = (text) => {
    let out = text;
    for (const [from, to] of replaced) out = out.split(from).join(to);
    return out;
  };
  const results = [];
  for (const step of steps) {
    errors.length = 0;
    const started = Date.now();
    let timer;
    const request = app.inject({
      method: step.method,
      url: swap(step.url),
      ...(step.body === null ? {} : { payload: swap(step.body), headers: { 'content-type': 'application/json' } }),
    });
    const response = await Promise.race([request, new Promise((resolve) => (timer = setTimeout(() => resolve(null), stepTimeoutMs)))]);
    clearTimeout(timer);
    results.push({ status: response ? response.statusCode : 0, ms: Date.now() - started, error: errors[0] ?? null });
    if (!response) break;
    let body = null;
    try {
      body = JSON.parse(response.payload);
    } catch {
      // Not every answer is JSON.
    }
    for (const [key, value] of Object.entries(step.returned ?? {})) {
      if (typeof value === 'string' && value.length >= 4 && typeof body?.[key] === 'string') replaced.set(value, body[key]);
    }
  }
  done({ results });
} catch (error) {
  done({ broken: describe(error) });
}
