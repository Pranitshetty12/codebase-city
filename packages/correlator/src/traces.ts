import type { Span } from '@codecity/collector';

/** One request and everything recorded under it. */
export interface Trace {
  id: string;
  root: Span;
  spans: Span[];
  children: Map<string, Span[]>;
  /** "GET /api/x", or the span name when there is no route. */
  route: string;
  status: number | null;
  failed: boolean;
  at: number;
  session: string | null;
  revision: string | null;
}

export function buildTraces(spans: readonly Span[]): Trace[] {
  const groups = new Map<string, Span[]>();
  for (const span of spans) {
    const group = groups.get(span.traceId);
    if (group) group.push(span);
    else groups.set(span.traceId, [span]);
  }
  const traces: Trace[] = [];
  for (const [id, group] of groups) {
    const servers = group.filter((span) => span.kind === 'server').sort((a, b) => a.start - b.start);
    const root = servers.find((span) => span.parentId === null) ?? servers[0];
    if (!root) continue;
    const children = new Map<string, Span[]>();
    for (const span of group) {
      if (span.parentId === null) continue;
      const list = children.get(span.parentId);
      if (list) list.push(span);
      else children.set(span.parentId, [span]);
    }
    for (const list of children.values()) list.sort((a, b) => a.start - b.start);
    const raw = root.attributes['http.response.status_code'];
    const status = typeof raw === 'number' ? raw : null;
    const method = String(root.attributes['http.request.method'] ?? '');
    const route = String(root.attributes['http.route'] ?? '');
    traces.push({
      id, root, spans: group, children, status, at: root.start, revision: root.revision,
      route: method && route ? `${method} ${route}` : root.name,
      failed: status === null ? root.error : status >= 500,
      session: typeof root.attributes['session.hash'] === 'string' ? root.attributes['session.hash'] : null,
    });
  }
  return traces.sort((a, b) => a.at - b.at);
}

/** Time a span spent on its own, not inside its children, up to a moment. */
export function selfTime(trace: Trace, span: Span, until = Infinity): number {
  const end = Math.min(span.end, until);
  const parts = (trace.children.get(span.spanId) ?? []).map((child) => [child.start, Math.min(child.end, end)] as const).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let at = span.start;
  for (const [a, b] of parts) {
    const from = Math.max(a, at);
    if (b > from) {
      covered += b - from;
      at = b;
    }
  }
  return Math.max(0, end - span.start - covered);
}
