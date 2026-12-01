import { useLoad } from '../lib/api.ts';
import { Loading, Problem } from '../ui/states.tsx';

interface Table {
  title: string;
  note: string;
  columns: string[];
  rows: (string | number)[][];
}

interface Chart {
  title: string;
  note: string;
  axis: string;
  from: number;
  to: number;
  percent: boolean;
  groups: { name: string; rows: { name: string; value: number; low: number; high: number; text: string; own: boolean }[] }[];
}

interface EvaluationData {
  headline: string;
  summary: string[];
  charts: Chart[];
  tables: Table[];
  limits: string[];
  generatedAt: string;
}

/** A dot for the measured value and a line for its interval. The value is also written out. */
function Intervals({ chart }: { chart: Chart }) {
  const x = (value: number): number => Math.max(0, Math.min(100, ((value - chart.from) / (chart.to - chart.from)) * 100));
  const ticks = chart.percent ? [0, 0.25, 0.5, 0.75, 1] : [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
  const write = (value: number): string => (chart.percent ? `${Math.round(value * 100)}%` : value.toFixed(1));
  return (
    <figure className="m-0 grid content-start gap-3">
      <figcaption className="grid gap-1"><h2 className="text-lg">{chart.title}</h2><p className="text-sm text-ink2">{chart.note}</p></figcaption>
      <div className="grid gap-5">
        {chart.groups.map((group) => (
          <div key={group.name} className="grid gap-1">
            {group.name && <h3 className="text-sm font-semibold">{group.name}</h3>}
            {group.rows.map((row) => (
              <div key={row.name} className="grid grid-cols-[7.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm" title={`${row.name}: ${row.text}, 95% interval ${write(row.low)} to ${write(row.high)}`}>
                <span className={row.own ? 'font-semibold' : 'text-ink2'}>{row.name}</span>
                <span className="relative h-6 border-x border-line">
                  {ticks.map((tick) => <i key={tick} className="absolute inset-y-0 border-l border-line opacity-60" style={{ left: `${x(tick)}%` }} />)}
                  <i className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${row.own ? 'bg-ink' : 'bg-ink3'}`} style={{ left: `${x(row.low)}%`, width: `${x(row.high) - x(row.low)}%` }} />
                  <i className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 border-2 border-ground ${row.own ? 'h-4 w-4 bg-ink' : 'h-3.5 w-3.5 rounded-full bg-ink3'}`} style={{ left: `${x(row.value)}%` }} />
                </span>
                <span className="num text-right">{row.text}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)_4.5rem] gap-3 text-xs text-ink2"><span>{chart.axis}</span><span className="num relative h-4">{ticks.map((tick) => <i key={tick} className="absolute -translate-x-1/2 not-italic" style={{ left: `${x(tick)}%` }}>{write(tick)}</i>)}</span></div>
    </figure>
  );
}

export default function Evaluation() {
  const data = useLoad<EvaluationData>('/api/evaluation');
  if (data.state === 'loading') return <Loading text="Reading the evaluation" />;
  if (data.state === 'error') return <Problem title="The evaluation has not been run yet" detail="Not measured yet. Nothing is claimed until the held-out incidents have been run once." />;
  const { headline, summary, charts, tables, limits } = data.data;
  return (
    <div className="page grid gap-10 pt-7">
      <header className="grid gap-3">
        <h1 className="max-w-[34ch] text-2xl leading-[1.12]">{headline}</h1>
        {summary.map((text) => <p key={text} className="max-w-[74ch] text-ink2">{text}</p>)}
      </header>
      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">{charts.map((chart) => <Intervals key={chart.title} chart={chart} />)}</div>
      {tables.map((table) => (
        <section key={table.title} className="grid gap-3">
          <h2 className="text-lg">{table.title}</h2>
          <p className="max-w-[74ch] text-ink2">{table.note}</p>
          <div className="scroll-x" tabIndex={0} role="region" aria-label={table.title}>
            <table className="num w-full min-w-[60rem] text-sm">
              <thead><tr className="text-left text-ink2">{table.columns.map((name) => <th key={name} className="border-b border-line py-2 pr-6 font-medium">{name}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, i) => <tr key={i}>{row.map((cell, k) => <td key={k} className={`border-b border-line py-2 pr-6 ${k === 0 ? 'font-medium' : ''}`}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}
      <section className="grid gap-3">
        <h2 className="text-lg">What this does not show</h2>
        <ul className="grid max-w-[74ch] list-disc gap-1.5 pl-5 text-ink2">{limits.map((text) => <li key={text}>{text}</li>)}</ul>
      </section>
    </div>
  );
}
