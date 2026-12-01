import type { Label } from '@codecity/correlator';

const SHAPES: Record<Label, React.ReactNode> = {
  CONFIRMED: <><rect x="1" y="1" width="16" height="16" fill="currentColor" /><path d="M4.5 9.2l3 3 6-6.4" fill="none" stroke="var(--ground)" strokeWidth="2.2" /></>,
  LIKELY: <><circle cx="9" cy="9" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M9 1.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" /></>,
  UNSTABLE: <path d="M1 13l4-8 4 8 4-8 4 8" fill="none" stroke="currentColor" strokeWidth="2" />,
  UNKNOWN: <><rect x="1.5" y="1.5" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M2 10l8-8M2 16L16 2M8 16l8-8" stroke="currentColor" strokeWidth="1.2" /></>,
  'NO SIGNAL': <circle cx="9" cy="9" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 3" />,
};

const WORDS: Record<Label, string> = { CONFIRMED: 'Confirmed', LIKELY: 'Likely', UNSTABLE: 'Unstable', UNKNOWN: 'Unknown', 'NO SIGNAL': 'No signal' };

/** A label is a shape and a word. Its text is always ink. */
export function LabelTag({ label }: { label: Label }) {
  return (
    <span className="tag">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">{SHAPES[label]}</svg>
      {WORDS[label]}
    </span>
  );
}

export function FireMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-5 -11 10 11.5" aria-hidden="true" className="shrink-0">
      <path d="M0 0C4.2-.4 4.2-4.2 2-6.2 2.2-4.6 1.2-4.2 1-3.4 1-6.2-.4-8.2.2-10.5-2.2-8.6-1.2-6.2-2-4.6-2.4-5.4-2.2-6-2.6-6.6-4.6-4-4-.4 0 0z" fill="var(--fire)" />
    </svg>
  );
}
