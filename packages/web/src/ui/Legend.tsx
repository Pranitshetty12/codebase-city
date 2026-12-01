import { FireMark } from './LabelTag.tsx';

/** What every mark in the city means, as the question it answers. */
export function Legend({ flat = false }: { flat?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink2" aria-label="Legend">
      {!flat && <li className="flex items-center gap-2"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="10" width="5" height="7" fill="var(--card)" stroke="var(--line)" /><rect x="10" y="2" width="5" height="15" fill="var(--card)" stroke="var(--line)" /></svg>Taller: more lines</li>}
      <li className="flex items-center gap-2"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="2" width="14" height="14" fill="var(--card)" stroke="var(--line)" />{[4, 8, 12].map((y) => <path key={y} d={`M5 ${y}h3M10 ${y}h3`} stroke="var(--window)" strokeWidth="2.4" />)}</svg>Lit: requests ran here</li>
      <li className="flex items-center gap-2"><FireMark size={18} />Burning: failing more than its own normal</li>
      {!flat && <li className="flex items-center gap-2"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="2" width="14" height="14" fill="var(--card)" stroke="var(--line)" /><path d="M7 2l2 5-3 4 3 5" fill="none" stroke="#12181f" strokeWidth="1.8" /></svg>Cracked: risk of 75 or more</li>}
      <li className="flex items-center gap-2"><span className="hatch inline-block h-4 w-4 border border-line" />Hatched: unknown, not read</li>
      <li className="flex items-center gap-2"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="2" y="2" width="14" height="14" fill="var(--card)" stroke="var(--line)" /></svg>Dark: no signal, which is not proof it works</li>
    </ul>
  );
}
