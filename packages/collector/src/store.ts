import { DatabaseSync } from 'node:sqlite';
import type { Span } from './otlp.ts';

export const MAX_STORED_SPANS = 400_000;

/** Redacted spans in SQLite. Every value is bound as a parameter. */
export class SpanStore {
  readonly #db: DatabaseSync;
  #count: number;
  #dropped = 0;

  constructor(path = ':memory:') {
    this.#db = new DatabaseSync(path);
    this.#db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS spans (
        trace_id TEXT NOT NULL, span_id TEXT NOT NULL, parent_id TEXT, name TEXT NOT NULL, kind TEXT NOT NULL,
        start REAL NOT NULL, "end" REAL NOT NULL, error INTEGER NOT NULL, service TEXT NOT NULL, revision TEXT,
        attributes TEXT NOT NULL, exceptions TEXT NOT NULL, PRIMARY KEY (trace_id, span_id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS spans_start ON spans (start);
      CREATE TABLE IF NOT EXISTS marks (finding TEXT PRIMARY KEY, mark TEXT NOT NULL, at TEXT NOT NULL);`);
    this.#count = (this.#db.prepare('SELECT count(*) AS n FROM spans').get() as { n: number }).n;
  }

  get count(): number {
    return this.#count;
  }

  /** Spans turned away because the store is full. */
  get dropped(): number {
    return this.#dropped;
  }

  add(spans: readonly Span[]): number {
    const insert = this.#db.prepare('INSERT OR IGNORE INTO spans VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    let added = 0;
    this.#db.exec('BEGIN');
    for (const span of spans) {
      if (this.#count >= MAX_STORED_SPANS) {
        this.#dropped++;
        continue;
      }
      const result = insert.run(span.traceId, span.spanId, span.parentId, span.name, span.kind, span.start, span.end, span.error ? 1 : 0, span.service, span.revision, JSON.stringify(span.attributes), JSON.stringify(span.exceptions));
      added += Number(result.changes);
      this.#count += Number(result.changes);
    }
    this.#db.exec('COMMIT');
    return added;
  }

  all(): Span[] {
    const rows = this.#db.prepare('SELECT * FROM spans ORDER BY start').all() as Record<string, string | number | null>[];
    return rows.map((row) => ({
      traceId: String(row.trace_id), spanId: String(row.span_id), parentId: row.parent_id === null ? null : String(row.parent_id), name: String(row.name), kind: row.kind as Span['kind'],
      start: Number(row.start), end: Number(row.end), error: row.error === 1, service: String(row.service), revision: row.revision === null ? null : String(row.revision),
      attributes: JSON.parse(String(row.attributes)), exceptions: JSON.parse(String(row.exceptions)),
    }));
  }

  /** A person's opinion of a finding. Null clears it. */
  mark(finding: string, mark: 'real' | 'not-useful' | null): void {
    if (mark === null) this.#db.prepare('DELETE FROM marks WHERE finding = ?').run(finding);
    else this.#db.prepare('INSERT INTO marks VALUES (?, ?, ?) ON CONFLICT (finding) DO UPDATE SET mark = excluded.mark, at = excluded.at').run(finding, mark, new Date().toISOString());
  }

  marks(): Map<string, string> {
    return new Map((this.#db.prepare('SELECT finding, mark FROM marks').all() as { finding: string; mark: string }[]).map((row) => [row.finding, row.mark]));
  }

  close(): void {
    this.#db.close();
  }
}
