import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { Report, RiskItem } from '@codecity/api';
import { CityStage } from '../city/CityStage.tsx';
import { day, fileName, folder, plural, short } from '../lib/format.ts';
import { Gate } from '../ui/Gate.tsx';
import { Legend } from '../ui/Legend.tsx';
import { useTheme } from '../ui/theme-context.ts';

export default function Risks() {
  return <Gate>{(report) => <View key={report.id} report={report} />}</Gate>;
}

const NAMES: Record<string, string> = { churn: 'Changes', fixes: 'Past fixes', complexity: 'Complexity', uncovered: 'No test ran it', owners: 'Many owners' };

function Parts({ risk }: { risk: RiskItem }) {
  return (
    <ul className="grid gap-2" aria-label="Parts of the score">
      {risk.parts.map((part) => (
        <li key={part.key} className="grid gap-x-4 text-sm sm:grid-cols-[8rem_minmax(5rem,12rem)_minmax(0,1fr)] sm:items-center">
          <span>{NAMES[part.key]} <span className="text-ink2">× {part.weight}</span></span>
          {part.rank === null ? <span className="hatch h-2.5 border border-line" /> : <span className="h-2.5 bg-[color-mix(in_oklab,var(--ink)_12%,transparent)]"><span className="block h-full bg-ink2" style={{ width: `${Math.max(1, part.rank * 100)}%` }} /></span>}
          <span className="text-ink2">{part.text}{part.rank === null ? '' : `, higher than ${Math.round(part.rank * 100)}% of files`}</span>
        </li>
      ))}
    </ul>
  );
}

function View({ report }: { report: Report }) {
  const theme = useTheme();
  const top = report.risks.slice(0, 5);
  const [open, setOpen] = useState(top[0]?.id ?? '');
  const [showCity, setShowCity] = useState(false);
  const focus = useMemo(() => new Set(top.map((risk) => risk.id)), [report]);
  const moment = useMemo(() => ({ requests: new Map<string, number>(), failed: new Map<string, number>(), burning: new Set<string>(), total: 0, totalFailed: 0 }), []);
  const frame = useMemo(() => [...focus], [focus]);
  if (top.length === 0) return <div className="page pt-7"><h1 className="text-2xl">Nothing could be scored in this repository.</h1></div>;
  return (
    <div className="page grid gap-8 pt-7">
      <header className="grid gap-3">
        <h1 className="max-w-[30ch] text-2xl leading-[1.12]">{fileName(top[0]!.id)} is the riskiest file, with a score of {top[0]!.score}.</h1>
        <p className="max-w-[70ch] text-ink2">{top[0]!.why} {report.coverageMeasured ? '' : 'Test coverage was not measured, so every score has a range.'}</p>
        <p className="border-l-2 border-ink pl-4 font-semibold">Review {top[0]!.functions[0]?.name ?? fileName(top[0]!.id)} first{top[0]!.functions[0] ? `, its most complex function, at line ${top[0]!.functions[0].line}` : ''}.</p>
      </header>
      <h2 className="sr-only">The five riskiest files</h2>
      <ol className="grid">
        {top.map((risk, i) => (
          <li key={risk.id} className="border-t border-line">
            <button type="button" aria-expanded={open === risk.id} className="row-link grid w-full grid-cols-[1.8rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-0 bg-transparent py-3 text-left sm:grid-cols-[1.8rem_minmax(0,18rem)_minmax(0,1fr)_auto]" onClick={() => setOpen(open === risk.id ? '' : risk.id)}>
              <span className="num text-ink2">{i + 1}</span>
              <span className="min-w-0"><span className="font-semibold">{fileName(risk.id)}</span> <span className="text-sm text-ink2 [overflow-wrap:anywhere]">{folder(risk.id)}</span></span>
              <span className="text-sm text-ink2 max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-2">{risk.why}</span>
              <span className="num text-right"><span className="text-lg font-semibold">{risk.score}</span><br /><span className="text-xs text-ink2">{risk.range[0] === risk.range[1] ? 'all parts measured' : `could be ${risk.range[0]} to ${risk.range[1]}`}</span></span>
            </button>
            {open === risk.id && (
              <div className="grid gap-5 pb-6 sm:pl-[2.8rem]">
                <Parts risk={risk} />
                <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
                  <div className="grid content-start gap-1 text-sm"><h3 className="font-semibold">Most complex functions</h3>{risk.functions.map((item) => <span key={item.name + item.line}><code>{item.name}</code> <span className="text-ink2">line {item.line}, {plural(item.complexity, 'path')}</span></span>)}</div>
                  <div className="grid content-start gap-1 text-sm"><h3 className="font-semibold">Latest changes</h3>{risk.recent.slice(0, 5).map((item) => <span key={item.hash}><code>{short(item.hash)}</code> {item.subject} <span className="text-ink2">{item.author}, {day(item.date)}{item.isFix ? ', a fix' : ''}</span></span>)}</div>
                </div>
                <Link className="justify-self-start" to={`/i/${report.id}/city?building=${encodeURIComponent(risk.id)}`}>Read it in the city</Link>
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="max-w-[74ch] text-sm text-ink2">A ranking is easiest to read as a list, so this page opens as one. The score says where files stand against each other in this repository. Whether it finds future bugs better than simpler rules is measured on the <Link to="/evaluation">evaluation page</Link>.</p>
      <section className="grid gap-4">
        <button type="button" className="btn justify-self-start" aria-expanded={showCity} onClick={() => setShowCity(!showCity)}>{showCity ? 'Hide the city' : 'Show these five in the city'}</button>
        {showCity && <><div className="h-[28rem] border border-line"><CityStage report={report} theme={theme} moment={moment} focus={focus} frame={frame} label="The five riskiest files." /></div><Legend /></>}
      </section>
      <details>
        <summary className="cursor-pointer font-semibold">All {report.risks.length} scored files</summary>
        <div className="scroll-x mt-3"><table className="num w-full text-sm"><thead><tr className="text-left text-ink2"><th className="border-b border-line py-2 font-medium">Score</th><th className="border-b border-line font-medium">Could be</th><th className="border-b border-line font-medium">File</th></tr></thead><tbody>{report.risks.map((risk) => <tr key={risk.id}><td className="border-b border-line py-1.5">{risk.score}</td><td className="border-b border-line">{risk.range[0]} to {risk.range[1]}</td><td className="border-b border-line">{risk.id}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
