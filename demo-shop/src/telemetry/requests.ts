import { context, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { Context, Span } from '@opentelemetry/api';
import type { FastifyInstance, FastifyRequest } from 'fastify';

const active = new WeakMap<FastifyRequest, { span: Span; context: Context }>();
const MAX_BODY = 4000;

const bodyText = (body: unknown): string => (typeof body === 'string' ? body : JSON.stringify(body ?? null)).slice(0, MAX_BODY);

/** One SERVER span per request, named the way the HTTP conventions ask for. */
export function traceRequests(app: FastifyInstance): void {
  app.addHook('onRequest', (request, _reply, done) => {
    const span = trace.getTracer('fernhill').startSpan(`${request.method} ${request.routeOptions.url ?? request.url}`, {
      kind: SpanKind.SERVER,
      attributes: {
        'http.request.method': request.method,
        'http.route': request.routeOptions.url ?? '',
        'url.path': request.url.split('?')[0]!,
        'url.query': request.url.split('?')[1] ?? '',
        'session.id': String(request.headers['x-session-id'] ?? ''),
      },
    });
    const ctx = trace.setSpan(context.active(), span);
    active.set(request, { span, context: ctx });
    context.with(ctx, done);
  });
  // Reading a request body can lose the active context, so it is set again here.
  app.addHook('preHandler', (request, _reply, done) => {
    const entry = active.get(request);
    if (!entry) return done();
    if (request.body !== undefined) entry.span.setAttribute('codecity.request.body', bodyText(request.body));
    context.with(entry.context, done);
  });
  app.addHook('onSend', async (request, _reply, payload) => {
    if (typeof payload === 'string' && request.method !== 'GET') active.get(request)?.span.setAttribute('codecity.response.body', bodyText(payload));
    return payload;
  });
  app.addHook('onError', async (request, _reply, error) => {
    const { status, statusCode } = error as { status?: number; statusCode?: number };
    if ((status ?? statusCode ?? 500) >= 500) active.get(request)?.span.recordException(error);
  });
  app.addHook('onResponse', async (request, reply) => {
    const entry = active.get(request);
    if (!entry) return;
    entry.span.setAttribute('http.response.status_code', reply.statusCode);
    if (reply.statusCode >= 500) entry.span.setStatus({ code: SpanStatusCode.ERROR });
    entry.span.end();
  });
}
