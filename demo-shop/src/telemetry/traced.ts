import { SpanStatusCode, trace } from '@opentelemetry/api';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Where the caller of traced() lives, read once while modules load. */
function callerLocation(): { file: string; line: number } | null {
  const frame = new Error().stack?.split('\n')[3] ?? '';
  const match = /\(?((?:file:\/\/|\/|[A-Za-z]:\\)[^()]+?):(\d+):\d+\)?$/.exec(frame.trim());
  if (!match) return null;
  const path = match[1]!.startsWith('file:') ? fileURLToPath(match[1]!) : match[1]!;
  return { file: relative(ROOT, path).split(sep).join('/'), line: Number(match[2]) };
}

/** Wraps an async function so that each call becomes a span that says where its code is. */
export function traced<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  const where = callerLocation();
  const attributes = { 'code.function.name': fn.name || name, ...(where ? { 'code.file.path': where.file, 'code.line.number': where.line } : {}) };
  return (...args) =>
    trace.getTracer('fernhill').startActiveSpan(name, { attributes }, async (span) => {
      try {
        return await fn(...args);
      } catch (error) {
        span.recordException(error as Error);
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
}
