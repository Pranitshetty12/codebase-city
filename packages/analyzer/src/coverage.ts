export interface FileCoverage {
  functions: number;
  coveredFunctions: number;
  statements: number;
  coveredStatements: number;
}

export type Coverage = Map<string, FileCoverage>;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Finds the repository path that an absolute path from a coverage file ends with. */
function matchPath(absolute: string, paths: readonly string[]): string | null {
  const clean = absolute.replace(/^file:\/\//, '').replace(/\\/g, '/');
  let best: string | null = null;
  for (const path of paths) if ((clean === path || clean.endsWith(`/${path}`)) && (!best || path.length > best.length)) best = path;
  return best;
}

/**
 * Reads coverage written by Vitest's V8 provider (coverage-final.json) or raw V8 output.
 * A file that is missing from the report stays unmeasured. It is never counted as covered.
 */
export function parseCoverage(text: string, paths: readonly string[]): Coverage {
  const raw: unknown = JSON.parse(text);
  const result: Coverage = new Map();
  if (!isObject(raw)) return result;
  if (Array.isArray(raw.result)) {
    for (const script of raw.result as unknown[]) {
      if (!isObject(script) || typeof script.url !== 'string' || !Array.isArray(script.functions)) continue;
      const path = matchPath(script.url, paths);
      if (!path) continue;
      const functions = script.functions.filter((item): item is { functionName: string; ranges: { count: number }[] } => isObject(item) && typeof item.functionName === 'string' && item.functionName !== '' && Array.isArray(item.ranges));
      const covered = functions.filter((item) => (item.ranges[0]?.count ?? 0) > 0).length;
      const known = result.get(path);
      // Several processes may report the same file. A function counts once.
      result.set(path, { functions: Math.max(functions.length, known?.functions ?? 0), coveredFunctions: Math.max(covered, known?.coveredFunctions ?? 0), statements: 0, coveredStatements: 0 });
    }
    return result;
  }
  for (const [absolute, item] of Object.entries(raw)) {
    if (!isObject(item) || !isObject(item.s) || !isObject(item.f)) continue;
    const path = matchPath(absolute, paths);
    if (!path) continue;
    const statements = Object.values(item.s).map(Number);
    const functions = Object.values(item.f).map(Number);
    result.set(path, {
      functions: functions.length,
      coveredFunctions: functions.filter((count) => count > 0).length,
      statements: statements.length,
      coveredStatements: statements.filter((count) => count > 0).length,
    });
  }
  return result;
}

/** The share of a file that no test ran, or null when it was not measured. */
export function uncovered(coverage: FileCoverage | undefined): number | null {
  if (!coverage) return null;
  const all = coverage.statements || coverage.functions;
  if (all === 0) return null;
  const covered = coverage.statements ? coverage.coveredStatements : coverage.coveredFunctions;
  return 1 - covered / all;
}
