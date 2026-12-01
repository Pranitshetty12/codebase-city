export type Confidence = 'certain' | 'likely' | 'guess';
export type EdgeKind = 'imports' | 'calls' | 'handles' | 'queries' | 'fetches' | 'shows';

/** A link between two things, with the place that proves it. */
export interface Edge {
  from: string;
  to: string;
  kind: EdgeKind;
  file: string;
  line: number;
  reason: string;
  confidence: Confidence;
  /** The function the link starts in, when there is one. */
  within?: string | null;
  /** The name of the thing that is called. */
  symbol?: string;
}

export interface FunctionFact {
  name: string;
  line: number;
  endLine: number;
  /** Independent paths through the function: one plus each branch. */
  complexity: number;
  exported: boolean;
}

export type BuildingKind = 'server' | 'web' | 'test' | 'schema' | 'other';

export interface Building {
  id: string;
  path: string;
  district: string;
  kind: BuildingKind;
  lines: number;
  complexity: number;
  functions: FunctionFact[];
  exports: string[];
  components: string[];
  /** Why this file is fog, or null when it was read. */
  unknown: string | null;
}

export interface Route {
  id: string;
  method: string;
  path: string;
  file: string;
  line: number;
  endLine: number;
  confidence: Confidence;
}

export interface Table {
  id: string;
  name: string;
  file: string;
  line: number;
}

export interface Feature {
  id: string;
  name: string;
  path: string;
  file: string;
  line: number;
}

export interface CityModel {
  commit: string;
  buildings: Building[];
  districts: string[];
  routes: Route[];
  tables: Table[];
  features: Feature[];
  edges: Edge[];
  /** Files that were left out, with the reason. */
  skipped: { path: string; reason: string }[];
}
