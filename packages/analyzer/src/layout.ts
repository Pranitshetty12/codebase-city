import { folderOf } from './paths.ts';

export interface Cell {
  x: number;
  y: number;
}

/**
 * A layout that is carried from one commit to the next.
 * The plane is divided into square blocks with streets between them. A district owns blocks and
 * a building owns one lot in a block. Once given, a lot is only given up when its file leaves.
 */
export interface Layout {
  /** Building path to its lot, in lot units. */
  lots: Map<string, Cell>;
  /** Block key to the district that owns it. */
  blocks: Map<string, string>;
}

/** Lots along one side of a block. */
export const BLOCK = 3;
const PER_BLOCK = BLOCK * BLOCK;

const blockKey = (x: number, y: number): string => `${x},${y}`;
export const blockOf = (lot: Cell): Cell => ({ x: Math.floor(lot.x / BLOCK), y: Math.floor(lot.y / BLOCK) });
const parse = (key: string): Cell => {
  const [x, y] = key.split(',').map(Number);
  return { x: x!, y: y! };
};

export const emptyLayout = (): Layout => ({ lots: new Map(), blocks: new Map() });

/** The free block nearest a point, with ties broken the same way every time. */
function nearestFree(blocks: ReadonlyMap<string, string>, near: Cell): Cell {
  for (let radius = 0; ; radius++) {
    let best: { cell: Cell; distance: number } | null = null;
    for (let x = Math.floor(near.x) - radius; x <= Math.floor(near.x) + radius + 1; x++) {
      for (let y = Math.floor(near.y) - radius; y <= Math.floor(near.y) + radius + 1; y++) {
        if (blocks.has(blockKey(x, y))) continue;
        const distance = (x - near.x) ** 2 + (y - near.y) ** 2;
        if (!best || distance < best.distance - 1e-9) best = { cell: { x, y }, distance };
      }
    }
    if (best && best.distance <= radius * radius + 1) return best.cell;
  }
}

/** How close two folders are: the number of leading parts they share. */
function shared(a: string, b: string): number {
  const x = a.split('/');
  const y = b.split('/');
  let count = 0;
  while (count < x.length && count < y.length && x[count] === y[count]) count++;
  return count;
}

/** Where a new block for a district should go: by its own blocks, or else by its nearest relatives. */
function anchor(layout: Layout, district: string): Cell {
  let best = -1;
  let cells: Cell[] = [];
  for (const [key, owner] of layout.blocks) {
    const closeness = owner === district ? Infinity : shared(owner, district);
    if (closeness > best) {
      best = closeness;
      cells = [];
    }
    if (closeness === best) cells.push(parse(key));
  }
  if (cells.length === 0) return { x: 0, y: 0 };
  return { x: cells.reduce((sum, cell) => sum + cell.x, 0) / cells.length, y: cells.reduce((sum, cell) => sum + cell.y, 0) / cells.length };
}

/**
 * Places the files of the next commit. Files that stay keep their lots. A renamed file keeps its lot
 * when it stays in its folder. New files take free lots in their own district first.
 */
export function nextLayout(previous: Layout, paths: readonly string[], renames: ReadonlyMap<string, string> = new Map()): Layout {
  const layout: Layout = { lots: new Map(), blocks: new Map(previous.blocks) };
  const wanted = [...paths].sort();
  const unplaced: string[] = [];
  for (const path of wanted) {
    const from = renames.get(path);
    const old = previous.lots.get(path) ?? (from !== undefined && folderOf(from) === folderOf(path) ? previous.lots.get(from) : undefined);
    if (old) layout.lots.set(path, old);
    else unplaced.push(path);
  }
  // A block that no longer holds anything goes back to open land.
  const used = new Set([...layout.lots.values()].map((lot) => blockKey(blockOf(lot).x, blockOf(lot).y)));
  for (const key of layout.blocks.keys()) if (!used.has(key)) layout.blocks.delete(key);

  const taken = new Set([...layout.lots.values()].map((lot) => blockKey(lot.x, lot.y)));
  const groups = new Map<string, string[]>();
  for (const path of unplaced) groups.set(folderOf(path), [...(groups.get(folderOf(path)) ?? []), path]);
  // Larger districts first, so that they stay in one piece.
  const order = [...groups].sort((a, b) => (previous.blocks.size === 0 ? b[1].length - a[1].length : 0) || (a[0] < b[0] ? -1 : 1));
  for (const [district, files] of order) {
    const own = [...layout.blocks].filter(([, owner]) => owner === district).map(([key]) => parse(key));
    const free: Cell[] = [];
    const open = (block: Cell): void => {
      for (let y = 0; y < BLOCK; y++) {
        for (let x = 0; x < BLOCK; x++) {
          const lot = { x: block.x * BLOCK + x, y: block.y * BLOCK + y };
          if (!taken.has(blockKey(lot.x, lot.y))) free.push(lot);
        }
      }
    };
    own.forEach(open);
    for (const file of files) {
      if (free.length === 0) {
        const block = nearestFree(layout.blocks, anchor(layout, district));
        layout.blocks.set(blockKey(block.x, block.y), district);
        open(block);
      }
      const lot = free.shift()!;
      taken.add(blockKey(lot.x, lot.y));
      layout.lots.set(file, lot);
    }
  }
  return layout;
}

export interface Drift {
  /** Files in both commits, following renames. */
  kept: number;
  moved: number;
  /** Sum of distances in lots. */
  distance: number;
}

export function measureDrift(before: ReadonlyMap<string, Cell>, after: ReadonlyMap<string, Cell>, renames: ReadonlyMap<string, string> = new Map()): Drift {
  const drift: Drift = { kept: 0, moved: 0, distance: 0 };
  for (const [path, now] of after) {
    const old = before.get(path) ?? before.get(renames.get(path) ?? '');
    if (!old) continue;
    drift.kept++;
    const distance = Math.hypot(now.x - old.x, now.y - old.y);
    if (distance > 0.001) {
      drift.moved++;
      drift.distance += distance;
    }
  }
  return drift;
}

/** The share of claimed lots that hold a building. Lower means the city is more spread out. */
export function occupancy(layout: Layout): number {
  return layout.blocks.size === 0 ? 1 : layout.lots.size / (layout.blocks.size * PER_BLOCK);
}

/** The usual alternative, for comparison: sort everything and fill a square grid. */
export function sortedGrid(paths: readonly string[]): Map<string, Cell> {
  const side = Math.ceil(Math.sqrt(paths.length));
  return new Map([...paths].sort().map((path, i) => [path, { x: i % side, y: Math.floor(i / side) }]));
}
