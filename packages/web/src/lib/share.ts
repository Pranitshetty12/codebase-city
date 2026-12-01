import type { FindingReport, Report } from '@codecity/api';
import { day, ofTotal, rate, short } from './format.ts';
import { tokensOf } from './theme.ts';
import type { Theme } from './theme.ts';

/** Draws the finding on a 1200 by 630 card and saves it. Nothing leaves the machine. */
export function shareImage(report: Report, finding: FindingReport, theme: Theme): void {
  const t = tokensOf(theme);
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const c = canvas.getContext('2d')!;
  c.fillStyle = t.ground;
  c.fillRect(0, 0, 1200, 630);
  c.fillStyle = t.ink;
  c.textBaseline = 'top';
  c.font = '600 58px Barlow';
  const words = finding.sentence.split(' ');
  let line = '';
  let y = 64;
  for (const word of words) {
    if (c.measureText(`${line} ${word}`).width > 1060 && line) {
      c.fillText(line, 64, y);
      y += 68;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  c.fillText(line, 64, y);
  const columns: [string, string, string][] = [
    ['What changed', finding.causes.suspects[0]?.subject ?? 'Unknown', finding.causes.suspects[0] ? short(finding.causes.suspects[0].commit) : ''],
    ['What breaks', finding.cause.frames[0]?.function ?? finding.cause.slow?.function ?? finding.title, `${rate(finding.before)} before, ${rate(finding.during)} during`],
    ['Who is affected', `${finding.sessions} visitors`, finding.features.map((item) => item.name).join(', ') || ofTotal(finding.during)],
  ];
  columns.forEach(([name, value, note], i) => {
    const x = 64 + i * 364;
    c.fillStyle = t.panel;
    c.fillRect(x, 380, 340, 160);
    c.strokeStyle = t.line;
    c.strokeRect(x, 380, 340, 160);
    c.fillStyle = t.ink2;
    c.font = '500 20px Barlow';
    c.fillText(name, x + 20, 398);
    c.fillText(note, x + 20, 496, 300);
    c.fillStyle = t.ink;
    c.font = '600 28px Barlow';
    c.fillText(value, x + 20, 436, 300);
  });
  c.fillStyle = t.ink2;
  c.font = '500 20px Barlow';
  c.fillText(`Codebase City. ${finding.label.toLowerCase()}. Recorded ${day(report.from)}.`, 64, 572);
  const link = document.createElement('a');
  link.download = `codebase-city-${finding.id}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
