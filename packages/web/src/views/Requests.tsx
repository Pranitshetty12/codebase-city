import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Report } from '@codecity/api';
import { CityStage } from '../city/CityStage.tsx';
import { fileName, ms, plural } from '../lib/format.ts';
import { momentAt, pathOf } from '../lib/moment.ts';
import { Gate } from '../ui/Gate.tsx';
import { FireMark } from '../ui/LabelTag.tsx';
import { Empty } from '../ui/states.tsx';
import { useTheme } from '../ui/theme-context.ts';

export default function Requests() {
  return <Gate>{(report) => <View key={report.id} report={report} />}</Gate>;
}

function View({ report }: { report: Report }) {
  const theme = useTheme();
  const [params, setParams] = useSearchParams();
  const first = report.findings[0]?.routes[0]?.route;
  const wanted = params.get('route') ?? first ?? report.requests[0]?.route;
  const request = report.requests.find((item) => item.route === wanted) ?? report.requests[0];
  const [which, setWhich] = useState<'failing' | 'passing'>('failing');
  const [at, setAt] = useState(0);
  const example = request ? (which === 'failing' ? (request.failing ?? request.passing) : (request.passing ?? request.failing)) : null;
  const observed = useMemo(() => (example ? pathOf(example.spans) : []), [example]);
  const steps = useMemo(() => {
    if (!request || !example) return (request?.inferred ?? []).map((step) => ({ id: step.building, text: step.reason, place: `${step.file}:${step.line}`, seen: false, failed: false, confidence: step.confidence as string }));
    const seen = new Set<string>();
    return observed.filter((id) => !seen.has(id) && Boolean(seen.add(id))).map((id) => {
      const spans = example.spans.filter((span) => span.building === id);
      const names = id.startsWith('table:') ? plural(spans.length, 'query', 'queries') : [...new Set(spans.map((span) => span.function ?? span.name))].slice(0, 3).join(', ');
      return { id, text: names, place: ms(Math.max(...spans.map((span) => span.ms))), seen: spans.some((span) => span.origin === 'observed'), failed: spans.some((span) => span.exception !== null), confidence: '' };
    });
  }, [request, example, observed]);
  const alsoPossible = request && example ? request.inferred.filter((step) => !observed.includes(step.building)) : [];
  const focus = useMemo(() => new Set(steps.map((step) => step.id)), [steps]);
  const frame = useMemo(() => [...focus], [focus]);
  // The line joins buildings. Tables hang off the step above them and would only tangle it.
  const route = useMemo(() => steps.slice(0, at === 0 ? undefined : at).map((step) => step.id).filter((id) => !id.startsWith('table:')), [steps, at]);
  const moment = useMemo(() => {
    const all = momentAt(report, null);
    const failed = steps.filter((step) => step.failed).map((step) => step.id);
    return { ...all, requests: new Map(steps.map((step) => [step.id, request?.requests ?? 0])), burning: new Set(failed.filter((id) => all.burning.has(id))) };
  }, [report, steps, request]);
  if (!request) return <div className="page pt-7"><Empty title="No request was recorded">No route was found in the code and no trace was received.</Empty></div>;
  const tables = steps.filter((step) => step.id.startsWith('table:')).length;
  return (
    <div className="page grid gap-6 pt-7">
      <header className="grid gap-4">
        <label className="flex flex-wrap items-center gap-3 text-sm"><span className="text-ink2">Request</span>
          <select className="field w-full max-w-xl" value={request.route} onChange={(event) => { setParams({ route: event.target.value }); setAt(0); }}>{report.requests.map((item) => <option key={item.route} value={item.route}>{item.route} ({item.requests === 0 ? 'no signal' : item.requests})</option>)}</select>
        </label>
        <h1 className="max-w-[34ch] text-2xl leading-[1.12] [overflow-wrap:anywhere]">{example ? `${request.route} runs through ${plural(steps.length - tables, 'building')} and ${plural(tables, 'table')}.` : steps.length > 0 ? `${request.route} was never seen. The code says it can reach ${plural(steps.length, 'place')}.` : `Nothing is known about where ${request.route} goes.`}</h1>
        <p className="max-w-[70ch] text-ink2">{example ? `From one real request that answered ${example.status} in ${ms(example.ms)}. ${request.failed} of ${plural(request.requests, 'request')} on this route failed.` : 'No signal in this recording. Everything below is inferred from the code and has not been observed.'}</p>
        {request.failing && request.passing && (
          <div className="segment justify-self-start" role="group" aria-label="Which request"><button type="button" aria-pressed={which === 'failing'} onClick={() => { setWhich('failing'); setAt(0); }}>One that failed</button><button type="button" aria-pressed={which === 'passing'} onClick={() => { setWhich('passing'); setAt(0); }}>One that worked</button></div>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <ol className="grid content-start">
          {steps.map((step, i) => (
            <li key={step.id}>
              <button type="button" aria-pressed={at === i + 1} className="row-link grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-2 border-0 border-t border-line bg-transparent py-2 text-left aria-pressed:bg-raised" onClick={() => setAt(at === i + 1 ? 0 : i + 1)}>
                <span className={`num grid h-6 w-6 place-items-center text-sm ${step.seen || !example ? 'bg-ink text-ground' : 'border border-ink2'}`}>{i + 1}</span>
                <span className="min-w-0"><span className="flex items-center gap-1.5 font-semibold">{step.failed && <FireMark size={15} />}{step.id.startsWith('table:') ? `Table ${fileName(step.id)}` : step.id.split('/').slice(-2).join('/')}</span><span className="block text-sm text-ink2 [overflow-wrap:anywhere]">{step.text}</span></span>
                <span className="num text-sm text-ink2">{step.place}</span>
              </button>
            </li>
          ))}
          <li className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-xs text-ink2"><span className="flex items-center gap-2"><i className="inline-block h-3 w-3 bg-ink" />observed</span><span className="flex items-center gap-2"><i className="inline-block h-3 w-3 border border-ink2" />inferred from a route or table</span></li>
          {alsoPossible.length > 0 && <li className="pt-4 text-sm text-ink2">The code can also reach {alsoPossible.slice(0, 8).map((step) => fileName(step.building)).join(', ')}. This request did not show it.</li>}
        </ol>
        <div className="grid content-start gap-3 lg:sticky lg:top-28">
          <div className="h-[34rem] border border-line max-sm:h-[22rem]"><CityStage report={report} theme={theme} moment={moment} focus={focus} route={route} frame={frame} cracks={false} selected={at > 0 ? (steps[at - 1]?.id ?? null) : null} onPick={(id) => setAt(id === null ? 0 : steps.findIndex((step) => step.id === id) + 1)} label="The path of the request." /></div>
          <p className="text-sm text-ink2">The line follows the buildings in order. Tables are the low blocks beside it. <Link to={`/i/${report.id}/city`}>See the whole city</Link></p>
        </div>
      </div>
    </div>
  );
}
