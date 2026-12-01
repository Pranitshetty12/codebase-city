import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { FindingReport, Report } from '@codecity/api';
import type { Run, SideEvidence } from '@codecity/replayer';
import { load, saveMark, useLoad } from '../lib/api.ts';
import { clockSeconds, day, fileName, ms, plural, short } from '../lib/format.ts';
import { Code, Patch } from '../ui/Code.tsx';
import { CopyButton } from '../ui/Copy.tsx';
import { Gate } from '../ui/Gate.tsx';
import { FireMark, LabelTag } from '../ui/LabelTag.tsx';
import { Picture } from '../ui/Picture.tsx';
import { Problem } from '../ui/states.tsx';
import { Waterfall } from '../ui/Waterfall.tsx';
import { Headline } from './Findings.tsx';
import { shareImage } from '../lib/share.ts';
import { useTheme } from '../ui/theme-context.ts';

export default function Incident() {
  const { finding: wanted } = useParams();
  return (
    <Gate>
      {(report) => {
        const finding = report.findings.find((item) => item.id === wanted);
        if (!finding) return <Problem title="This finding is not in the report" detail="It may have been recorded again since the link was made." action={<Link className="btn main" to={`/i/${report.id}`}>See the findings</Link>} />;
        return <View key={finding.id} report={report} finding={finding} />;
      }}
    </Gate>
  );
}

function View({ report, finding }: { report: Report; finding: FindingReport }) {
  return (
    <div className="page grid gap-10 pt-7">
      <Headline report={report} finding={finding} link={false} />
      <Picture report={report.id} finding={finding} />
      <nav aria-label="On this page" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {[['#why', 'Why this commit'], ['#replay', 'Replay'], ['#test', 'Failing test'], ['#trace', 'One failing request']].map(([to, name]) => <a key={to} href={to}>{name}</a>)}
      </nav>
      <Why report={report} finding={finding} />
      <Replay finding={finding} />
      <TestSection finding={finding} />
      <Trace report={report} finding={finding} />
      <Opinion report={report} finding={finding} />
    </div>
  );
}

