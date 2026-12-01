import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { CityConfig } from '@codecity/analyzer';
import { IngestError, LIMITS, parseOtlp } from './otlp.ts';
import { Redactor } from './redact.ts';
import type { SpanStore } from './store.ts';

export interface ReceiverOptions {
  /** Spans accepted per second, with a burst of ten seconds' worth. */
  spansPerSecond?: number;
  now?: () => number;
}

/** A bucket that refills at a steady rate. */
export class Budget {
  readonly #rate: number;
  readonly #size: number;
  readonly #now: () => number;
  #left: number;
  #at: number;

  constructor(rate: number, size: number, now: () => number = Date.now) {
    this.#rate = rate;
    this.#size = size;
    this.#left = size;
    this.#now = now;
    this.#at = now();
  }

  take(amount: number): boolean {
    const now = this.#now();
    this.#left = Math.min(this.#size, this.#left + ((now - this.#at) / 1000) * this.#rate);
    this.#at = now;
    if (amount > this.#left) return false;
    this.#left -= amount;
    return true;
  }
}

/** An OTLP/HTTP trace receiver. Redaction happens before anything is stored. */
export function receiver(store: SpanStore, config: CityConfig, options: ReceiverOptions = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: LIMITS.bodyBytes });
  const redactor = new Redactor(config);
  const rate = options.spansPerSecond ?? 4_000;
  const budget = new Budget(rate, rate * 10, options.now);
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new IngestError(400, 'The body is not valid JSON'), undefined);
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    const status = error instanceof IngestError ? error.status : ((error as { statusCode?: number }).statusCode ?? 500);
    const message = status === 415 ? 'Only OTLP/HTTP JSON is supported. Set OTEL_EXPORTER_OTLP_PROTOCOL=http/json.' : status === 413 ? 'The export is too large' : status < 500 ? (error as Error).message : 'The export could not be stored';
    return reply.status(status).send({ message });
  });
  app.post('/v1/traces', async (request, reply) => {
    if (request.headers['content-encoding'] && request.headers['content-encoding'] !== 'identity') throw new IngestError(415, 'compressed');
    const { spans, rejected } = parseOtlp(request.body);
    if (!budget.take(spans.length + rejected)) return reply.status(429).header('retry-after', '2').send({ message: 'Too many spans per second' });
    store.add(spans.map((span) => redactor.redact(span)));
    return rejected > 0 ? { partialSuccess: { rejectedSpans: String(rejected), errorMessage: 'Some spans were not valid' } } : {};
  });
  return app;
}
