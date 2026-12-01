// Puts incidents together: which harmless commits surround a change, in what order, and under what load.
import { DECOYS } from '../decoys.mjs';

const filesOf = (commit) => new Set(commit.edits.map(([file]) => file));

function shuffled(list, seed) {
  const out = [...list];
  let state = seed * 2654435761;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** An incident with one changed commit (or none) among two to four harmless ones. */
export function incident(number, id, change, { mix = {}, rate = 6, baseRate = 6 } = {}) {
  const touched = change ? filesOf(change) : new Set();
  const free = shuffled(Object.values(DECOYS).filter((decoy) => [...filesOf(decoy)].every((file) => !touched.has(file))), number + 11);
  const chosen = [];
  const used = new Set();
  for (const decoy of free) {
    if (chosen.length >= 2 + (number % 3)) break;
    if ([...filesOf(decoy)].some((file) => used.has(file))) continue;
    filesOf(decoy).forEach((file) => used.add(file));
    chosen.push(decoy);
  }
  const at = change ? (number * 7) % (chosen.length + 1) : 0;
  const commits = change ? [...chosen.slice(0, at), change, ...chosen.slice(at)] : chosen;
  return { id, title: id, kind: 'evaluation', commits, phases: [{ deploy: 0, seconds: 17, rate: baseRate, mix }, { deploy: commits.length, seconds: 20, rate, mix }] };
}

export const edit = (file, before, after) => [file, before, after];
export const commit = (by, msg, ...edits) => ({ by, msg, edits });
