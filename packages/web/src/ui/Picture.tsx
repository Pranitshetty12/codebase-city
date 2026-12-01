import { Link } from 'react-router';
import type { FindingReport } from '@codecity/api';
import { fileName, ofTotal, plural, rate, short } from '../lib/format.ts';
import { FireMark } from './LabelTag.tsx';
import { Patch } from './Code.tsx';

function Arrow() {
  return (
    <div aria-hidden="true" className="grid place-items-center text-ink3 max-lg:h-8 lg:w-12">
      <svg width="44" height="16" viewBox="0 0 44 16" className="max-lg:rotate-90"><path d="M0 8h40M33 2l8 6-8 6" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
    </div>
  );
}

function Bars({ name, window }: { name: string; window: { requests: number; failed: number } }) {
  const share = window.requests === 0 ? 0 : window.failed / window.requests;
  return (
    <div className="grid grid-cols-[4.2rem_1fr_auto] items-center gap-3">
      <span className="text-sm text-ink2">{name}</span>
      {window.requests === 0 ? <span className="hatch h-3 border border-line" /> : (
        <span className="relative h-3 bg-[color-mix(in_oklab,var(--ink)_14%,transparent)]"><span className="absolute inset-y-0 left-0 bg-fire" style={{ width: `${share * 100}%` }} /></span>
      )}
      <span className="num min-w-[4.4rem] text-right font-semibold" title={ofTotal(window)}>{rate(window)}</span>
    </div>
  );
}

/** What changed, what breaks, who is affected. Read from left to right. */
export function Picture({ report, finding }: { report: string; finding: FindingReport }) {
  const suspect = finding.causes.suspects[0];
  const file = suspect?.files[0];
  const patch = suspect ? finding.patches[suspect.commit]?.find((item) => item.path === file) ?? finding.patches[suspect.commit]?.[0] : undefined;
  const place = finding.cause.slow ?? (finding.cause.frames[0] ? { building: finding.cause.frames[0].building, function: finding.cause.frames[0].function, ms: 0 } : null);
  return (
    <div className="grid lg:grid-cols-[minmax(0,1.15fr)_auto_minmax(0,1fr)_auto_minmax(0,0.85fr)]">
      <section className="sheet grid min-w-0 content-start gap-3 p-5">
        <h2 className="kicker">What changed</h2>
        {suspect ? (
          <>
            <p className="text-lg leading-snug font-semibold">{suspect.subject}</p>
            <p className="text-sm text-ink2"><code>{short(suspect.commit)}</code> by {suspect.author}{file ? <> in <code className="break-all">{file}</code></> : null}</p>
            {patch && <Patch patch={patch.patch} limit={6} wrap label="What changed, in short" />}
          </>
        ) : (
          <p>{finding.causes.note ?? 'No commit could be linked to this.'}</p>
        )}
      </section>
      <Arrow />
      <section className="sheet grid min-w-0 content-start gap-3 p-5">
        <h2 className="kicker">What breaks</h2>
        <p className="flex items-center gap-2 text-lg leading-snug font-semibold"><FireMark size={20} /> {place ? `${place.function} in ${fileName(place.building)}` : finding.routes[0]?.route}</p>
        <p className="text-sm text-ink2 [overflow-wrap:anywhere]">{finding.cause.kind === 'timeout' && finding.cause.slow ? `It used ${finding.cause.slow.ms} ms before the request was given up` : `${finding.cause.type}: ${finding.cause.message}`}</p>
        <div className="mt-1 grid gap-2">
          <Bars name="Before" window={finding.before} />
          <Bars name="During" window={finding.during} />
          <Bars name="After" window={finding.after} />
        </div>
        <p className="num text-sm text-ink2">Failing share of {finding.routes.length === 1 ? <code className="[overflow-wrap:anywhere]">{finding.routes[0]!.route}</code> : `${finding.routes.length} routes`}: {ofTotal(finding.before)} before, {ofTotal(finding.during)} during{finding.after.requests > 0 ? `, ${ofTotal(finding.after)} after` : ''}.{finding.baseline === 'unknown' ? ' Too few earlier requests for a baseline.' : ''}</p>
      </section>
      <Arrow />
      <section className="sheet grid min-w-0 content-start gap-3 p-5">
        <h2 className="kicker">Who is affected</h2>
        <p className="num text-lg leading-snug font-semibold">{plural(finding.sessions, 'visitor')}</p>
        {finding.features.length > 0 ? (
          <ul className="grid gap-1">
            {finding.features.map((feature) => <li key={feature.name} title={feature.via.map((step) => `${step.file}:${step.line} ${step.reason}`).join('\n')}>The {feature.name} page <span className="text-ink2">at <code>{feature.page}</code></span></li>)}
          </ul>
        ) : <p className="text-ink2">No page in this repository was found to call it.</p>}
        <ul className="grid gap-1 text-sm text-ink2">{finding.routes.map((route) => <li key={route.route}><Link to={`/i/${report}/requests?route=${encodeURIComponent(route.route)}`}><code className="[overflow-wrap:anywhere]">{route.route}</code></Link></li>)}</ul>
      </section>
    </div>
  );
}
