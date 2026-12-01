import type { Example } from '@codecity/correlator';
import { fileName, ms } from '../lib/format.ts';
import { FireMark } from './LabelTag.tsx';

type Span = Example['spans'][number];

/** Parents before children, with how deep each one is. */
function nested(spans: readonly Span[]): { span: Span; depth: number }[] {
  const ids = new Set(spans.map((span) => span.id));
  const children = new Map<string | null, Span[]>();
  for (const span of spans) {
    const parent = span.parent && ids.has(span.parent) ? span.parent : null;
    children.set(parent, [...(children.get(parent) ?? []), span]);
  }
  const out: { span: Span; depth: number }[] = [];
  const visit = (parent: string | null, depth: number): void => {
    for (const span of children.get(parent) ?? []) {
      out.push({ span, depth });
      visit(span.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export function Waterfall({ example, selected, onOpen }: { example: Example; selected: string | null; onOpen: (span: Span) => void }) {
  // A query below another query says the same thing twice.
  const byId = new Map(example.spans.map((span) => [span.id, span]));
  const nestedQuery = (span: Span): boolean => Boolean(span.building?.startsWith('table:') && span.parent && byId.get(span.parent)?.building?.startsWith('table:'));
  const rows = nested(example.spans).filter(({ span }) => span.origin !== 'unmapped' && !nestedQuery(span));
  const hidden = example.spans.length - rows.length;
  const end = Math.max(1, ...example.spans.map((span) => span.at + span.ms));
  return (
    <div className="sheet min-w-0">
      <ol>
        {rows.map(({ span, depth }) => (
          <li key={span.id} className="border-b border-line last:border-0">
            <button type="button" disabled={!span.building} className={`row-link grid w-full grid-cols-[minmax(0,1fr)_minmax(5rem,34%)_4.5rem] items-center gap-3 border-0 bg-transparent px-3 py-1.5 text-left text-sm ${span.building === selected ? 'bg-raised' : ''}`} onClick={() => onOpen(span)}>
              <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: Math.min(depth, 7) * 12 }}>
                {span.exception && <FireMark size={14} />}
                <span className="min-w-0 truncate">{span.building?.startsWith('table:') ? 'query' : (span.function ?? span.name)} {span.building && <span className="text-ink2">{fileName(span.building)}</span>}</span>
              </span>
              <span className="relative h-2.5"><span className={`absolute inset-y-0 min-w-[3px] ${span.origin === 'observed' ? 'bg-ink2' : 'border border-ink2'}`} style={{ left: `${(span.at / end) * 100}%`, width: `${(span.ms / end) * 100}%`, maxWidth: `${100 - (span.at / end) * 100}%` }} /></span>
              <span className="num text-right text-ink2">{ms(span.ms)}</span>
            </button>
            {span.exception && <p className="px-3 pb-2 text-sm [overflow-wrap:anywhere]" style={{ paddingLeft: 12 + Math.min(depth, 7) * 12 + 20 }}>{span.exception.type}: {span.exception.message}</p>}
          </li>
        ))}
      </ol>
      <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-3 py-2 text-xs text-ink2"><span className="flex items-center gap-2"><i className="inline-block h-2.5 w-5 bg-ink2" />observed</span><span className="flex items-center gap-2"><i className="inline-block h-2.5 w-5 border border-ink2" />inferred from a route or table</span>{hidden > 0 && <span>{hidden} steps are not drawn: they could not be placed in code, or repeat a query above them</span>}</p>
    </div>
  );
}
