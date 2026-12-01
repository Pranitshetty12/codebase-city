export type Label = 'CONFIRMED' | 'LIKELY' | 'UNSTABLE' | 'UNKNOWN' | 'NO SIGNAL';

export const REPEATS = 5;

export interface SideResult {
  commit: string;
  /** Whether two runs of the same version agreed with each other. */
  control: boolean;
  /** For each repeat: whether the observed failure happened. Null means the run itself broke. */
  failed: (boolean | null)[];
}

export interface ReplayOutcome {
  suspect: SideResult;
  parent: SideResult;
}

/** The only place a label is decided. */
export function decideLabel(input: { mapped: boolean; suspects: number; replay: ReplayOutcome | null }): Label {
  if (!input.mapped) return 'UNKNOWN';
  const { replay } = input;
  if (!replay) return input.suspects > 0 ? 'LIKELY' : 'UNKNOWN';
  const { suspect, parent } = replay;
  if (!suspect.control || !parent.control) return 'UNSTABLE';
  const broken = [...suspect.failed, ...parent.failed].some((item) => item === null) || suspect.failed.length < REPEATS || parent.failed.length < REPEATS;
  if (broken) return input.suspects > 0 ? 'LIKELY' : 'UNKNOWN';
  const fails = suspect.failed.filter(Boolean).length;
  const parentFails = parent.failed.filter(Boolean).length;
  if ((fails > 0 && fails < REPEATS) || (parentFails > 0 && parentFails < REPEATS)) return 'UNSTABLE';
  if (fails === REPEATS && parentFails === 0) return 'CONFIRMED';
  // Failing on both means this commit did not start it. Passing on both means it was not reproduced.
  return input.suspects > 0 ? 'LIKELY' : 'UNKNOWN';
}

/** The state of one building over a period. Silence is never good news. */
export type BuildingState = 'burning' | 'active' | 'no-signal' | 'unknown';

export function buildingState(input: { unknown: boolean; burning: boolean; requests: number }): BuildingState {
  if (input.burning) return 'burning';
  if (input.unknown) return 'unknown';
  return input.requests > 0 ? 'active' : 'no-signal';
}
