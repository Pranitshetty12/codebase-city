import { parseConfig } from './config.ts';
import type { CityConfig } from './config.ts';
import { listTree, readBlobs, resolveCommit } from './git.ts';
import { parseFile } from './parse.ts';
import type { FileFacts } from './parse.ts';
import { folderOf, joinPath, pathProblem } from './paths.ts';
import { matchRoute } from './requests.ts';
import { parseSchema } from './schema.ts';
import type { Building, BuildingKind, CityModel, Edge, Feature, Route } from './types.ts';

const READABLE = /\.(?:[cm]?tsx?)$/;
/** Source code that exists but is not read. It is drawn as fog. */
const FOG = /\.(?:[cm]?jsx?|py|rb|go|rs|java|kt|php|cs|c|cc|cpp|swift|vue|svelte|sh|sql|graphql)$/;
const IGNORED = /(?:^|\/)(?:node_modules|dist|build|coverage|vendor|generated)\//;
const MAX_FILE = 1_000_000;
const MAX_FILES = 20_000;
const MAX_TOTAL = 200_000_000;

export interface LoadedCity {
  model: CityModel;
  config: CityConfig;
  /** The text of every file that was read. */
  files: Map<string, string>;
}

/** Parsed facts by blob hash, so that building many commits reads each version once. */
export type FactCache = Map<string, FileFacts>;

function kindOf(path: string, tests: readonly string[], facts: FileFacts | null): BuildingKind {
  if (path.endsWith('.prisma')) return 'schema';
  if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) || tests.some((folder) => path.startsWith(`${folder}/`) || path.includes(`/${folder}/`))) return 'test';
  if (/\.(?:tsx|jsx|vue|svelte)$/.test(path) || /(?:^|\/)(?:web|client|frontend|components|pages|ui)\//.test(path)) return 'web';
  if (facts || READABLE.test(path)) return 'server';
  return 'other';
}

