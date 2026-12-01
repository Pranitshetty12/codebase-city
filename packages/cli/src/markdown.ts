import type { MergeCheck, RiskScore } from '@codecity/analyzer';
import type { Report } from '@codecity/api';

/** Text that stays text inside a Markdown job summary. */
export const plain = (value: unknown): string => String(value).replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}[\]<>()#+!|~@&]/g, (char) => `&#${char.charCodeAt(0)};`);

const rate = (window: { requests: number; failed: number }): string => (window.requests === 0 ? 'not measured' : `${window.failed} of ${window.requests}`);

export function reportMarkdown(report: Report): string {
  const lines: string[] = [];
  if (report.findings.length === 0) lines.push(`**No fire was found in ${report.traffic.requests} recorded requests.** That is not proof that everything works.`, '');
  for (const finding of report.findings) {
    lines.push(`## ${plain(finding.sentence)}`, '', `**${finding.label}.** ${plain(finding.labelReason)}`, '', '| Failed before | during | after |', '| --- | --- | --- |', `| ${rate(finding.before)} | ${rate(finding.during)} | ${rate(finding.after)} |`, '');
    for (const suspect of finding.causes.suspects.slice(0, 3)) lines.push(`- ${suspect.commit.slice(0, 7)} ${plain(suspect.subject)}: ${suspect.reasons.slice(0, 2).map((reason) => plain(reason.text)).join('; ')}`);
    if (finding.causes.note) lines.push(plain(finding.causes.note));
    lines.push('', `**Next:** ${plain(finding.action)}`, '');
  }
  if (report.noise.length > 0) lines.push(`Noise: ${report.noise.slice(0, 3).map((item) => `${plain(item.type)} in ${plain(item.function ?? item.building ?? 'unknown code')} was handled in ${item.requests} requests that worked`).join('; ')}.`, '');
  lines.push(`${report.mapping.unmapped} of ${report.mapping.spans} spans could not be mapped to code.`);
  return lines.join('\n');
}

export function mergeMarkdown(check: MergeCheck, top: readonly (RiskScore & { why: string })[]): string {
  const lines = [`## ${plain(check.sentence)}`, '', `**Next:** ${plain(check.action)}`, ''];
  for (const item of check.touched.filter((touched) => touched.reasons.length > 0).slice(0, 10)) {
    lines.push(`- **${plain(item.path)}**${item.functions.length > 0 ? ` (${item.functions.slice(0, 4).map(plain).join(', ')})` : ''}: ${item.reasons.map((reason) => `${reason.kind.toUpperCase()}. ${plain(reason.text)}`).join(' ')}`);
  }
  lines.push('', '### Riskiest code in this repository', '', '| Score | Could be | File | Why |', '| --- | --- | --- | --- |');
  for (const risk of top) lines.push(`| ${risk.score} | ${risk.range[0]} to ${risk.range[1]} | ${plain(risk.id)} | ${plain(risk.why)} |`);
  return lines.join('\n');
}
