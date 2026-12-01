import { useEffect, useRef } from 'react';

const TOKEN = /(\/\/.*$|\/\*.*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(import|export|from|const|let|return|if|else|for|of|in|while|await|async|function|new|throw|try|catch|finally|class|interface|type|extends|implements|null|undefined|true|false|switch|case|break)\b/g;

/** Weight and tone only. Code never borrows a status color. */
export function CodeText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(TOKEN)) {
    if (match.index > at) parts.push(text.slice(at, match.index));
    parts.push(<span key={match.index} className={match[1] ? 'cm' : match[2] ? 'st' : 'kw'}>{match[0]}</span>);
    at = match.index + match[0].length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

export function Code({ text, from = 1, to, mark, height = '26rem', label }: { text: string; from?: number; to?: number; mark?: readonly number[]; height?: string; label: string }) {
  const lines = text.replace(/\n$/, '').split('\n').slice(from - 1, to);
  const holder = useRef<HTMLDivElement>(null);
  const first = mark?.[0];
  useEffect(() => {
    const box = holder.current;
    const line = first === undefined ? null : box?.querySelector<HTMLElement>(`[data-line="${first}"]`);
    if (box && line) box.scrollTop = Math.max(0, line.offsetTop - box.clientHeight / 3);
  }, [first, text]);
  return (
    <div ref={holder} tabIndex={0} role="region" aria-label={label} className="relative overflow-auto bg-ground py-2 font-mono text-[0.84rem] leading-[1.6]" style={{ maxHeight: height }}>
      <div className="w-max min-w-full">
        {lines.map((line, i) => (
          <div key={i} data-line={from + i} className={`code-line ${mark?.includes(from + i) ? 'marked' : ''}`}>
            <span>{from + i}</span>
            <span className="pr-4"><CodeText text={line || ' '} /></span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A change, with signs as well as tints. */
export function Patch({ patch, limit, wrap = false, label }: { patch: string; label: string; limit?: number; wrap?: boolean }) {
  const all = patch.replace(/\n$/, '').split('\n').filter((line) => limit === undefined || !line.startsWith('@@'));
  const lines = limit === undefined ? all : all.slice(0, limit);
  return (
    <div tabIndex={0} role="region" aria-label={label} className="overflow-x-auto bg-ground py-2 font-mono text-[0.84rem] leading-[1.6]">
      <div className={wrap ? '' : 'w-max min-w-full'}>
        {lines.map((line, i) => (
          <div key={i} className={`grid pr-4 ${wrap ? 'grid-cols-[1.8rem_minmax(0,1fr)] whitespace-pre-wrap [overflow-wrap:anywhere]' : 'grid-cols-[1.8rem_auto] whitespace-pre'} ${line.startsWith('@@') ? 'text-ink3' : line.startsWith('-') ? 'text-ink2' : 'bg-[color-mix(in_oklab,var(--plan)_14%,transparent)]'}`}>
            <span className="select-none text-center text-ink2">{line.startsWith('@@') ? '' : line[0]}</span>
            <span className={line.startsWith('-') ? 'line-through decoration-ink3' : ''}><CodeText text={line.startsWith('@@') ? line : wrap ? line.slice(1).trimStart() : line.slice(1)} /></span>
          </div>
        ))}
        {all.length > lines.length && <p className="pl-[1.8rem] text-ink2">{all.length - lines.length} more lines</p>}
      </div>
    </div>
  );
}
