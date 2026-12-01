import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import type { FindingReport, Report } from '@codecity/api';
import { CityStage } from '../city/CityStage.tsx';
import { plural } from '../lib/format.ts';
import { focusOf, momentAt, chainOf } from '../lib/moment.ts';
import { Gate } from '../ui/Gate.tsx';
import { LabelTag } from '../ui/LabelTag.tsx';
import { Legend } from '../ui/Legend.tsx';
import { Picture } from '../ui/Picture.tsx';
import { Empty } from '../ui/states.tsx';
import { useTheme } from '../ui/theme-context.ts';
import { Timeline } from '../ui/Timeline.tsx';

export default function Findings() {
  return <Gate>{(report) => <View key={report.id} report={report} />}</Gate>;
}

function View({ report }: { report: Report }) {
  const finding = report.findings[0] ?? null;
  return (
    <div className="page grid gap-8 pt-7">
      {finding ? <Headline report={report} finding={finding} /> : <Quiet report={report} />}
      {finding && <Picture report={report.id} finding={finding} />}
      <Timeline report={report} finding={finding} time={null} />
      {report.findings.length > 1 && (
        <section className="grid gap-3">
          <h2 className="text-lg">Also found</h2>
          <ul className="grid gap-2">{report.findings.slice(1).map((item) => <li key={item.id}><Link to={`/i/${report.id}/finding/${item.id}`}>{item.sentence}</Link></li>)}</ul>
        </section>
      )}
      <CityPreview report={report} finding={finding} />
      <Noise report={report} />
      <Measured report={report} />
    </div>
  );
}

export function Headline({ report, finding, link = true }: { report: Report; finding: FindingReport; link?: boolean }) {
  return (
    <header className="grid gap-4">
      <h1 className="max-w-[40ch] text-2xl leading-[1.12]">{finding.sentence}</h1>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <LabelTag label={finding.label} />
        <p className="max-w-[62ch] text-ink2">{finding.labelReason}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-l-2 border-ink pl-4">
        <p className="font-semibold">{finding.action}</p>
        {link && <Link className="btn main" to={`/i/${report.id}/finding/${finding.id}`}>See the evidence</Link>}
      </div>
    </header>
  );
}

function Quiet({ report }: { report: Report }) {
  const noisy = report.noise[0];
  return (
    <header className="grid gap-4">
      <h1 className="max-w-[34ch] text-2xl leading-[1.12]">No fire was found in {plural(report.traffic.requests, 'recorded request')}.</h1>
      <p className="max-w-[68ch] text-ink2">
        {report.traffic.failed === 0 ? 'No request failed' : `${plural(report.traffic.failed, 'request')} failed, which is not above what is normal for that code`}. That is not proof that everything works: it covers only what was recorded.
        {noisy ? ` ${plural(report.noise.reduce((sum, item) => sum + item.requests, 0), 'request')} met an error that was handled, and still worked.` : ''}
      </p>
      <div className="border-l-2 border-ink pl-4"><p className="font-semibold">Nothing to fix from this recording. <Link to={`/i/${report.id}/risk`}>Look at the riskiest code</Link> instead.</p></div>
    </header>
  );
}

function CityPreview({ report, finding }: { report: Report; finding: FindingReport | null }) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const focus = useMemo(() => focusOf(report, finding), [report, finding]);
  const route = useMemo(() => (finding ? chainOf(finding) : []), [finding]);
  const moment = useMemo(() => momentAt(report, null), [report]);
  const frame = useMemo(() => (all || !finding ? null : [...focus]), [all, finding, focus]);
  const showAll = all || !finding;
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-lg">{finding ? 'Where it happens' : 'The city'}</h2>
          <p className="text-ink2">{showAll ? `All ${plural(report.buildings.length, 'file')} and ${plural(report.tables.length, 'table')}.` : `From the page a visitor is on, in ${plural(route.length, 'step')}, to the code that fails. The rest is flat.`}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {finding && (
            <div className="segment" role="group" aria-label="How much of the city to show">
              <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>Only what matters</button>
              <button type="button" aria-pressed={all} onClick={() => setAll(true)}>Everything</button>
            </div>
          )}
          <Link className="btn" to={`/i/${report.id}/city`}>Open the city</Link>
        </div>
      </div>
      <motion.div className="h-[min(62vh,36rem)] min-h-[22rem] border border-line">
        <CityStage report={report} theme={theme} moment={moment} focus={showAll ? null : focus} route={showAll ? [] : route} frame={frame} label="A model of the code." />
      </motion.div>
      <Legend />
    </section>
  );
}

function Noise({ report }: { report: Report }) {
  if (report.noise.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-lg">Errors that hurt nobody</h2>
      <p className="max-w-[68ch] text-ink2">These were recorded inside requests that still worked. They are listed so that nobody chases them.</p>
      <div className="scroll-x">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-ink2">{['Error', 'Where', 'Requests that still worked'].map((name) => <th key={name} className="border-b border-line py-2 pr-6 font-medium">{name}</th>)}</tr></thead>
          <tbody>
            {report.noise.map((item) => (
              <tr key={`${item.type}${item.building}${item.function}`}>
                <td className="border-b border-line py-2 pr-6">{item.type}: {item.message}</td>
                <td className="border-b border-line py-2 pr-6"><code>{item.function ?? 'unknown'}</code> <span className="text-ink2">{item.building ?? ''}</span></td>
                <td className="num border-b border-line py-2">{item.requests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** How much of the telemetry could be placed. Never hidden. */
export function Measured({ report }: { report: Report }) {
  const { mapping } = report;
  const parts = [
    { name: 'Observed: the span names its file', value: mapping.observed, className: 'bg-ink2' },
    { name: 'Inferred: from a route or a table', value: mapping.inferred, className: 'bg-ink3' },
    { name: 'Not mapped to code', value: mapping.unmapped, className: 'hatch' },
  ];
  return (
    <section className="grid gap-3">
      <h2 className="text-lg">{mapping.spans === 0 ? 'No spans were recorded' : `${Math.round((mapping.unmapped / mapping.spans) * 100)}% of spans could not be placed`}</h2>
      <div className="flex h-4 w-full gap-0.5 border border-line" aria-hidden="true">{parts.map((part) => <span key={part.name} className={part.className} style={{ flexGrow: part.value }} />)}</div>
      <ul className="flex flex-wrap gap-x-8 gap-y-1 text-sm text-ink2">
        {parts.map((part) => <li key={part.name} className="num flex items-center gap-2"><i className={`inline-block h-3 w-3 border border-line ${part.className}`} />{part.name}: {part.value.toLocaleString('en-GB')}</li>)}
      </ul>
      {mapping.unmappedNames.length > 0 && <p className="max-w-[80ch] text-sm text-ink2">Not placed, most often: {mapping.unmappedNames.slice(0, 4).map((item) => `${item.name} (${item.count})`).join(', ')}. They are library internals here and count as unknown.</p>}
    </section>
  );
}

export { Empty };
