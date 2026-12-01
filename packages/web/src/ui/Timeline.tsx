import { useId, useRef, useState } from 'react';
import type { Report } from '@codecity/api';
import { clock, clockSeconds, plural, short } from '../lib/format.ts';

const HEIGHT = 92;

/** Requests over time, with the failing part in the fire color and deploys as pencil lines. */
export function Timeline({ report, time, onTime, compact = false }: { report: Report; time: number | null; onTime?: (time: number) => void; compact?: boolean }) {
  const { buckets, bucketMs, from, to } = report.traffic;
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const top = Math.max(1, ...buckets.map((bucket) => bucket.requests));
  const x = (at: number): number => ((at - from) / (to - from)) * 100;
  const height = compact ? 56 : HEIGHT;
  const shown = hover === null ? null : buckets[hover];
  return (
    <figure className="m-0 grid gap-2">
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink2">
        <span className="flex items-center gap-2"><i className="inline-block h-3 w-3 bg-ink3" /> Requests</span>
        <span className="flex items-center gap-2"><i className="inline-block h-3 w-3 bg-fire" /> Requests that failed</span>
        <span className="flex items-center gap-2"><i className="inline-block h-3.5 w-0 border-l-2 border-dashed border-plan" /> New version</span>
        <span className="num ml-auto">{shown ? `${clockSeconds(shown.at)}: ${plural(shown.requests, 'request')}, ${shown.failed} failed` : `Each bar is ${(bucketMs / 1000).toFixed(1)} s. Most in one bar: ${top}`}</span>
      </figcaption>
      <div
        ref={box}
        className="relative"
        onPointerMove={(event) => {
          const rect = box.current!.getBoundingClientRect();
          setHover(Math.max(0, Math.min(buckets.length - 1, Math.floor(((event.clientX - rect.left) / rect.width) * buckets.length))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg width="100%" height={height} viewBox={`0 0 ${buckets.length * 10} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${plural(report.traffic.requests, 'request')} from ${clock(from)} to ${clock(to)}, of which ${report.traffic.failed} failed`} className="block">
          {buckets.map((bucket, i) => {
            const all = (bucket.requests / top) * (height - 6);
            const bad = (bucket.failed / top) * (height - 6);
            return (
              <g key={bucket.at} opacity={hover === null || hover === i ? 1 : 0.65}>
                <rect x={i * 10 + 1} y={height - all} width="8" height={Math.max(0, all - bad - (bad > 0 ? 1.5 : 0))} fill="var(--ink3)" />
                {bad > 0 && <rect x={i * 10 + 1} y={height - bad} width="8" height={bad} fill="var(--fire)" />}
              </g>
            );
          })}
        </svg>
        {report.deploys.slice(1).map((deploy) => (
          <span key={deploy.commit} className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed border-plan" style={{ left: `${x(deploy.at)}%` }} />
        ))}
        {time !== null && <span className="pointer-events-none absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${x(time)}%` }}><i className="absolute -left-[7px] -top-1.5 h-4 w-4 rounded-full border-2 border-ground bg-ink" /></span>}
        {onTime && (
          <input
            id={id} type="range" aria-label="Time in the recording" aria-valuetext={time === null ? 'the whole recording' : clockSeconds(time)} min={from} max={to} step={Math.max(100, bucketMs / 4)} value={time ?? to}
            className="absolute -inset-y-2 left-0 h-[calc(100%+1rem)] w-full cursor-ew-resize opacity-0" onChange={(event) => onTime(Number(event.target.value))}
          />
        )}
      </div>
      <div className="relative h-5 text-xs text-ink2">
        <span className="num absolute left-0">{clockSeconds(from)}</span>
        {report.deploys.slice(1).map((deploy) => (
          <span key={deploy.commit} className="absolute -translate-x-1/2 whitespace-nowrap max-sm:hidden" style={{ left: `${Math.min(86, Math.max(14, x(deploy.at)))}%` }}><code>{short(deploy.commit)}</code> went out</span>
        ))}
        <span className="num absolute right-0">{clockSeconds(to)}</span>
      </div>
    </figure>
  );
}
