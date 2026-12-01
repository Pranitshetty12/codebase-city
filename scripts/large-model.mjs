// Builds city models of three sizes from a large repository, for the graphics measurement only.
// node scripts/large-model.mjs <repository> <out.json>
import { writeFileSync } from 'node:fs';
import { emptyLayout, loadCity, nextLayout } from '../packages/analyzer/src/index.ts';

const [repo, out] = process.argv.slice(2);
const { model } = await loadCity(repo, 'HEAD');
console.log(model.buildings.length, 'files in the repository');
const sizes = {};
for (const count of [500, 2000, 5000]) {
  const buildings = model.buildings.slice(0, count);
  const layout = nextLayout(emptyLayout(), buildings.map((item) => item.path));
  const ids = new Set(buildings.map((item) => item.id));
  const links = new Map();
  for (const edge of model.edges) if (edge.kind === 'imports' && ids.has(edge.from) && ids.has(edge.to)) links.set(edge.from, [...(links.get(edge.from) ?? []), edge.to]);
  const patterns = [];
  for (const start of links.keys()) {
    const path = [start];
    while (path.length < 9) {
      const next = (links.get(path.at(-1)) ?? []).find((id) => !path.includes(id));
      if (!next) break;
      path.push(next);
    }
    if (path.length >= 4) patterns.push(path);
    if (patterns.length >= 400) break;
  }
  // Enough starts per second to keep about a thousand requests moving at four times speed.
  const moves = Array.from({ length: 20_000 }, (_, i) => [Math.round(i * 3), i % Math.max(1, patterns.length), i % 17 === 0 ? 1 : 0]);
  sizes[count] = {
    buildings: buildings.map((item) => ({ ...item, functions: item.functions.slice(0, 12), exports: [], lot: layout.lots.get(item.path), uncovered: null })),
    blocks: [...layout.blocks].map(([key, district]) => ({ x: Number(key.split(',')[0]), y: Number(key.split(',')[1]), district })),
    risks: buildings.filter((_, i) => i % 9 === 0).map((item, i) => ({ id: item.id, score: 60 + (i % 40), range: [0, 100], parts: [], functions: [], why: '', recent: [] })),
    patterns, moves,
  };
  console.log(count, 'asked', buildings.length, 'buildings', patterns.length, 'paths');
}
writeFileSync(out, JSON.stringify({ sizes }));
