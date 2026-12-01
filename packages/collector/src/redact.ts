import { createHmac, randomBytes } from 'node:crypto';
import { matchRoute } from '@codecity/analyzer';
import type { CityConfig } from '@codecity/analyzer';
import type { AttributeValue, Span } from './otlp.ts';

/** Attributes that may be stored. Everything not named here is dropped. */
const KEPT = new Set([
  'http.request.method', 'http.route', 'http.response.status_code', 'url.path',
  'code.function.name', 'code.file.path', 'code.line.number',
  'db.system.name', 'db.system', 'db.operation.name', 'db.collection.name', 'model', 'method',
]);

const PATTERNS: [RegExp, string][] = [
  [/[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,5}/g, '[email]'],
  [/\beyJ[\w-]{4,}\.[\w-]{4,}(?:\.[\w-]*)?/g, '[token]'],
  [/\b(?:bearer|basic|digest)\s+[\w.~+/=-]{6,}/gi, '[token]'],
  [/\b(?:gh[pousr]_|github_pat_|sk-|sk_(?:live|test)_|xox[abprs]-|AKIA)[\w-]{8,}/g, '[token]'],
  [/\b(set-cookie|cookie|authorization|x-api-key|api[_-]?key|secret|password|passwd|pwd|token|access[_-]?token|session)(["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi, '$1$2[removed]'],
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[removed]@'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[number]'],
  [/\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{40,}\b/g, '[token]'],
];

export function scrub(value: string): string {
  let out = value;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

/** A stack with paths cut to the repository and nothing about the machine it ran on. */
export function scrubStack(stack: string, roots: readonly string[]): string {
  const lines = stack.split('\n');
  const frames = lines.filter((line) => /^\s+at /.test(line)).slice(0, 40);
  const clean = frames.map((line) => {
    const path = line.replace(/file:\/\//g, '').replace(/\\/g, '/');
    for (const root of roots) {
      const at = path.lastIndexOf(`/${root}/`);
      if (at < 0) continue;
      const open = path.lastIndexOf('(', at);
      const before = open >= 0 ? path.slice(0, open + 1) : path.slice(0, path.indexOf('at ') + 3);
      return scrub(before) + path.slice(at + 1);
    }
    return scrub(path.replace(/(?:[A-Za-z]:)?\/(?:[^\s():]*\/)?node_modules\//g, 'node_modules/').replace(/(?:[A-Za-z]:)?\/(?:home|Users|root|tmp|var)\/[^\s():]*\//gi, ''));
  });
  return clean.join('\n');
}

export type Removed = { $removed: string };

const shape = (value: unknown): Removed => {
  if (typeof value === 'string') return { $removed: /^[^\s@]+@[^\s@]+$/.test(value) ? 'email' : 'string' };
  return { $removed: Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value };
};

/** Keeps the listed fields of a JSON body and only the type of every other field. */
export function redactBody(body: string, keep: readonly string[]): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed).slice(0, 60)) {
    if (!/^[A-Za-z_][\w]{0,60}$/.test(key) || key === '__proto__') continue;
    const plain = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
    out[key] = keep.includes(key) && plain ? (typeof value === 'string' ? scrub(value.slice(0, 200)) : value) : shape(value);
  }
  return JSON.stringify(out);
}

/** Keeps the listed values of a query string. */
function redactQuery(query: string, keep: readonly string[]): string {
  const out = new URLSearchParams();
  for (const [key, value] of [...new URLSearchParams(query)].slice(0, 30)) out.append(key.slice(0, 60), keep.includes(key) ? scrub(value.slice(0, 100)) : '[removed]');
  return out.toString();
}

/** The tables a SQL text names. The text itself is not stored. */
export function tablesInSql(sql: string): string[] {
  const names = new Set<string>();
  for (const match of sql.matchAll(/\b(?:from|join|into|update)\s+(?:"public"\s*\.\s*|public\.)?"?([A-Za-z_]\w{0,60})"?/gi)) names.add(match[1]!);
  return [...names].slice(0, 8);
}

export class Redactor {
  readonly #config: CityConfig;
  readonly #salt: Buffer;
  readonly #roots: string[];

  constructor(config: CityConfig, salt: Buffer = randomBytes(32)) {
    this.#config = config;
    this.#salt = salt;
    this.#roots = [...new Set([...config.source, ...config.tests, 'src', 'test'])];
  }

  /** A short name for a session that cannot be turned back into the original. */
  hash(value: string): string {
    return createHmac('sha256', this.#salt).update(value).digest('hex').slice(0, 12);
  }

  redact(span: Span): Span {
    const attributes: Record<string, AttributeValue> = {};
    const raw = span.attributes;
    for (const [key, value] of Object.entries(raw)) {
      if (!KEPT.has(key)) continue;
      attributes[key] = typeof value === 'string' ? (key === 'url.path' ? value.split('/').map((part) => (/@|%40/.test(part) ? '[email]' : scrub(part))).join('/') : scrub(value)) : value;
    }
    const method = String(raw['http.request.method'] ?? '');
    const route = String(raw['http.route'] ?? '');
    const keep = this.#config.replay?.keep[`${method} ${route}`] ?? Object.entries(this.#config.replay?.keep ?? {}).find(([key]) => key.startsWith(`${method} `) && matchRoute(key.slice(method.length + 1), String(raw['url.path'] ?? '')))?.[1];
    const request = raw['codecity.request.body'];
    if (typeof request === 'string') {
      const body = redactBody(request, keep?.request ?? []);
      if (body) attributes['codecity.request.body'] = body;
    }
    const response = raw['codecity.response.body'];
    if (typeof response === 'string') {
      const body = redactBody(response, keep?.response ?? []);
      if (body) attributes['codecity.response.body'] = body;
    }
    const query = raw['url.query'];
    if (typeof query === 'string' && query !== '') attributes['url.query'] = redactQuery(query, keep?.query ?? []);
    const session = raw['session.id'];
    if (typeof session === 'string' && session !== '') attributes['session.hash'] = this.hash(session);
    const sql = raw['db.query.text'] ?? raw['db.statement'];
    if (typeof sql === 'string') attributes['codecity.db.tables'] = tablesInSql(sql).join(',');
    return {
      ...span,
      name: scrub(span.name),
      attributes,
      exceptions: span.exceptions.map((item) => ({ ...item, type: scrub(item.type), message: scrub(item.message).slice(0, 500), stack: scrubStack(item.stack, this.#roots) })),
    };
  }
}
