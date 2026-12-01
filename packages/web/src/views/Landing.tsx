import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { FindingReport, Report } from '@codecity/api';
import { CityStage } from '../city/CityStage.tsx';
import { useReport, useReports } from '../lib/api.ts';
import { clock, day, plural, rate, short } from '../lib/format.ts';
import { chainOf, focusOf, momentAt, phaseOf } from '../lib/moment.ts';
import { reducedMotion } from '../lib/theme.ts';
import { FireMark, LabelTag } from '../ui/LabelTag.tsx';
import { Loading, Problem } from '../ui/states.tsx';
import { useTheme } from '../ui/theme-context.ts';
import { Timeline } from '../ui/Timeline.tsx';

export default function Landing() {
  const reports = useReports();
  const hero = reports.state === 'ready' ? (reports.data.reports.find((item) => item.hero) ?? reports.data.reports[0]) : undefined;
  const report = useReport(hero?.id ?? null);
  if (reports.state === 'error') return <Problem title="The reports could not be read" detail={reports.message} action={<button type="button" className="btn main" onClick={reports.retry}>Try again</button>} />;
  if (reports.state === 'ready' && !hero) return <Problem title="There are no reports yet" detail="Record the demo with scripts/record.mjs and scripts/report.mjs, or start codecity serve on your own repository." />;
  if (report.state === 'error') return <Problem title="The sample could not be opened" detail={report.message} action={<button type="button" className="btn main" onClick={report.retry}>Try again</button>} />;
  if (report.state === 'loading') return <Loading />;
  const finding = report.data.findings[0];
  if (!finding) return <Problem title="The sample has no finding" detail="Pick another incident above." />;
  return <Sample report={report.data} finding={finding} others={reports.state === 'ready' ? reports.data.reports.filter((item) => item.id !== report.data.id) : []} />;
}

function sentenceAt(report: Report, finding: FindingReport, time: number): { head: string; detail: string } {
  const suspect = finding.causes.suspects[0];
  const bad = finding.causes.deploy;
  const phase = phaseOf(finding, time);
  if (phase === 'before') {
    if (bad && time >= bad.at) return { head: `Commit ${short(suspect?.commit ?? bad.to)} has just gone out.`, detail: `The first failure comes ${((finding.since - bad.at) / 1000).toFixed(1)} seconds after the first request.` };
    return { head: `${finding.title} is answering: ${plural(finding.before.requests, 'request')}, none failed.`, detail: 'This is the baseline that everything after it is compared with.' };
  }
  if (phase === 'during') return { head: `${finding.title} is failing, and commit ${short(suspect?.commit ?? '')} is the ${finding.label === 'CONFIRMED' ? 'confirmed' : 'most likely'} cause.`, detail: `${finding.during.failed} of ${finding.during.requests} requests failed (${rate(finding.during)}). ${plural(finding.sessions, 'visitor')} could not check out.` };
  const fix = report.deploys.find((deploy) => deploy.at > finding.since);
  if (finding.after.requests === 0) return { head: `${finding.title} was still failing when the recording ended.`, detail: 'Nothing was seen after this, so nobody knows.' };
  return { head: `The fix${fix ? `, ${short(fix.commit)},` : ''} went out and the fire is out.`, detail: `${plural(finding.after.requests, 'request')} since then, ${finding.after.failed === 0 ? 'none failed' : `${finding.after.failed} failed`}.` };
}

