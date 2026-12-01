export type AttributeValue = string | number | boolean;

export interface SpanException {
  type: string;
  message: string;
  stack: string;
  at: number;
}

export interface Span {
  traceId: string;
  spanId: string;
  parentId: string | null;
  name: string;
  kind: 'server' | 'client' | 'internal' | 'other';
  /** Milliseconds since 1970, with fractions. */
  start: number;
  end: number;
  error: boolean;
  service: string;
  /** The commit the service said it was running, or null. */
  revision: string | null;
  attributes: Record<string, AttributeValue>;
  exceptions: SpanException[];
}

export const LIMITS = { bodyBytes: 4_000_000, spans: 5_000, attributes: 64, events: 16, text: 4_000, stack: 8_000, depth: 24 };

export class IngestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, max = LIMITS.text): string => (typeof value === 'string' ? value.slice(0, max) : '');
const hex = (value: unknown, length: number): string | null => (typeof value === 'string' && value.length === length && /^[0-9a-f]+$/i.test(value) && !/^0+$/.test(value) ? value.toLowerCase() : null);

function millis(value: unknown): number | null {
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw)) return null;
  const nanos = BigInt(raw);
  return Number(nanos / 1_000_000n) + Number(nanos % 1_000_000n) / 1e6;
}

function attributes(value: unknown): Map<string, AttributeValue> {
  const result = new Map<string, AttributeValue>();
  for (const item of list(value).slice(0, LIMITS.attributes)) {
    if (!isObject(item) || typeof item.key !== 'string' || item.key.length > 120 || !isObject(item.value)) continue;
    const { stringValue, intValue, doubleValue, boolValue } = item.value;
    if (typeof stringValue === 'string') result.set(item.key, stringValue.slice(0, item.key === 'exception.stacktrace' ? LIMITS.stack : LIMITS.text));
    else if (typeof intValue === 'number' || typeof intValue === 'string') {
      const number = Number(intValue);
      if (Number.isSafeInteger(number)) result.set(item.key, number);
    } else if (typeof doubleValue === 'number' && Number.isFinite(doubleValue)) result.set(item.key, doubleValue);
    else if (typeof boolValue === 'boolean') result.set(item.key, boolValue);
  }
  return result;
}

const KINDS: Record<number, Span['kind']> = { 1: 'internal', 2: 'server', 3: 'client' };

/** Reads an OTLP/HTTP JSON body. Spans that are not valid are counted and left out. */
export function parseOtlp(body: unknown): { spans: Span[]; rejected: number } {
  if (!isObject(body)) throw new IngestError(400, 'The body is not an OTLP trace export');
  const spans: Span[] = [];
  let rejected = 0;
  for (const resourceSpans of list(body.resourceSpans)) {
    if (!isObject(resourceSpans)) continue;
    const resource = attributes(isObject(resourceSpans.resource) ? resourceSpans.resource.attributes : []);
    const service = String(resource.get('service.name') ?? 'unknown').slice(0, 100);
    const revisionText = String(resource.get('vcs.ref.head.revision') ?? resource.get('service.version') ?? '');
    const revision = /^[0-9a-f]{7,64}$/.test(revisionText) ? revisionText : null;
    for (const scope of list(resourceSpans.scopeSpans)) {
      if (!isObject(scope)) continue;
      for (const raw of list(scope.spans)) {
        if (spans.length + rejected >= LIMITS.spans) throw new IngestError(413, `One export may hold at most ${LIMITS.spans} spans`);
        const span = isObject(raw) ? readSpan(raw, service, revision) : null;
        if (span) spans.push(span);
        else rejected++;
      }
    }
  }
  return { spans, rejected };
}

function readSpan(raw: Json, service: string, revision: string | null): Span | null {
  const traceId = hex(raw.traceId, 32);
  const spanId = hex(raw.spanId, 16);
  const start = millis(raw.startTimeUnixNano);
  const end = millis(raw.endTimeUnixNano);
  if (!traceId || !spanId || start === null || end === null || end < start || end - start > 3_600_000) return null;
  const status = isObject(raw.status) ? raw.status : {};
  const exceptions: SpanException[] = [];
  for (const event of list(raw.events).slice(0, LIMITS.events)) {
    if (!isObject(event) || event.name !== 'exception') continue;
    const details = attributes(event.attributes);
    exceptions.push({
      type: text(details.get('exception.type'), 200) || 'Error',
      message: text(details.get('exception.message')),
      stack: text(details.get('exception.stacktrace'), LIMITS.stack),
      at: millis(event.timeUnixNano) ?? end,
    });
  }
  return {
    traceId, spanId, parentId: hex(raw.parentSpanId, 16), name: text(raw.name, 300), kind: KINDS[Number(raw.kind)] ?? 'other', start, end,
    error: status.code === 2 || status.code === 'STATUS_CODE_ERROR', service, revision, attributes: Object.fromEntries(attributes(raw.attributes)), exceptions,
  };
}
