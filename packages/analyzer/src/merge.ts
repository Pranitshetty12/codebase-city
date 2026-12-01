import { readDiff } from './history.ts';
import type { FileDiff } from './history.ts';
import { CRACKED, explainRisk } from './risk.ts';
import type { RiskScore } from './risk.ts';
import type { Building, CityModel } from './types.ts';

export interface Signals {
  /** Share of all observed requests that ran code in this file. Null means no traffic was recorded at all. */
  heat: ReadonlyMap<string, number> | null;
  /** Files with a fire that has not gone out, with the finding. */
  burning: ReadonlyMap<string, string>;
}

export interface TouchedBuilding {
  path: string;
  functions: string[];
  lines: number;
  reasons: { kind: 'burning' | 'cracked' | 'hot' | 'unknown'; text: string }[];
}

export interface MergeCheck {
  base: string;
  head: string;
  sentence: string;
  action: string;
  touched: TouchedBuilding[];
  /** 0 nothing stands out, 1 worth a second look, 2 touches burning code. */
  level: 0 | 1 | 2;
}

export const HOT = 0.1;

/** The functions a diff's new lines fall in. */
export function touchedFunctions(building: Building | undefined, diff: FileDiff): string[] {
  if (!building) return [];
  const names = new Set<string>();
  for (const hunk of diff.hunks) {
    const first = hunk.newStart;
    const last = hunk.newStart + Math.max(0, hunk.newLines - 1);
    // The smallest function around a change is the one that was changed.
    const around = building.functions.filter((item) => item.line <= last && item.endLine >= first).sort((a, b) => a.endLine - a.line - (b.endLine - b.line));
    if (around[0]) names.add(around[0].name);
  }
  return [...names];
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export async function checkMerge(repo: string, base: string, head: string, model: CityModel, risks: readonly RiskScore[], signals: Signals, prefix = ''): Promise<MergeCheck> {
  const diffs = await readDiff(repo, base, head, prefix);
  const byId = new Map(model.buildings.map((building) => [building.id, building]));
  const riskById = new Map(risks.map((risk) => [risk.id, risk]));
  const touched: TouchedBuilding[] = [];
  for (const diff of diffs) {
    const building = byId.get(diff.path);
    if (!building) continue;
    const reasons: TouchedBuilding['reasons'] = [];
    const fire = signals.burning.get(diff.path);
    if (fire) reasons.push({ kind: 'burning', text: `It is failing now: ${fire}` });
    const risk = riskById.get(diff.path);
    if (risk && risk.score >= CRACKED) reasons.push({ kind: 'cracked', text: `Risk ${risk.score} of 100. ${explainRisk(risk)}` });
    const heat = signals.heat?.get(diff.path);
    if (heat !== undefined && heat >= HOT && building.kind !== 'test') reasons.push({ kind: 'hot', text: `${Math.round(heat * 100)}% of recorded requests ran code in it` });
    if (building.unknown) reasons.push({ kind: 'unknown', text: building.unknown });
    touched.push({ path: diff.path, functions: touchedFunctions(building, diff), lines: diff.hunks.reduce((sum, hunk) => sum + hunk.newLines + hunk.oldLines, 0), reasons });
  }
  const weight = { burning: 8, cracked: 4, hot: 2, unknown: 1 };
  const order = (item: TouchedBuilding): number => item.reasons.reduce((sum, reason) => sum + weight[reason.kind], 0);
  touched.sort((a, b) => order(b) - order(a) || (a.path < b.path ? -1 : 1));
  const of = (kind: TouchedBuilding['reasons'][number]['kind']): number => touched.filter((item) => item.reasons.some((reason) => reason.kind === kind)).length;
  const burning = of('burning');
  const cracked = of('cracked');
  const hot = of('hot');
  const unknown = of('unknown');
  const parts = [burning && `${count(burning, 'burning file', 'burning files')}`, cracked && `${count(cracked, 'cracked file', 'cracked files')}`, hot && `${count(hot, 'busy file', 'busy files')}`, unknown && `${count(unknown, 'file', 'files')} that could not be read`].filter((part): part is string => Boolean(part));
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  const first = touched.find((item) => item.reasons.length > 0);
  const traffic = signals.heat === null ? ' No traffic was recorded, so busy code is unknown.' : '';
  return {
    base,
    head,
    touched,
    sentence: `${joined ? `This change touches ${joined}, out of ${count(touched.length, 'file', 'files')} changed.` : touched.length === 0 ? 'This change touches no file that was read.' : `This change touches ${count(touched.length, 'file, which does not stand', 'files, and none of them stands')} out in what was measured.`}${traffic}`,
    action: burning ? `Finish the open finding in ${first!.path} before merging.` : cracked ? `Ask for a second review of ${first!.path}${first!.functions[0] ? `, starting with ${first!.functions[0]}` : ''}.` : hot ? `Test ${first!.path} under load before merging.` : 'Review it as usual.',
    level: burning ? 2 : cracked || hot ? 1 : 0,
  };
}
