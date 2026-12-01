import type { Report } from './report.ts';

export const escapeHtml = (value: unknown): string => String(value).replace(/[&<>"'`]/g, (char) => `&#${char.charCodeAt(0)};`);

const rate = (window: { requests: number; failed: number }): string => (window.requests === 0 ? 'not measured' : `${window.failed} of ${window.requests} failed`);

/** One self-contained page. It has no script, and every value from the repository or a trace is escaped. */
export function reportHtml(report: Pick<Report, 'title' | 'findings' | 'risks' | 'mapping' | 'traffic' | 'commit'>): string {
  const e = escapeHtml;
  const findings = report.findings
    .map(
      (finding) => `<section><h2>${e(finding.sentence)}</h2>
<p><b>${e(finding.label)}</b>. ${e(finding.labelReason)}</p>
<table><tr><th>Before</th><th>During</th><th>After</th></tr><tr><td>${e(rate(finding.before))}</td><td>${e(rate(finding.during))}</td><td>${e(rate(finding.after))}</td></tr></table>
<p>Affected: ${e(finding.routes.map((item) => item.route).join(', '))}${finding.features.length > 0 ? `. Features: ${e(finding.features.map((item) => item.name).join(', '))}` : ''}</p>
<ol>${finding.causes.suspects.slice(0, 3).map((suspect) => `<li><code>${e(suspect.commit.slice(0, 7))}</code> ${e(suspect.subject)}<ul>${suspect.reasons.slice(0, 4).map((reason) => `<li>${e(reason.text)}</li>`).join('')}</ul></li>`).join('')}</ol>
<p>Next: ${e(finding.action)}</p>${finding.replay?.test ? `<details><summary>Failing test</summary><pre>${e(finding.replay.test.code)}</pre></details>` : ''}</section>`,
    )
    .join('\n');
  const { mapping } = report;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Codebase City: ${e(report.title)}</title>
<style>body{font:16px/1.5 Georgia,serif;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#26241f;background:#f5f1e8}table{border-collapse:collapse}td,th{border:1px solid #b9b09c;padding:.3rem .7rem;text-align:left}pre{overflow:auto;background:#ebe5d6;padding:1rem}section{border-top:1px solid #b9b09c;margin-top:2rem}</style>
<h1>${e(report.title)}</h1>
${findings || `<p>No fire was found in ${report.traffic.requests} recorded requests. That is not proof that everything works.</p>`}
<section><h2>Riskiest code</h2><ol>${report.risks.slice(0, 5).map((risk) => `<li><code>${e(risk.id)}</code> scores ${risk.score} (could be ${risk.range[0]} to ${risk.range[1]}). ${e(risk.why)}</li>`).join('')}</ol></section>
<p>${mapping.unmapped} of ${mapping.spans} spans could not be mapped to code.</p></html>
`;
}