function Why({ report, finding }: { report: Report; finding: FindingReport }) {
  const { suspects, deploy, note } = finding.causes;
  const [open, setOpen] = useState(suspects[0]?.commit ?? '');
  const top = Math.max(1, ...suspects.map((suspect) => suspect.score));
  const shown = suspects.find((suspect) => suspect.commit === open);
  return (
    <section id="why" className="grid gap-4">
      <h2 className="text-xl">{suspects[0] ? `${deploy && deploy.commits > 1 ? `${deploy.commits} commits went out together, and ` : ''}${short(suspects[0].commit)} has the most evidence against it` : 'No commit could be suspected'}</h2>
      {note && <p className="max-w-[70ch] text-ink2">{note}</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <ol className="grid content-start">
          {suspects.slice(0, 5).map((suspect, i) => (
            <li key={suspect.commit} className="border-t border-line">
              <button type="button" aria-expanded={open === suspect.commit} className="row-link grid w-full grid-cols-[1.6rem_minmax(0,1fr)_auto] items-baseline gap-x-3 border-0 bg-transparent py-3 text-left" onClick={() => setOpen(suspect.commit)}>
                <span className="num text-ink2">{i + 1}</span>
                <span><span className={open === suspect.commit ? 'font-semibold' : ''}>{suspect.subject}</span><br /><span className="text-sm text-ink2"><code>{short(suspect.commit)}</code> by {suspect.author}, {day(suspect.date)}</span></span>
                <span className="num text-sm text-ink2">{suspect.score.toFixed(1)} points</span>
                <span className="col-start-2 mt-2 h-1.5 bg-[color-mix(in_oklab,var(--ink)_12%,transparent)]"><span className="block h-full bg-ink2" style={{ width: `${(Math.max(0, suspect.score) / top) * 100}%` }} /></span>
              </button>
              {open === suspect.commit && (
                <ul className="grid gap-1.5 pb-4 pl-[2.35rem] text-sm">
                  {suspect.reasons.slice(0, 6).map((reason, k) => <li key={k} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2"><span className="num text-ink2">+{reason.points.toFixed(1)}</span><span>{reason.text} {reason.file && <code className="text-ink2 [overflow-wrap:anywhere]">{reason.file}{reason.line ? `:${reason.line}` : ''}</code>}</span></li>)}
                </ul>
              )}
            </li>
          ))}
        </ol>
        {shown && finding.patches[shown.commit] && (
          <div className="sheet min-w-0 self-start">
            {finding.patches[shown.commit]!.slice(0, 4).map((item) => (
              <div key={item.path}>
                <h3 className="border-b border-line px-4 py-2 text-sm font-medium"><code className="[overflow-wrap:anywhere]">{item.path}</code></h3>
                <Patch patch={item.patch} label={`Changed lines in ${item.path}`} />
              </div>
            ))}
          </div>
        )}
      </div>
      <Skipped report={report} finding={finding} />
    </section>
  );
}

function Skipped({ report, finding }: { report: Report; finding: FindingReport }) {
  const deploy = report.deploys.find((item) => item.commit === finding.causes.deploy?.to);
  const known = new Set(finding.causes.suspects.map((suspect) => suspect.commit));
  const rest = deploy?.commits.filter((commit) => !known.has(commit.hash)) ?? [];
  if (rest.length === 0) return null;
  return <p className="max-w-[80ch] text-sm text-ink2">In the same deploy, with no link to the failure: {rest.map((commit) => `${short(commit.hash)} ${commit.subject}`).join('; ')}.</p>;
}

function Cell({ run, failed, control }: { run: Run | undefined; failed: boolean | null | undefined; control?: boolean }) {
  if (!run) return <td className="border-b border-line px-2 py-2 text-center text-ink3">not run</td>;
  const last = 'broken' in run ? null : run.results.at(-1);
  const bad = control ? (last?.status ?? 500) >= 500 : failed === true;
  return (
    <td className="border-b border-line px-2 py-2 text-center" title={'broken' in run ? run.broken : run.results.map((step) => step.status).join(' ')}>
      <span className="num inline-flex items-center gap-1.5">
        {bad ? <FireMark size={15} /> : <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><circle cx="6.5" cy="6.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>}
        {last ? last.status : 'broke'}
      </span>
    </td>
  );
}

function Replay({ finding }: { finding: FindingReport }) {
  const { replay } = finding;
  if (!replay || replay.attempts.length === 0) {
    return (
      <section id="replay" className="grid gap-3">
        <h2 className="text-xl">It was not replayed</h2>
        <p className="max-w-[70ch] text-ink2">{replay?.note ?? 'This report was made without replay, so the cause stays unconfirmed. Run codecity findings with --replay.'}</p>
      </section>
    );
  }
  return (
    <section id="replay" className="grid gap-6">
      {replay.attempts.map((attempt) => {
        const { confirmation: c } = attempt;
        const rows: [string, SideEvidence][] = [[`${short(attempt.commit)}, the suspect`, c.suspect], [`${short(attempt.parent)}, its parent`, c.parent]];
        const fails = c.suspect.failed.filter(Boolean).length;
        const parentFails = c.parent.failed.filter(Boolean).length;
        return (
          <div key={attempt.commit} className="grid gap-4">
            <h2 className="text-xl">{attempt.label === 'CONFIRMED' ? `The request fails ${fails} of ${c.suspect.failed.length} times on ${short(attempt.commit)} and ${parentFails === 0 ? 'never' : `${parentFails} times`} on its parent` : attempt.label === 'UNSTABLE' ? 'The replay cannot be trusted: a version disagreed with itself' : 'The replay did not settle it'}</h2>
            <p className="max-w-[74ch] text-ink2">{plural(c.plan.steps.length, 'request')} {c.plan.mode === 'session' ? 'from the same visitor were sent again' : 'that led up to the first failure were sent again, in order'}, ending with <code>{c.plan.route}</code>. Every run had a new process and a new identical database, with no internet.{c.plan.filled.length > 0 ? ` Filled in with neutral values, because they are never stored: ${c.plan.filled.join(', ')}.` : ''}</p>
            <div className="scroll-x">
              <table className="num w-full min-w-[42rem] text-sm">
                <thead>
                  <tr className="text-ink2"><th className="border-b border-line py-2 text-left font-medium">Version</th><th colSpan={3} className="border-b border-line font-medium">Control: the version against itself</th><th colSpan={5} className="border-b border-line font-medium">Repeats: last answer of each run</th></tr>
                </thead>
                <tbody>
                  {rows.map(([name, side]) => (
                    <tr key={name}>
                      <th className="border-b border-line py-2 text-left font-medium">{name}</th>
                      <Cell run={side.controls[0]} failed={null} control /><Cell run={side.controls[1]} failed={null} control />
                      <td className="border-b border-r border-line px-2 text-center font-medium">{side.control ? 'agrees' : 'disagrees'}</td>
                      {Array.from({ length: 5 }, (_, i) => <Cell key={i} run={side.repeats[i]} failed={side.failed[i]} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink2"><span className="flex items-center gap-2"><FireMark size={15} /> failed the way it was observed</span><span className="flex items-center gap-2"><svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><circle cx="6.5" cy="6.5" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg> did not</span><span>The whole replay took {replay.seconds} s.</span></p>
          </div>
        );
      })}
    </section>
  );
}

function TestSection({ finding }: { finding: FindingReport }) {
  const test = finding.replay?.test;
  if (!test) return null;
  const proved = test.onSuspect === 'failed' && test.onParent === 'passed';
  return (
    <section id="test" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-xl">{proved ? 'A test that fails now and passes once it is fixed' : 'A test for this failure'}</h2>
          <p className="text-ink2">{proved ? 'It was run in the sandbox: it failed on the commit and passed on its parent.' : `It was written from the replay. ${test.note ?? `On the commit it ${test.onSuspect ?? 'was not run'}, on the parent it ${test.onParent ?? 'was not run'}.`}`}</p>
        </div>
        <CopyButton main text={test.code} label="Copy the test" />
      </div>
      <div className="sheet"><h3 className="border-b border-line px-4 py-2 text-sm font-medium"><code>{test.file}</code></h3><Code text={test.code} label="The failing test" /></div>
    </section>
  );
}

function Trace({ report, finding }: { report: Report; finding: FindingReport }) {
  const { example } = finding;
  const first = example.spans.filter((span) => span.exception).at(-1) ?? example.spans[0];
  const frame = finding.cause.frames[0];
  const [open, setOpen] = useState<{ building: string; line: number | null } | null>(frame ? { building: frame.building, line: frame.line } : first?.building ? { building: first.building, line: first.line } : null);
  const code = open ? (finding.code?.[open.building] ?? report.code[open.building]) : undefined;
  const body = useMemo(() => (example.body ? JSON.stringify(JSON.parse(example.body), (_key, value: unknown) => (typeof value === 'object' && value !== null && '$removed' in value ? `(${String((value as { $removed: unknown }).$removed)}, not stored)` : value), 1) : null), [example.body]);
  return (
    <section id="trace" className="grid gap-4">
      <h2 className="text-xl">One real request that failed, at {clockSeconds(example.at)}</h2>
      <p className="text-ink2"><code className="[overflow-wrap:anywhere]">{example.method} {example.path}{example.query ? `?${example.query}` : ''}</code> answered {example.status ?? 'nothing'} after {ms(example.ms)}.{body ? <> It sent <code className="[overflow-wrap:anywhere]">{body.replace(/\s+/g, ' ')}</code></> : null}</p>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Waterfall example={example} selected={open?.building ?? null} onOpen={(span) => span.building && setOpen({ building: span.building, line: span.line })} />
        <div className="sheet min-w-0 self-start">
          <h3 className="flex flex-wrap justify-between gap-2 border-b border-line px-4 py-2 text-sm font-medium"><code className="[overflow-wrap:anywhere]">{open?.building ?? 'Pick a step'}</code>{open && <Link to={`/i/${report.id}/city?building=${encodeURIComponent(open.building)}`}>Show in the city</Link>}</h3>
          {code !== undefined && open ? <Code text={code} mark={open.line ? [open.line] : []} height="30rem" label={`Code of ${open.building}`} /> : <p className="p-4 text-sm text-ink2">{open ? `${fileName(open.building)} has no code to show. Tables and unread files do not.` : 'Pick a step on the left to see its code.'}</p>}
          {code !== undefined && <p className="border-t border-line px-4 py-2 text-xs text-ink2">Shown as it was when the request failed{finding.revision ? `, in ${short(finding.revision)}` : ''}. The marked line is where the span or the error says it was.</p>}
        </div>
      </div>
    </section>
  );
}

function Opinion({ report, finding }: { report: Report; finding: FindingReport }) {
  const theme = useTheme();
  const marks = useLoad<Record<string, string>>('/api/marks');
  const [own, setOwn] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const mark = own === undefined ? (marks.state === 'ready' ? (marks.data[finding.id] ?? null) : null) : own;
  const set = async (next: 'real' | 'not-useful'): Promise<void> => {
    const value = mark === next ? null : next;
    try {
      await saveMark(finding.id, value);
      setOwn(value);
      setProblem(null);
      void load('/api/marks');
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <section className="flex flex-wrap items-center gap-4 border-t border-line pt-6">
      <p className="font-medium">Was this finding right?</p>
      <div className="segment" role="group" aria-label="Your opinion">
        <button type="button" aria-pressed={mark === 'real'} onClick={() => void set('real')}>It is real</button>
        <button type="button" aria-pressed={mark === 'not-useful'} onClick={() => void set('not-useful')}>Not useful</button>
      </div>
      <span role="status" className="text-sm text-ink2">{problem ?? (mark ? 'Saved on this machine.' : '')}</span>
      <div className="ml-auto flex gap-3">
        <CopyButton text={`${finding.sentence}\n${finding.label}: ${finding.labelReason}\nNext: ${finding.action}`} label="Copy the finding" />
        <button type="button" className="btn" onClick={() => shareImage(report, finding, theme)}>Save as an image</button>
      </div>
    </section>
  );
}

export { LabelTag };
