import { pathProblem } from './paths.ts';

export interface KeptFields {
  request: string[];
  response: string[];
  query: string[];
}

export interface ReplayConfig {
  app: string;
  export: string;
  migrations: string | null;
  seed: string | null;
  /** Body fields and query values that may be stored, by route. Everything else is dropped. */
  keep: Record<string, KeptFields>;
}

export interface CityConfig {
  service: string | null;
  source: string[];
  tests: string[];
  replay: ReplayConfig | null;
}

export class ConfigError extends Error {}

const DEFAULTS: CityConfig = { service: null, source: [], tests: ['test', 'tests', '__tests__'], replay: null };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function repoPath(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new ConfigError(`${name} must be a path`);
  const problem = pathProblem(value);
  if (problem) throw new ConfigError(`${name}: ${problem}`);
  return value;
}

function pathList(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.length > 50) throw new ConfigError(`${name} must be a list of paths`);
  return value.map((item) => repoPath(item, name));
}

function fieldList(value: unknown, name: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 40) throw new ConfigError(`${name} must be a list of field names`);
  return value.map((item) => {
    if (typeof item !== 'string' || !/^[A-Za-z_][\w]*$/.test(item) || item === '__proto__') throw new ConfigError(`${name} has a field name that is not allowed`);
    return item;
  });
}

/** Reads codecity.config.json. The file comes from the repository, so nothing in it is trusted. */
export function parseConfig(text: string | null): CityConfig {
  if (text === null) return { ...DEFAULTS };
  if (text.length > 100_000) throw new ConfigError('codecity.config.json is too large');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ConfigError('codecity.config.json is not valid JSON');
  }
  if (!isObject(raw)) throw new ConfigError('codecity.config.json must be an object');
  const config: CityConfig = { ...DEFAULTS };
  if (raw.service !== undefined) {
    if (typeof raw.service !== 'string' || raw.service.length > 100) throw new ConfigError('service must be a short name');
    config.service = raw.service;
  }
  if (raw.source !== undefined) config.source = pathList(raw.source, 'source');
  if (raw.tests !== undefined) config.tests = pathList(raw.tests, 'tests');
  if (raw.replay !== undefined) {
    if (!isObject(raw.replay)) throw new ConfigError('replay must be an object');
    const { replay } = raw;
    const keep = new Map<string, KeptFields>();
    if (replay.keep !== undefined) {
      if (!isObject(replay.keep)) throw new ConfigError('replay.keep must be an object');
      for (const [route, fields] of Object.entries(replay.keep)) {
        if (!/^(GET|POST|PUT|PATCH|DELETE) \/[\w/:.*-]*$/.test(route)) throw new ConfigError('replay.keep has a route that is not "METHOD /path"');
        if (!isObject(fields)) throw new ConfigError(`replay.keep ${route} must be an object`);
        keep.set(route, { request: fieldList(fields.request, route), response: fieldList(fields.response, route), query: fieldList(fields.query, route) });
      }
    }
    if (replay.export !== undefined && (typeof replay.export !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(replay.export))) throw new ConfigError('replay.export must be a name');
    config.replay = {
      app: repoPath(replay.app, 'replay.app'),
      export: (replay.export as string | undefined) ?? 'buildApp',
      migrations: replay.migrations === undefined ? null : repoPath(replay.migrations, 'replay.migrations'),
      seed: replay.seed === undefined ? null : repoPath(replay.seed, 'replay.seed'),
      keep: Object.fromEntries(keep),
    };
  }
  return config;
}
