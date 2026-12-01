import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SpanStore } from '@codecity/collector';
import { apiApp } from './app.ts';

const root = join(import.meta.dirname, '../../..');
const port = Number(process.env.PORT ?? 4500);
mkdirSync(join(root, '.codecity'), { recursive: true });
const store = new SpanStore(join(root, '.codecity/marks.sqlite'));
const app = apiApp({ data: process.env.DATA ?? join(root, 'data'), web: join(root, 'packages/web/dist'), store });
await app.listen({ port, host: '127.0.0.1' });
console.log(`Codebase City is at http://localhost:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
