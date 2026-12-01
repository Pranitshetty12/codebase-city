import { uncovered } from './coverage.ts';
import type { Coverage } from './coverage.ts';
import type { FileHistory } from './history.ts';
import type { Building, CityModel } from './types.ts';

export type RiskKey = 'churn' | 'complexity' | 'fixes' | 'owners' | 'uncovered';

export interface RiskPart {
  key: RiskKey;
  /** What was measured, in words. */
  text: string;
  value: number | null;
  /** Where this file stands in this repository, from 0 to 1. Null when not measured. */
  rank: number | null;
  weight: number;
}

export interface RiskScore {
  id: string;
  /** From 0 to 100, over the parts that were measured. */
  score: number;
  /** The lowest and highest the score could be once every part is measured. */
  range: [number, number];
  parts: RiskPart[];
  functions: { name: string; line: number; complexity: number }[];
}

/** Chosen before any evaluation ran and not tuned afterwards. See docs/EVALUATION.md. */
export const WEIGHTS: Record<RiskKey, number> = { churn: 0.3, fixes: 0.25, complexity: 0.2, uncovered: 0.15, owners: 0.1 };
export const HALF_LIFE_DAYS = 90;
/** At or above this score a building is drawn cracked. */
export const CRACKED = 75;

const DAY = 86_400_000;

/** The share of values below this one, counting ties as half. */
function rankOf(value: number, sorted: readonly number[]): number {
  if (sorted.length < 2) return 0.5;
  let below = 0;
  let same = 0;
  for (const item of sorted) {
    if (item < value) below++;
    else if (item === value) same++;
  }
  return (below + (same - 1) / 2) / (sorted.length - 1);
}

export function churnOf(history: FileHistory | undefined, at: number): number {
  let total = 0;
  for (const commit of history?.commits ?? []) total += 0.5 ** (Math.max(0, at - Date.parse(commit.date)) / DAY / HALF_LIFE_DAYS);
  return total;
}

/** Files a score makes sense for. Tests, schemas and fog are left out. */
export const scorable = (building: Building): boolean => !building.unknown && (building.kind === 'server' || building.kind === 'web');

export function scoreRisk(model: CityModel, history: ReadonlyMap<string, FileHistory>, coverage: Coverage | null, at: number): RiskScore[] {
  const buildings = model.buildings.filter(scorable);
  const raw = buildings.map((building) => {
    const past = history.get(building.path);
    const authors = new Map<string, number>();
    for (const commit of past?.commits ?? []) authors.set(commit.author, (authors.get(commit.author) ?? 0) + 1);
    const commits = past?.commits.length ?? 0;
    const top = Math.max(0, ...authors.values());
    return {
      building,
      commits,
      authors: authors.size,
      values: {
        churn: past ? churnOf(past, at) : null,
        fixes: past ? past.commits.filter((commit) => commit.isFix).length : null,
        complexity: building.complexity,
        owners: past && commits > 0 ? 1 - top / commits : null,
        uncovered: uncovered(coverage?.get(building.path)),
      } satisfies Record<RiskKey, number | null>,
    };
  });
  const keys = Object.keys(WEIGHTS) as RiskKey[];
  const sorted = new Map(keys.map((key) => [key, raw.map((item) => item.values[key]).filter((value): value is number => value !== null).sort((a, b) => a - b)]));
  return raw
    .map(({ building, commits, authors, values }) => {
      const text: Record<RiskKey, string> = {
        churn: values.churn === null ? 'No history was found' : `${commits} ${commits === 1 ? 'commit' : 'commits'} touched it, recent ones count more`,
        fixes: values.fixes === null ? 'No history was found' : values.fixes === 0 ? 'No past commit says it fixed something here' : `${values.fixes} past ${values.fixes === 1 ? 'commit says it fixed' : 'commits say they fixed'} something here`,
        complexity: `${values.complexity} independent ${values.complexity === 1 ? 'path' : 'paths'} through the code`,
        owners: values.owners === null ? 'No history was found' : `${authors} ${authors === 1 ? 'person has' : 'people have'} changed it`,
        uncovered: values.uncovered === null ? 'Coverage was not measured' : `${Math.round(values.uncovered * 100)}% of it ran in no test`,
      };
      const parts = keys.map((key): RiskPart => ({ key, text: text[key], value: values[key], rank: values[key] === null ? null : rankOf(values[key], sorted.get(key)!), weight: WEIGHTS[key] }));
      const measured = parts.filter((part) => part.rank !== null);
      const points = measured.reduce((total, part) => total + part.rank! * part.weight, 0);
      const weight = measured.reduce((total, part) => total + part.weight, 0);
      const missing = 1 - weight;
      return {
        id: building.id,
        score: Math.round((points / weight) * 100),
        range: [Math.round(points * 100), Math.round((points + missing) * 100)] as [number, number],
        parts,
        functions: [...building.functions].sort((a, b) => b.complexity - a.complexity).slice(0, 3).map(({ name, line, complexity }) => ({ name, line, complexity })),
      };
    })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

/** One sentence that says why, built from the parts that rank highest. */
export function explainRisk(risk: RiskScore): string {
  const top = risk.parts.filter((part) => part.rank !== null && part.rank >= 0.6).sort((a, b) => b.rank! * b.weight - a.rank! * a.weight).slice(0, 2);
  const lower = (text: string): string => text[0]!.toLowerCase() + text.slice(1);
  if (top.length === 0) return 'Nothing about this file stands out in this repository.';
  return `${top.map((part, i) => (i === 0 ? part.text : lower(part.text))).join(', and ')}.`;
}
