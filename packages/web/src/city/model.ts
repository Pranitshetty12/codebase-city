import type { Report } from '@codecity/api';

export const GAP = 1.15;
const BLOCK = 3;

export interface Plot {
  id: string;
  path: string;
  district: string;
  table: boolean;
  unknown: boolean;
  x: number;
  z: number;
  width: number;
  height: number;
  lines: number;
  floors: number;
  risk: number | null;
}

export interface Block {
  x: number;
  z: number;
  district: string;
}

export interface District {
  name: string;
  x: number;
  z: number;
  top: number;
  count: number;
}

export interface CityData {
  plots: Plot[];
  blocks: Block[];
  districts: District[];
  index: Map<string, number>;
  radius: number;
  center: { x: number; z: number };
}

const place = (lot: number): number => lot + Math.floor(lot / BLOCK) * GAP;
export const heightOf = (lines: number): number => 0.22 + Math.sqrt(Math.max(1, lines)) * 0.145;

/** Turns a report into positions. The same lot always gives the same place. */
export function cityData(report: Pick<Report, 'buildings' | 'tables' | 'blocks' | 'risks'>, sizes?: ReadonlyMap<string, number>): CityData {
  const risk = new Map(report.risks.map((item) => [item.id, item.score]));
  const plots: Plot[] = [];
  for (const building of report.buildings) {
    if (!building.lot) continue;
    const lines = sizes ? (sizes.get(building.path) ?? 0) : building.lines;
    plots.push({
      id: building.id, path: building.path, district: building.district, table: false, unknown: building.unknown !== null, x: place(building.lot.x), z: place(building.lot.y), lines, floors: building.functions.length,
      width: 0.58 + Math.min(1, building.functions.length / 14) * 0.2, height: sizes && lines === 0 ? 0 : heightOf(lines), risk: risk.get(building.id) ?? null,
    });
  }
  for (const table of report.tables) if (table.lot) plots.push({ id: table.id, path: table.name, district: 'Tables', table: true, unknown: false, x: place(table.lot.x), z: place(table.lot.y), lines: 0, floors: 0, width: 0.62, height: 0.34, risk: null });
  const blocks = report.blocks.map((block) => ({ x: place(block.x * BLOCK) + (BLOCK - 1) / 2, z: place(block.y * BLOCK) + (BLOCK - 1) / 2, district: block.district === '(tables)' ? 'Tables' : block.district }));
  const groups = new Map<string, Block[]>();
  for (const block of blocks) groups.set(block.district, [...(groups.get(block.district) ?? []), block]);
  const districts = [...groups].map(([name, own]): District => {
    const x = own.reduce((sum, block) => sum + block.x, 0) / own.length;
    const z = own.reduce((sum, block) => sum + block.z, 0) / own.length;
    const nearest = own.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    return { name, x: nearest.x, z: nearest.z, top: nearest.z - BLOCK / 2, count: plots.filter((plot) => plot.district === name).length };
  });
  const xs = blocks.map((block) => block.x);
  const zs = blocks.map((block) => block.z);
  const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2 || 0, z: (Math.min(...zs) + Math.max(...zs)) / 2 || 0 };
  return { plots, blocks, districts, index: new Map(plots.map((plot, i) => [plot.id, i])), center, radius: Math.max(6, ...blocks.map((block) => Math.hypot(block.x - center.x, block.z - center.z) + 2.4)) };
}

/** Streets between two lots: out to the street, along it, and in again. */
export function streetPath(a: Plot, b: Plot): { x: number; z: number }[] {
  const lane = (value: number): number => {
    const period = BLOCK + GAP;
    return Math.round((value + GAP / 2 + 0.5) / period) * period - GAP / 2 - 0.5;
  };
  const x = lane((a.x * 2 + b.x) / 3);
  const z = lane((a.z + b.z) / 2);
  return [{ x: a.x, z: a.z }, { x, z: a.z }, { x, z }, { x: b.x, z }, { x: b.x, z: b.z }];
}
