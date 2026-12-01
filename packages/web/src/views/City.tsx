import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import type { Report } from '@codecity/api';
import { CityStage } from '../city/CityStage.tsx';
import type { StageHandle } from '../city/CityStage.tsx';
import { MiniMap } from '../city/MiniMap.tsx';
import { cityData } from '../city/model.ts';
import { clockSeconds, day, fileName, plural, short } from '../lib/format.ts';
import { focusOf, momentAt, chainOf } from '../lib/moment.ts';
import { reducedMotion } from '../lib/theme.ts';
import { Code } from '../ui/Code.tsx';
import { Gate } from '../ui/Gate.tsx';
import { FireMark } from '../ui/LabelTag.tsx';
import { Legend } from '../ui/Legend.tsx';
import { useTheme } from '../ui/theme-context.ts';
import { Timeline } from '../ui/Timeline.tsx';

type View = 'model' | 'plan' | 'list';

export default function City() {
  return <Gate>{(report) => <Explorer key={report.id} report={report} />}</Gate>;
}

const KINDS = [['server', 'Server'], ['web', 'Web'], ['test', 'Tests'], ['schema', 'Schema']] as const;

function Explorer({ report }: { report: Report }) {
  const theme = useTheme();
  const [params, setParams] = useSearchParams();
  const selected = params.get('building');
  const view: View = (params.get('view') as View | null) ?? 'model';
  const finding = report.findings[0] ?? null;
  const [all, setAll] = useState(finding === null || selected !== null);
  const [time, setTime] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [commit, setCommit] = useState<number | null>(null);
  const [kinds, setKinds] = useState<ReadonlySet<string>>(new Set());
  const [mode, setMode] = useState<'incident' | 'commits'>('incident');
  const stage = useRef<StageHandle>(null);
  const last = useRef(0);

  const set = useCallback((changes: Record<string, string | null>) => {
    setParams((old) => {
      const next = new URLSearchParams(old);
      for (const [key, value] of Object.entries(changes)) value === null ? next.delete(key) : next.set(key, value);
      return next;
    }, { replace: true });
  }, [setParams]);

  const base = useMemo(() => focusOf(report, finding), [report, finding]);
  const focus = useMemo(() => {
    if (kinds.size > 0) return new Set([...report.buildings.filter((building) => kinds.has(building.kind)).map((building) => building.id), ...(kinds.has('schema') ? report.tables.map((table) => table.id) : [])]);
    return all ? null : base;
  }, [all, base, kinds, report]);
  const route = useMemo(() => (!all && finding && kinds.size === 0 ? chainOf(finding) : []), [all, finding, kinds]);
  const bucket = time === null ? null : Math.floor((time - report.from) / report.traffic.bucketMs);
  const moment = useMemo(() => (commit !== null ? { requests: new Map(), failed: new Map(), burning: new Set<string>(), total: 0, totalFailed: 0 } : momentAt(report, bucket === null ? null : report.from + (bucket + 0.5) * report.traffic.bucketMs)), [report, bucket, commit]);
  const sizes = useMemo(() => {
    if (commit === null) return undefined;
    const lines = new Map<string, number>();
    for (const step of report.history.slice(0, commit + 1)) for (const [path, value] of Object.entries(step.files)) value === null ? lines.delete(path) : lines.set(path, value);
    return lines;
  }, [report, commit]);
  const frame = useMemo(() => (selected ? [selected] : focus === null ? null : [...focus]), [selected, focus]);

  const onTick = useCallback((now: number) => {
    if (performance.now() - last.current < 250 && now < report.to) return;
    last.current = performance.now();
    if (now >= report.to) setPlaying(false);
    setTime(Math.min(report.to, now));
  }, [report.to]);
  const play = (): void => {
    if (reducedMotion()) return;
    if (!playing && (time === null || time >= report.to - 500)) setTime(report.from);
    setPlaying(!playing);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey) return;
      if (event.key === 'e') setAll((old) => !old);
      if (event.key === 'p') set({ view: view === 'plan' ? null : 'plan' });
      if (event.key === 'l') set({ view: view === 'list' ? null : 'list' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [set, view]);

  const step = commit === null ? null : report.history[commit];
  const burning = [...moment.burning];
  return (
    <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-[96rem] gap-3 px-[clamp(1rem,3vw,2.5rem)] pb-8 pt-4">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="grid gap-0.5">
          <h1 className="text-lg">{step ? `On ${day(step.date)}, after "${step.subject}", there were ${plural(sizes?.size ?? 0, 'file')}` : burning.length > 0 ? `${burning.map(fileName).join(' and ')} ${burning.length === 1 ? 'is' : 'are'} burning${time === null ? ' in this recording' : ` at ${clockSeconds(time)}`}` : time === null ? `No fire in this recording of ${plural(moment.total, 'request')}` : `No fire at ${clockSeconds(time)}`}</h1>
          <p className="text-sm text-ink2">{step ? `Commit ${short(step.hash)} by ${step.author}. Traffic is not shown: it was recorded on the newest versions only.` : `${all && kinds.size === 0 ? plural(report.buildings.length, 'file') : plural(focus?.size ?? 0, 'building')} drawn in full. Dark means no signal, which is not proof that it works.`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="segment" role="group" aria-label="View">
            {(['model', 'plan', 'list'] as const).map((name) => <button key={name} type="button" aria-pressed={view === name} onClick={() => set({ view: name === 'model' ? null : name })}>{name === 'model' ? 'Model' : name === 'plan' ? 'Plan' : 'List'}</button>)}
          </div>
          {finding && (
            <div className="segment" role="group" aria-label="How much to show">
              <button type="button" aria-pressed={!all && kinds.size === 0} onClick={() => { setKinds(new Set()); setAll(false); set({ building: null }); }}>Only what matters</button>
              <button type="button" aria-pressed={all && kinds.size === 0} onClick={() => { setKinds(new Set()); setAll(true); set({ building: null }); }}>Everything</button>
            </div>
          )}
          <div className="flex gap-1" role="group" aria-label="Show only">
            {KINDS.map(([kind, name]) => <button key={kind} type="button" className="btn" aria-pressed={kinds.has(kind)} onClick={() => setKinds((old) => { const next = new Set(old); next.has(kind) ? next.delete(kind) : next.add(kind); return next; })}>{name}</button>)}
          </div>
        </div>
      </header>
      <div className={`relative grid grid-cols-[minmax(0,1fr)] gap-3 ${selected && view !== 'list' ? 'lg:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}>
        <div className="relative min-w-0 h-[calc(100dvh-21rem)] min-h-[22rem] border border-line max-sm:h-[58vh]">
          {view === 'list' ? <ListView report={report} sizes={sizes} moment={moment} onPick={(id) => set({ building: id, view: null })} /> : (
            <>
              <CityStage ref={stage} report={report} theme={theme} moment={moment} focus={focus} flat={view === 'plan'} selected={selected} route={route} frame={frame} {...(sizes ? { sizes } : {})} playing={playing} time={time ?? report.from} speed={4} onTime={onTick} onPick={(id) => set({ building: id })} label={view === 'plan' ? 'A plan of the code from above.' : 'A model of the code.'} />
              <div className="absolute bottom-3 left-3 max-lg:hidden"><MiniMap data={cityData(report)} burning={moment.burning} stage={stage} /></div>
              <div className="absolute right-3 top-3 grid gap-1">
                <button type="button" className="btn !px-3" aria-label="Closer" onClick={() => stage.current?.scene()?.zoom(0.75)}>+</button>
                <button type="button" className="btn !px-3" aria-label="Further" onClick={() => stage.current?.scene()?.zoom(1.33)}>−</button>
                <button type="button" className="btn !px-3" aria-label="Show everything in view" onClick={() => stage.current?.flyTo(frame)}>⌂</button>
              </div>
            </>
          )}
        </div>
        <AnimatePresence initial={false}>
          {selected && view !== 'list' && (
            <motion.aside key={selected} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} aria-label="The selected building" className="sheet min-w-0 overflow-y-auto lg:h-[calc(100dvh-21rem)] lg:min-h-[22rem]">
              <Building report={report} id={selected} onClose={() => set({ building: null })} />
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
      <Legend flat={view === 'plan'} />
      <section className="sheet grid gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="segment" role="group" aria-label="Travel through">
            <button type="button" aria-pressed={mode === 'incident'} onClick={() => { setMode('incident'); setCommit(null); }}>This incident</button>
            <button type="button" aria-pressed={mode === 'commits'} onClick={() => { setMode('commits'); setPlaying(false); setTime(null); setCommit(report.history.length - 1); }}>All commits</button>
          </div>
          {mode === 'incident' && <button type="button" className="btn" onClick={play} title={reducedMotion() ? 'Moving requests are off because this device asks for reduced motion' : undefined}>{playing ? 'Pause' : 'Play the requests'}</button>}
          {mode === 'incident' && time !== null && <button type="button" className="btn" onClick={() => { setPlaying(false); setTime(null); }}>Whole recording</button>}
        </div>
        {mode === 'incident' ? <Timeline report={report} finding={finding} time={time} onTime={(now) => { setPlaying(false); setTime(now); }} compact /> : (
          <label className="grid gap-1 text-sm">
            <span className="text-ink2">Commit {(commit ?? 0) + 1} of {report.history.length}. Buildings keep their places as the code grows.</span>
            <input type="range" min={0} max={report.history.length - 1} value={commit ?? 0} aria-valuetext={step?.subject} onChange={(event) => setCommit(Number(event.target.value))} className="w-full accent-[var(--ink)]" />
          </label>
        )}
      </section>
    </div>
  );
}

function Building({ report, id, onClose }: { report: Report; id: string; onClose: () => void }) {
  const building = report.buildings.find((item) => item.id === id);
  const table = report.tables.find((item) => item.id === id);
  const traffic = report.traffic.buildings.find((item) => item.path === id);
  const risk = report.risks.find((item) => item.id === id);
  const finding = report.findings.find((item) => item.buildings.includes(id));
  const [open, setOpen] = useState<{ line: number; end: number } | null>(null);
  const code = report.code[id];
  const links = report.edges.filter((edge) => edge.from !== edge.to && (edge.from === id || edge.to === id) && edge.kind !== 'imports').filter((edge, i, list) => list.findIndex((other) => other.from === edge.from && other.to === edge.to) === i);
  if (!building && !table) return <div className="grid gap-3 p-5"><p>This building is not in the newest version.</p><button type="button" className="btn" onClick={onClose}>Close</button></div>;
  const tall = Math.max(1, ...(building?.functions.map((item) => item.endLine - item.line + 1) ?? []));
  return (
    <div className="grid gap-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-lg [overflow-wrap:anywhere]">{table ? `Table ${table.name}` : fileName(id)}</h2><p className="text-sm text-ink2 [overflow-wrap:anywhere]">{table ? `${table.file}:${table.line}` : building!.district}</p></div>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
      {finding && <p className="flex items-start gap-2"><FireMark size={18} /><span>{finding.sentence} <Link to={`/i/${report.id}/finding/${finding.id}`}>See the evidence</Link></span></p>}
      {building?.unknown ? <p className="hatch border border-line p-3"><span className="bg-panel px-1">Unknown: {building.unknown}. Nothing is claimed about it.</span></p> : (
        <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-ink2">Traffic</dt>
          <dd className="num m-0">{traffic && traffic.requests > 0 ? `${plural(traffic.requests, 'request')}${traffic.failed > 0 ? `, ${traffic.failed} failed` : ''}. Seen directly in ${traffic.observed}, inferred in ${traffic.inferred}` : 'No signal. That is not proof that it works'}</dd>
          {risk && <><dt className="text-ink2">Risk</dt><dd className="num m-0">{risk.score} of 100{risk.range[0] === risk.range[1] ? '' : `, could be ${risk.range[0]} to ${risk.range[1]}`}. {risk.why}</dd></>}
        </dl>
      )}
      {building && building.functions.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">Floors are functions. Taller means longer.</h3>
          <ol className="grid gap-px border border-line bg-line">
            {[...building.functions].sort((a, b) => b.line - a.line).map((item) => (
              <li key={`${item.name}${item.line}`}>
                <button type="button" aria-pressed={open?.line === item.line} className="row-link grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-0 bg-panel px-3 text-left text-sm aria-pressed:bg-raised" style={{ minHeight: 32 + ((item.endLine - item.line + 1) / tall) * 40 }} onClick={() => setOpen({ line: item.line, end: item.endLine })}>
                  <code className="truncate">{item.name}</code><span className="num text-ink2">{item.endLine - item.line + 1} lines, {plural(item.complexity, 'path')}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {code !== undefined && open && <Code text={code} from={open.line} to={open.end} height="20rem" label="Code of the function" />}
      {code !== undefined && !open && <button type="button" className="btn justify-self-start" onClick={() => setOpen({ line: 1, end: 100_000 })}>Read the whole file</button>}
      {links.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">Connected to</h3>
          <ul className="grid gap-1.5 text-sm">
            {links.slice(0, 14).map((edge) => {
              const other = edge.from === id ? edge.to : edge.from;
              const reachable = other.startsWith('table:') || report.buildings.some((item) => item.id === other);
              return <li key={`${edge.from}${edge.to}${edge.kind}`} className="text-ink2">{reachable ? <Link to={`?building=${encodeURIComponent(other)}`}>{fileName(other)}</Link> : <span className="text-ink">{other.replace(/^(route|feature):/, '')}</span>} <span title={`${edge.file}:${edge.line}`}>{edge.reason}, line {edge.line}, {edge.confidence}</span></li>;
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function ListView({ report, moment, sizes, onPick }: { report: Report; moment: ReturnType<typeof momentAt>; sizes: ReadonlyMap<string, number> | undefined; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'state' | 'path' | 'requests' | 'risk' | 'lines'>('state');
  const risk = new Map(report.risks.map((item) => [item.id, item.score]));
  const rows = [
    ...report.buildings.map((item) => ({ id: item.id, path: item.path, unknown: item.unknown, lines: sizes ? (sizes.get(item.path) ?? 0) : item.lines, functions: item.functions.length })),
    ...report.tables.map((item) => ({ id: item.id, path: `Table ${item.name}`, unknown: null, lines: 0, functions: 0 })),
  ].filter((row) => row.path.toLowerCase().includes(query.toLowerCase()) && (!sizes || row.lines > 0)).map((row) => ({ ...row, requests: moment.requests.get(row.id) ?? 0, failed: moment.failed.get(row.id) ?? 0, burning: moment.burning.has(row.id), risk: risk.get(row.id) ?? null }));
  const rank = (row: (typeof rows)[number]): number => (row.burning ? 3 : row.unknown ? 1 : row.requests > 0 ? 2 : 0);
  rows.sort((a, b) => (sort === 'path' ? 0 : sort === 'requests' ? b.requests - a.requests : sort === 'risk' ? (b.risk ?? -1) - (a.risk ?? -1) : sort === 'lines' ? b.lines - a.lines : rank(b) - rank(a) || b.failed - a.failed || b.requests - a.requests) || (a.path < b.path ? -1 : 1));
  const heads = [['path', 'File'], ['state', 'State'], ['requests', 'Requests'], ['risk', 'Risk'], ['lines', 'Lines']] as const;
  return (
    <div className="flex h-full flex-col">
      <label className="flex items-center gap-3 border-b border-line p-3 text-sm"><span className="text-ink2">Find</span><input className="field w-full max-w-sm" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="part of a path" /><span className="num ml-auto whitespace-nowrap text-ink2">{plural(rows.length, 'row')}</span></label>
      <div className="min-h-0 flex-1 overflow-auto" tabIndex={0} role="region" aria-label="Every building as a list">
        <table className="num w-full min-w-[38rem] text-sm">
          <thead className="sticky top-0 bg-ground"><tr>{heads.map(([key, name]) => <th key={key} aria-sort={sort === key ? (key === 'path' ? 'ascending' : 'descending') : 'none'} className="border-b border-line p-0 text-left font-medium"><button type="button" className={`border-0 bg-transparent px-3 py-2 ${sort === key ? 'font-semibold underline' : 'text-ink2'}`} onClick={() => setSort(key)}>{name}</button></th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="row-link border-b border-line">
                <td className="px-3 py-1.5"><button type="button" className="border-0 bg-transparent p-0 text-left text-plan underline-offset-2 hover:underline [overflow-wrap:anywhere]" onClick={() => onPick(row.id)}>{row.path}</button></td>
                <td className="px-3 py-1.5">{row.burning ? <span className="flex items-center gap-1.5"><FireMark size={14} />Burning</span> : row.unknown ? 'Unknown' : row.requests > 0 ? 'Active' : 'No signal'}</td>
                <td className="px-3 py-1.5">{row.requests || ''}{row.failed > 0 ? ` (${row.failed} failed)` : ''}</td>
                <td className="px-3 py-1.5">{row.risk ?? (row.id.startsWith('table:') ? '' : 'not scored')}</td>
                <td className="px-3 py-1.5">{row.lines || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
