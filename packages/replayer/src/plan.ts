import type { Finding, Trace } from '@codecity/correlator';

export interface Step {
  method: string;
  url: string;
  /** A JSON text, or null when the request has no body. */
  body: string | null;
  /** Values this request returned when it was recorded, for later requests to refer to. */
  returned: Record<string, string>;
}

export interface Plan {
  mode: 'session' | 'sequence';
  steps: Step[];
  /** What counts as the observed failure happening again. */
  expect: { status: number; type: string | null };
  route: string;
  traceId: string;
  /** What had to be filled in because it was never stored. */
  filled: string[];
}

const FILL: Record<string, unknown> = { email: 'person@example.test', string: 'text', number: 1, boolean: true, array: [], object: {}, null: null };
const SAFE_METHOD = /^(GET|POST|PUT|PATCH|DELETE)$/;

function fillBody(text: string, filled: Set<string>): string {
  const body = JSON.parse(text) as Record<string, unknown>;
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'object' && value !== null && '$removed' in value) {
      filled.add(`body field ${key}`);
      body[key] = FILL[String((value as { $removed: unknown }).$removed)] ?? 'text';
    }
  }
  return JSON.stringify(body);
}

function stepOf(trace: Trace, filled: Set<string>): Step | null {
  const { attributes } = trace.root;
  const method = String(attributes['http.request.method'] ?? '');
  const path = String(attributes['url.path'] ?? '');
  if (!SAFE_METHOD.test(method) || !path.startsWith('/')) return null;
  const query = new URLSearchParams(String(attributes['url.query'] ?? ''));
  for (const [key, value] of [...query]) {
    if (value !== '[removed]') continue;
    filled.add(`query value ${key}`);
    query.set(key, 'text');
  }
  const body = attributes['codecity.request.body'];
  const returned: Record<string, string> = {};
  const response = attributes['codecity.response.body'];
  if (typeof response === 'string') {
    for (const [key, value] of Object.entries(JSON.parse(response) as Record<string, unknown>)) if (typeof value === 'string') returned[key] = value;
  }
  return { method, url: query.size > 0 ? `${path}?${query}` : path, body: typeof body === 'string' ? fillBody(body, filled) : null, returned };
}

const MAX_STEPS = 120;

/**
 * Two ways to bring a failure back. "session" sends what the same visitor sent before it.
 * "sequence" also sends the earlier requests to the same part of the code, for faults that build up.
 */
export function makePlans(finding: Finding, traces: readonly Trace[]): Plan[] {
  const failing = traces.filter((trace) => trace.failed && trace.at >= finding.since && trace.at <= finding.last && finding.routes.some((item) => item.route === trace.route) && trace.status === finding.example.status);
  const prelude = (target: Trace): Trace[] => (target.session ? traces.filter((trace) => trace.session === target.session && trace.at < target.at && trace.revision === target.revision) : []);
  // The failure that needs the fewest requests first is the easiest to read and to trust.
  const sorted = [...failing].sort((a, b) => prelude(a).length - prelude(b).length || a.at - b.at);
  const target = sorted.find((trace) => trace.id === finding.example.traceId && prelude(trace).length <= prelude(sorted[0]!).length) ?? sorted[0];
  if (!target) return [];
  const make = (mode: Plan['mode'], list: readonly Trace[]): Plan => {
    const filled = new Set<string>();
    const steps = list.slice(-MAX_STEPS).map((trace) => stepOf(trace, filled)).filter((step) => step !== null);
    return { mode, steps, expect: { status: target.status ?? 500, type: finding.cause.kind === 'exception' ? finding.cause.type : null }, route: target.route, traceId: target.id, filled: [...filled] };
  };
  const plans = [make('session', [...prelude(target), target])];
  // Faults that build up show best at the first failure: everything before it was needed to get there.
  const first = failing.reduce((a, b) => (a.at <= b.at ? a : b));
  const folder = (route: string): string => route.split('/').slice(0, 3).join('/').split(' ')[1]!;
  const area = new Set(finding.routes.map((item) => folder(item.route)));
  const earlier = traces.filter((trace) => trace.revision === first.revision && trace.at < first.at && area.has(folder(trace.route)) && !prelude(first).includes(trace));
  if (earlier.length > 0) plans.push(make('sequence', [...earlier, ...prelude(first), first].sort((a, b) => a.at - b.at)));
  return plans;
}
