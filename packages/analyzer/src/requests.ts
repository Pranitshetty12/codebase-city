import type { CityModel, Edge, Feature, Route } from './types.ts';

/** Whether a concrete path (or one with :any holes) fits a route pattern. */
export function matchRoute(pattern: string, path: string): boolean {
  const a = pattern.split('/');
  const b = path.split('?')[0]!.replace(/\/+$/, '').split('/');
  if (a.length !== b.length) return false;
  return a.every((part, i) => part === b[i] || (part.startsWith(':') && b[i] !== '') || part === '*');
}

export function findRoute(model: CityModel, method: string, path: string): Route | null {
  const matches = model.routes.filter((route) => route.method === method && matchRoute(route.path, path));
  // A route with fewer holes is more exact.
  return matches.sort((a, b) => a.path.split(':').length - b.path.split(':').length)[0] ?? null;
}

/** The features whose pages can send a request to this route, with the links that show it. */
export function featuresFor(model: CityModel, routeId: string): { feature: Feature; via: Edge[] }[] {
  const imports = new Map<string, Edge[]>();
  for (const edge of model.edges) if (edge.kind === 'imports') imports.set(edge.from, [...(imports.get(edge.from) ?? []), edge]);
  const fetches = model.edges.filter((edge) => edge.kind === 'fetches' && edge.to === routeId);
  const found: { feature: Feature; via: Edge[] }[] = [];
  for (const feature of model.features) {
    const cameFrom = new Map<string, Edge | null>([[feature.file, null]]);
    const queue = [feature.file];
    while (queue.length > 0) {
      const file = queue.shift()!;
      const fetch = fetches.find((edge) => edge.from === file);
      if (fetch) {
        const via = [fetch];
        for (let edge = cameFrom.get(file); edge; edge = cameFrom.get(edge.from)) via.unshift(edge);
        found.push({ feature, via });
        break;
      }
      for (const edge of imports.get(file) ?? []) {
        if (cameFrom.has(edge.to)) continue;
        cameFrom.set(edge.to, edge);
        queue.push(edge.to);
      }
    }
  }
  return found;
}

export interface RequestStep {
  building: string;
  depth: number;
  edge: Edge;
}

/** Where a request can go according to the code alone: the handler, then what it calls, then the tables. */
export function inferPath(model: CityModel, routeId: string, limit = 60): RequestStep[] {
  const route = model.routes.find((item) => item.id === routeId);
  if (!route) return [];
  const byId = new Map(model.buildings.map((building) => [building.id, building]));
  const handled = model.edges.find((edge) => edge.kind === 'handles' && edge.from === routeId)!;
  const steps: RequestStep[] = [{ building: route.file, depth: 0, edge: handled }];
  const seen = new Set([route.file]);
  // Functions still to look inside. Only the called function counts, not the rest of its file.
  const queue: { file: string; name: string | null; depth: number }[] = [{ file: route.file, name: null, depth: 0 }];
  const entered = new Set<string>();
  while (queue.length > 0 && steps.length < limit) {
    const step = queue.shift()!;
    for (const edge of model.edges) {
      if (edge.from !== step.file || (edge.kind !== 'calls' && edge.kind !== 'queries')) continue;
      // In the handler's own file only the handler's lines belong to this request.
      if (step.name === null ? edge.line < route.line || edge.line > route.endLine : edge.within !== step.name) continue;
      const symbol = edge.symbol === 'default' ? (byId.get(edge.to)?.exports.includes('default') ? byId.get(edge.to)!.functions.find((item) => item.exported)?.name : undefined) : edge.symbol;
      if (edge.kind === 'calls' && symbol && !entered.has(`${edge.to}#${symbol}`)) {
        entered.add(`${edge.to}#${symbol}`);
        queue.push({ file: edge.to, name: symbol, depth: step.depth + 1 });
      }
      if (seen.has(edge.to)) continue;
      seen.add(edge.to);
      steps.push({ building: edge.to, depth: step.depth + 1, edge });
    }
  }
  return steps;
}
