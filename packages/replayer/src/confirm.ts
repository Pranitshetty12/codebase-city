import { REPEATS } from '@codecity/correlator';
import type { ReplayOutcome, SideResult } from '@codecity/correlator';
import type { Plan } from './plan.ts';

export interface StepResult {
  status: number;
  ms: number;
  error: { type: string; name: string; message: string; frame: string } | null;
}

/** One run of a plan in a new process with a new database. */
export type Run = { results: StepResult[] } | { broken: string };

export interface Side {
  commit: string;
  run: (plan: Plan) => Promise<Run>;
}

export interface SideEvidence extends SideResult {
  controls: Run[];
  repeats: Run[];
}

export interface Confirmation extends ReplayOutcome {
  plan: Plan;
  suspect: SideEvidence;
  parent: SideEvidence;
}

/** What two runs of one version must agree on. Times are left out: they always differ. */
export function signature(run: Run): string {
  if ('broken' in run) return `broken`;
  return run.results.map((step) => `${step.status}${step.status >= 500 && step.error ? `:${step.error.type}` : ''}`).join(' ');
}

/** Whether the last request failed in the way that was observed. Null when the run itself broke. */
export function reproduced(run: Run, plan: Plan): boolean | null {
  if ('broken' in run || run.results.length === 0) return null;
  // Stopping early means an earlier request hung, so the failing request was never sent.
  if (run.results.length < plan.steps.length) return null;
  const last = run.results.at(-1)!;
  if (last.status !== plan.expect.status) return false;
  return plan.expect.type === null || last.error === null || last.error.type === plan.expect.type || last.error.name === plan.expect.type;
}

/** Runs the controls first, then the repeats. Nothing is repeated when a control disagrees. */
export async function confirm(plan: Plan, suspect: Side, parent: Side): Promise<Confirmation> {
  const controlOf = async (side: Side): Promise<SideEvidence> => {
    const controls = [await side.run(plan), await side.run(plan)];
    const agree = controls.every((run) => !('broken' in run)) && signature(controls[0]!) === signature(controls[1]!);
    return { commit: side.commit, control: agree, controls, repeats: [], failed: [] };
  };
  const [a, b] = await Promise.all([controlOf(suspect), controlOf(parent)]);
  if (a.control && b.control) {
    for (let i = 0; i < REPEATS; i++) {
      const [x, y] = await Promise.all([suspect.run(plan), parent.run(plan)]);
      a.repeats.push(x);
      b.repeats.push(y);
      a.failed.push(reproduced(x, plan));
      b.failed.push(reproduced(y, plan));
      // The answer cannot become CONFIRMED any more, so stop spending time on it.
      if (a.failed.at(-1) !== true || b.failed.at(-1) !== false) break;
    }
  }
  return { plan, suspect: a, parent: b };
}
