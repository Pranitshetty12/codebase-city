import { useLoad } from '../lib/api.ts';
import { Loading, Problem } from '../ui/states.tsx';

interface Table {
  title: string;
  note: string;
  columns: string[];
  rows: (string | number)[][];
}

interface EvaluationData {
  headline: string;
  summary: string[];
  tables: Table[];
  limits: string[];
  generatedAt: string;
}

export default function Evaluation() {
  const data = useLoad<EvaluationData>('/api/evaluation');
  if (data.state === 'loading') return <Loading text="Reading the evaluation" />;
  if (data.state === 'error') return <Problem title="The evaluation has not been run yet" detail="Not measured yet. Nothing is claimed until the held-out incidents have been run once." />;
  const { headline, summary, tables, limits } = data.data;
  return (
    <div className="page grid gap-10 pt-7">
      <header className="grid gap-3">
        <h1 className="max-w-[34ch] text-2xl leading-[1.12]">{headline}</h1>
        {summary.map((text) => <p key={text} className="max-w-[74ch] text-ink2">{text}</p>)}
      </header>
      {tables.map((table) => (
        <section key={table.title} className="grid gap-3">
          <h2 className="text-lg">{table.title}</h2>
          <p className="max-w-[74ch] text-ink2">{table.note}</p>
          <div className="scroll-x" tabIndex={0} role="region" aria-label={table.title}>
            <table className="num w-full min-w-[36rem] text-sm">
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