/** Reads a commit from git objects and builds the city. The working tree is never touched. */
export async function loadCity(repo: string, revision: string, options: { prefix?: string; cache?: FactCache } = {}): Promise<LoadedCity> {
  const commit = await resolveCommit(repo, revision);
  const prefix = options.prefix ?? '';
  if (prefix && pathProblem(prefix)) throw new Error(`Project folder: ${pathProblem(prefix)}`);
  const tree = await listTree(repo, commit, prefix);
  const skipped: CityModel['skipped'] = [];
  const wanted = [];
  let total = 0;
  for (const entry of tree) {
    const isConfig = entry.path === 'codecity.config.json' || entry.path === 'tsconfig.json' || /(?:^|\/)package\.json$/.test(entry.path);
    const isSource = READABLE.test(entry.path) || FOG.test(entry.path) || entry.path.endsWith('.prisma');
    if (!isConfig && !isSource) continue;
    if (IGNORED.test(entry.path) || entry.path.endsWith('.d.ts')) continue;
    const problem = pathProblem(entry.path);
    if (problem) skipped.push({ path: entry.path.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '?').slice(0, 200), reason: problem });
    else if (entry.mode === '120000') skipped.push({ path: entry.path, reason: 'symbolic links are not followed' });
    else if (wanted.length >= MAX_FILES || total + entry.size > MAX_TOTAL) skipped.push({ path: entry.path, reason: 'the repository is larger than the limit' });
    else {
      wanted.push(entry);
      if (entry.size <= MAX_FILE) total += entry.size;
    }
  }
  const blobs = await readBlobs(repo, wanted.filter((entry) => entry.size <= MAX_FILE).map((entry) => entry.blob));
  const files = new Map<string, string>();
  for (const entry of wanted) {
    const data = blobs.get(entry.blob);
    if (data) files.set(entry.path, data.toString('utf8'));
  }
  const config = parseConfig(files.get('codecity.config.json') ?? null);
  const inSource = (path: string): boolean => config.source.length === 0 || [...config.source, ...config.tests].some((folder) => path === folder || path.startsWith(`${folder}/`));

  const facts = new Map<string, FileFacts>();
  const buildings: Building[] = [];
  const tables = [];
  for (const entry of wanted) {
    const { path } = entry;
    if (path.endsWith('.json')) continue;
    const text = files.get(path);
    if (path.endsWith('.prisma')) {
      if (text === undefined) continue;
      tables.push(...parseSchema(path, text));
      buildings.push({ id: path, path, district: folderOf(path), kind: 'schema', lines: text.split('\n').length, complexity: 1, functions: [], exports: [], components: [], unknown: null });
      continue;
    }
    if (!inSource(path)) continue;
    let fact: FileFacts | null = null;
    let unknown: string | null = null;
    if (text === undefined) unknown = 'this file is too large to read';
    else if (!READABLE.test(path)) unknown = `${path.slice(path.lastIndexOf('.'))} files are not supported`;
    else {
      fact = options.cache?.get(entry.blob + path) ?? null;
      if (!fact) {
        try {
          fact = parseFile(path, text);
          options.cache?.set(entry.blob + path, fact);
        } catch (error) {
          unknown = `this file could not be parsed: ${(error as Error).message.slice(0, 120)}`;
        }
      }
      if (fact && fact.parseErrors > 0) {
        unknown = `this file has ${fact.parseErrors} syntax ${fact.parseErrors === 1 ? 'error' : 'errors'}`;
        fact = null;
      }
    }
    if (fact) facts.set(path, fact);
    buildings.push({
      id: path,
      path,
      district: folderOf(path),
      kind: kindOf(path, config.tests, fact),
      lines: fact?.lines ?? (text?.split('\n').length ?? 0),
      complexity: fact?.complexity ?? 0,
      functions: fact?.functions ?? [],
      exports: fact?.exports ?? [],
      components: fact?.components ?? [],
      unknown,
    });
  }

  const resolve = makeResolver(files);
  const edges: Edge[] = [];
  const seen = new Set<string>();
  const add = (edge: Edge): void => {
    const key = `${edge.kind}|${edge.from}|${edge.to}|${edge.within ?? ''}|${edge.symbol ?? ''}`;
    if (seen.has(key) || (edge.from === edge.to && edge.kind !== 'calls')) return;
    seen.add(key);
    edges.push(edge);
  };

  // Imports, and calls to imported names.
  const prefixes = new Map<string, string>();
  for (const [path, fact] of facts) {
    const origin = new Map<string, { file: string; imported: string; confidence: Edge['confidence'] }>();
    for (const item of fact.imports) {
      const target = resolve(path, item.specifier);
      if (!target || !facts.has(target.path)) continue;
      add({ from: path, to: target.path, kind: 'imports', file: path, line: item.line, reason: `imports ${item.specifier}${item.typeOnly ? ' for types only' : ''}`, confidence: target.confidence });
      for (const name of item.names) origin.set(name.local, { file: target.path, imported: name.imported, confidence: target.confidence });
    }
    for (const call of fact.calls) {
      const target = origin.get(call.name);
      const place = { kind: 'calls' as const, file: path, line: call.line, reason: `${call.within ?? 'this file'} calls ${call.name}`, within: call.within };
      if (target) add({ from: path, to: target.file, ...place, confidence: target.confidence, symbol: target.imported });
      else if (fact.functions.some((item) => item.name === call.name)) add({ from: path, to: path, ...place, confidence: 'likely', symbol: call.name });
    }
    for (const item of fact.prefixes) {
      const target = origin.get(item.callee);
      if (target) prefixes.set(target.file, item.prefix);
    }
  }

  const routes: Route[] = [];
  const routeIds = new Set<string>();
  for (const [path, fact] of facts) {
    if (kindOf(path, config.tests, fact) === 'test' || (kindOf(path, config.tests, fact) === 'web' && !fact.routes.some((route) => route.confidence === 'certain'))) continue;
    for (const item of fact.routes) {
      const full = `${prefixes.get(path) ?? ''}${item.path}`.replace(/\/+$/, '') || '/';
      const id = `route:${item.method} ${full}`;
      if (routeIds.has(id)) continue;
      routeIds.add(id);
      routes.push({ id, method: item.method, path: full, file: path, line: item.line, endLine: item.endLine, confidence: item.confidence });
      add({ from: id, to: path, kind: 'handles', file: path, line: item.line, reason: `${item.method} ${full} is registered here`, confidence: item.confidence });
    }
  }

  const byClient = new Map(tables.map((table) => [table.client, table]));
  for (const [path, fact] of facts) {
    if (kindOf(path, config.tests, fact) === 'test') continue;
    for (const query of fact.queries) {
      const table = byClient.get(query.client);
      if (table) add({ from: path, to: table.id, kind: 'queries', file: path, line: query.line, reason: `${query.operation} on ${table.name}`, confidence: 'likely', within: query.within });
    }
    for (const { line, within } of fact.rawQueries) {
      const nearby = (files.get(path) ?? '').split('\n').slice(line - 1, line + 12).join('\n');
      for (const table of tables) {
        if (new RegExp(`"${table.name}"|\\b${table.name}\\b`).test(nearby)) add({ from: path, to: table.id, kind: 'queries', file: path, line, reason: `raw SQL names ${table.name}`, confidence: 'guess', within });
      }
    }
    for (const item of fact.fetches) {
      for (const route of routes) {
        if ((item.method ?? 'GET') === route.method && matchRoute(route.path, item.path)) {
          add({ from: path, to: route.id, kind: 'fetches', file: path, line: item.line, reason: `requests ${route.method} ${route.path}`, confidence: item.method ? 'likely' : 'guess' });
        }
      }
    }
  }

  const features: Feature[] = [];
  for (const [path, fact] of facts) {
    for (const page of fact.pages) {
      const source = fact.imports.find((item) => item.names.some((name) => name.local === page.component));
      const target = source ? resolve(path, source.specifier)?.path : fact.components.includes(page.component) ? path : undefined;
      const file = target && facts.has(target) ? target : path;
      const name = page.component.replace(/Page$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
      const id = `feature:${name}`;
      if (features.some((feature) => feature.id === id)) continue;
      features.push({ id, name, path: page.path, file, line: page.line });
      add({ from: id, to: file, kind: 'shows', file: path, line: page.line, reason: `the page at ${page.path}`, confidence: 'certain' });
    }
  }

  buildings.sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    model: { commit, buildings, districts: [...new Set(buildings.map((item) => item.district))].sort(), routes, tables, features, edges, skipped },
    config,
    files,
  };
}

