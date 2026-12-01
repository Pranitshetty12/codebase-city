import { useState } from 'react';
import { Link } from 'react-router';
import type { Report } from '@codecity/api';
import { plural, short } from '../lib/format.ts';
import { CopyButton } from '../ui/Copy.tsx';
import { Gate } from '../ui/Gate.tsx';
import { FireMark } from '../ui/LabelTag.tsx';

export default function Merge() {
  return <Gate>{(report) => <View key={report.id} report={report} />}</Gate>;
}

const KIND: Record<string, string> = { burning: 'Burning', cracked: 'Cracked', hot: 'Busy', unknown: 'Unknown' };

function View({ report }: { report: Report }) {
  const suspect = report.findings[0]?.causes.suspects[0]?.commit;
  const [head, setHead] = useState(report.merges.find((item) => item.head === suspect && item.level > 0)?.head ?? report.merges.find((item) => item.level > 0)?.head ?? report.merges[0]?.head ?? '');
  const check = report.merges.find((item) => item.head === head);
  if (!check) return <div className="page grid gap-3 pt-7"><h1 className="text-2xl">There is no change to check in this recording.</h1><p className="text-ink2">Only one version was deployed. Check your own change with <code>codecity risk BASE HEAD</code>.</p></div>;
  const command = `pnpm codecity risk ${check.base.endsWith('^') ? `${short(check.base)}~1` : short(check.base)} ${short(check.head)}`;
  return (
    <div className="page grid gap-8 pt-7">
      <header className="grid gap-4">
        <label className="flex flex-wrap items-center gap-3 text-sm"><span className="text-ink2">Change</span>
          <select className="field w-full max-w-xl" value={head} onChange={(event) => setHead(event.target.value)}>{report.merges.map((item) => <option key={item.head} value={item.head}>{short(item.head)} {item.subject}</option>)}</select>
        </label>
        <h1 className="max-w-[32ch] text-2xl leading-[1.12]">{check.sentence}</h1>
        <p className="border-l-2 border-ink pl-4 font-semibold">{check.action}</p>
      </header>
      <ul className="grid">
        {check.touched.map((item) => (
          <li key={item.path} className="grid gap-x-8 gap-y-2 border-t border-line py-4 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <div className="min-w-0"><Link className="font-semibold [overflow-wrap:anywhere]" to={`/i/${report.id}/city?building=${encodeURIComponent(item.path)}`}>{item.path}</Link><p className="text-sm text-ink2">{plural(item.lines, 'changed line')}{item.functions.length > 0 ? ` in ${item.functions.join(', ')}` : ''}</p></div>
            {item.reasons.length === 0 ? <p className="text-ink2">Nothing stands out in what was measured.</p> : <ul className="grid gap-2">{item.reasons.map((reason) => <li key={reason.kind} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3"><span className="flex items-center gap-1.5 font-semibold">{reason.kind === 'burning' && <FireMark size={15} />}{KIND[reason.kind]}</span><span className="text-ink2">{reason.text}</span></li>)}</ul>}
          </li>
        ))}
        {check.touched.length === 0 && <li className="border-t border-line py-4 text-ink2">It changes no file that the city holds.</li>}
      </ul>
      <section className="grid max-w-[74ch] gap-3 text-sm text-ink2">
        <p>Risk and traffic come from this recording, so a commit is judged by what was known at its end. Files that were not read, and traffic that was not recorded, are unknown and not good news.</p>
        <div className="flex flex-wrap items-center gap-3"><code className="sheet px-3 py-2 text-ink">{command}</code><CopyButton text={command} label="Copy the command" /></div>
      </section>
    </div>
  );
}
