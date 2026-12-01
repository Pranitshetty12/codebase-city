import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useReport } from '../lib/api.ts';
import type { Summary } from '../lib/api.ts';

interface Entry {
  kind: string;
  text: string;
  to: string;
}

export function Palette({ open, onClose, reports, id }: { open: boolean; onClose: () => void; reports: readonly Summary[]; id: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const navigate = useNavigate();
  const report = useReport(open && id ? id : (reports[0]?.id ?? ''));
  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open && !box.open) {
      setQuery('');
      setAt(0);
      box.showModal();
      input.current?.focus();
    } else if (!open && box.open) box.close();
  }, [open]);
  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    if (id) for (const [path, name] of [['', 'Findings'], ['/city', 'City'], ['/risk', 'Riskiest code'], ['/merge', 'Merge check'], ['/requests', 'Follow a request']] as const) list.push({ kind: 'Go to', text: name, to: `/i/${id}${path}` });
    list.push({ kind: 'Go to', text: 'Evaluation', to: '/evaluation' }, { kind: 'Go to', text: 'Start page', to: '/' });
    for (const item of reports) list.push({ kind: 'Incident', text: item.title, to: `/i/${item.id}` });
    if (report.state === 'ready' && id) {
      for (const finding of report.data.findings) list.push({ kind: 'Finding', text: finding.sentence, to: `/i/${id}/finding/${finding.id}` });
      for (const building of report.data.buildings) list.push({ kind: 'File', text: building.path, to: `/i/${id}/city?building=${encodeURIComponent(building.id)}` });
      for (const request of report.data.requests) list.push({ kind: 'Request', text: request.route, to: `/i/${id}/requests?route=${encodeURIComponent(request.route)}` });
    }
    return list;
  }, [id, reports, report]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter((entry) => words.every((word) => `${entry.kind} ${entry.text}`.toLowerCase().includes(word))).slice(0, 40);
  const go = (entry: Entry | undefined): void => {
    if (!entry) return;
    onClose();
    void navigate(entry.to);
  };
  return (
    <dialog ref={dialog} onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} aria-label="Search" className="m-auto mt-[12vh] w-[min(40rem,calc(100vw-2rem))] border border-line bg-panel p-0 text-ink backdrop:bg-black/50">
      <input
        ref={input} value={query} placeholder="Find a file, request, finding or page" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={found[at] ? `palette-${at}` : undefined}
        className="w-full border-0 border-b border-line bg-transparent px-5 py-4 text-lg outline-none placeholder:text-ink3"
        onChange={(event) => { setQuery(event.target.value); setAt(0); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setAt((old) => Math.max(0, Math.min(found.length - 1, old + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter') go(found[at]);
        }}
      />
      <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto py-2">
        {found.map((entry, i) => (
          <li key={`${entry.kind}${entry.to}`} id={`palette-${i}`} role="option" aria-selected={i === at} ref={(item) => { if (i === at) item?.scrollIntoView({ block: 'nearest' }); }} className={`grid cursor-pointer grid-cols-[5.5rem_minmax(0,1fr)] gap-3 px-5 py-2 text-sm ${i === at ? 'bg-raised' : ''}`} onPointerMove={() => setAt(i)} onClick={() => go(entry)}>
            <span className="text-ink2">{entry.kind}</span>
            <span className="truncate">{entry.text}</span>
          </li>
        ))}
        {found.length === 0 && <li className="px-5 py-3 text-ink2">Nothing matches. Try part of a file name.</li>}
      </ul>
    </dialog>
  );
}