function Sample({ report, finding, others }: { report: Report; finding: FindingReport; others: { id: string; title: string; kind: string; findings: { sentence: string; label: string }[] }[] }) {
  const theme = useTheme();
  const middle = (finding.since + finding.last) / 2;
  const [time, setTime] = useState(middle);
  const [playing, setPlaying] = useState(false);
  const [all, setAll] = useState(false);
  const pending = useRef(0);
  const focus = useMemo(() => focusOf(report, finding), [report, finding]);
  const route = useMemo(() => chainOf(finding), [finding]);
  const bucket = Math.floor((time - report.from) / report.traffic.bucketMs);
  const moment = useMemo(() => momentAt(report, report.from + (bucket + 0.5) * report.traffic.bucketMs), [report, bucket]);
  const frame = useMemo(() => (all ? null : [...focus]), [all, focus]);
  const { head, detail } = sentenceAt(report, finding, time);
  const phase = phaseOf(finding, time);

  const onTick = useCallback((now: number) => {
    // The scene ticks every frame. The page follows four times a second.
    if (performance.now() - pending.current < 250 && now < report.to) return;
    pending.current = performance.now();
    if (now >= report.to) setPlaying(false);
    setTime(Math.min(report.to, now));
  }, [report.to]);
  useEffect(() => {
    if (!playing || !reducedMotion()) return;
    const timer = setInterval(() => setTime((old) => {
      if (old >= report.to) { setPlaying(false); return report.to; }
      return old + 2000;
    }), 500);
    return () => clearInterval(timer);
  }, [playing, report.to]);
  const play = (): void => {
    if (!playing && time >= report.to - 1000) setTime(report.from);
    setPlaying(!playing);
  };

  return (
    <>
      <section className="page grid gap-6 pt-7 !pb-10">
        <header className="grid gap-3">
          <h1 className="min-h-[2.3em] max-w-[40ch] text-2xl leading-[1.12]" aria-live="polite">{phase === 'during' && <span className="mr-2 inline-block translate-y-1"><FireMark size={34} /></span>}{head}</h1>
          <p className="max-w-[70ch] text-ink2">{detail}</p>
        </header>
        <div className="grid gap-4">
          <div className="h-[min(54vh,34rem)] min-h-[20rem] border border-line max-sm:h-[46vh]">
            <CityStage report={report} theme={theme} moment={moment} focus={all ? null : focus} route={all || phase !== 'during' ? [] : route} frame={frame} playing={playing} time={time} speed={4} onTime={onTick} label="The demo shop as a model." />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn main" onClick={play}>{playing ? 'Pause' : 'Play the incident'}</button>
            <div className="segment" role="group" aria-label="Jump to">
              {([['Before', report.from + (finding.since - report.from) * 0.5], ['Failing', middle], ['Fixed', finding.after.requests > 0 ? (finding.last + report.to) / 2 : report.to]] as const).map(([name, at]) => (
                <button key={name} type="button" aria-pressed={!playing && Math.abs(time - at) < 1} onClick={() => { setPlaying(false); setTime(at); }}>{name}</button>
              ))}
            </div>
            <button type="button" className="btn" aria-pressed={all} onClick={() => setAll(!all)}>Everything</button>
            <Link className="btn ml-auto" to={`/i/${report.id}`}>Open this finding</Link>
          </div>
          <Timeline report={report} finding={finding} time={time} onTime={(now) => { setPlaying(false); setTime(now); }} />
          <p className="text-sm text-ink2">Drag the timeline. This is recorded real output: a demo shop ran with OpenTelemetry on {day(report.from)} at {clock(report.from)} UTC, under generated load, and the engine read its traces. The shop, its bad commit and its visitors were made for this demo.</p>
        </div>
      </section>
      <section className="border-y border-line bg-panel">
        <div className="page grid gap-10 !py-12">
          <h2 className="max-w-[34ch] text-xl">Codebase City reads a repository and its traces, and answers five questions with evidence.</h2>
          <dl className="grid gap-x-10 gap-y-7 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            {([
              ['What is failing now?', `An error rate above that code's own normal, grouped by where the error starts. Here: ${finding.sentence}`, `/i/${report.id}`, 'Read the finding'],
              ['Why?', 'Suspect commits are ranked by what they changed and what ran. Then the failing request is replayed in sealed containers on the commit and on its parent, five times each, after both have agreed with themselves.', `/i/${report.id}/finding/${finding.id}`, 'See the replay'],
              ['What breaks next?', 'A risk score from churn, past fixes, complexity, owners and missing tests. Every part is shown, and what was not measured widens the score.', `/i/${report.id}/risk`, 'See the five riskiest'],
              ['Should this change get a second look?', 'Whether a change touches burning, cracked or busy code. The same check runs in a pull request.', `/i/${report.id}/merge`, 'Check a change'],
              ['Where does a request go?', 'Building by building, with what was observed kept apart from what was only inferred.', `/i/${report.id}/requests`, 'Follow a request'],
            ] as const).map(([question, answer, to, action]) => (
              <div key={question} className="contents">
                <dt className="border-t border-line pt-3 text-lg font-semibold leading-snug">{question}</dt>
                <dd className="m-0 grid gap-2 border-line md:border-t md:pt-3"><p className="max-w-[70ch] text-ink2">{answer}</p><Link to={to}>{action}</Link></dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      {others.length > 0 && (
        <section className="page grid gap-4 pt-12">
          <h2 className="text-xl">Five more recordings, two of them with no fault to find</h2>
          <ul className="grid">
            {others.map((item) => (
              <li key={item.id}>
                <Link to={`/i/${item.id}`} className="row-link grid gap-1 border-t border-line py-3 text-ink no-underline sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_auto] sm:items-baseline sm:gap-6">
                  <span className="font-semibold">{item.title}</span>
                  <span className="text-ink2">{item.findings[0]?.sentence ?? 'No fire was found.'}</span>
                  {item.findings[0] ? <LabelTag label={item.findings[0].label as 'CONFIRMED'} /> : <span className="text-sm text-ink2">Nothing above normal</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