interface Resolved {
  path: string;
  confidence: Edge['confidence'];
}

/** Finds the file an import points at. Never looks outside the commit's own files. */
function makeResolver(files: ReadonlyMap<string, string>): (from: string, specifier: string) => Resolved | null {
  const packages = new Map<string, string>();
  for (const [path, text] of files) {
    if (!path.endsWith('package.json')) continue;
    try {
      const { name } = JSON.parse(text) as { name?: unknown };
      if (typeof name === 'string') packages.set(name, folderOf(path));
    } catch {
      // A broken package.json names no package.
    }
  }
  const aliases: [string, string][] = [];
  try {
    const raw = (files.get('tsconfig.json') ?? '{}').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1');
    const options = (JSON.parse(raw) as { compilerOptions?: { paths?: Record<string, string[]>; baseUrl?: string } }).compilerOptions ?? {};
    for (const [from, to] of Object.entries(options.paths ?? {})) {
      if (typeof to[0] === 'string') aliases.push([from.replace(/\*$/, ''), joinPath(options.baseUrl ?? '.', to[0].replace(/\*$/, '')) ?? '']);
    }
  } catch {
    // Path aliases are optional.
  }
  const probe = (base: string | null): string | null => {
    if (base === null) return null;
    const bare = base.replace(/\.[cm]?js$/, '').replace(/\.jsx$/, '');
    for (const option of [base, `${base}.ts`, `${base}.tsx`, `${bare}.ts`, `${bare}.tsx`, `${bare}.mts`, `${base}/index.ts`, `${base}/index.tsx`]) if (files.has(option)) return option;
    return null;
  };
  return (from, specifier) => {
    if (specifier.startsWith('.')) {
      const path = probe(joinPath(folderOf(from), specifier));
      return path ? { path, confidence: 'certain' } : null;
    }
    for (const [prefix, target] of aliases) {
      if (specifier.startsWith(prefix)) {
        const path = probe(joinPath(target || '.', specifier.slice(prefix.length)));
        if (path) return { path, confidence: 'likely' };
      }
    }
    for (const [name, folder] of packages) {
      if (specifier !== name && !specifier.startsWith(`${name}/`)) continue;
      const rest = specifier.slice(name.length + 1);
      const root = folder === '.' ? '' : `${folder}/`;
      const path = rest ? (probe(`${root}src/${rest}`) ?? probe(`${root}${rest}`)) : (probe(`${root}src/index`) ?? probe(`${root}index`));
      if (path) return { path, confidence: 'likely' };
    }
    return null;
  };
}
