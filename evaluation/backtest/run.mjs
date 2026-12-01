// Time-split backtest of the risk score. The split and the rules are fixed here before any result is seen:
// the last quarter of the commits is the future, the score sees only what came before it, and every
// scorable file that existed at the split is ranked.
// node evaluation/backtest/run.mjs <out.json> <name=repo> ...
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyLayout, historyByFile, listTree, loadCity, measureDrift, nextLayout, readHistory, scoreRisk, sortedGrid } from '../../packages/analyzer/src/index.ts';

const [out, ...repos] = process.argv.slice(2);
const python = process.platform === 'win32' ? 'python' : 'python3';

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The chance that a file that was fixed later ranks above one that was not. Ties count half. */
function auc(items, key) {
  const sorted = [...items].sort((a, b) => a[key] - b[key]);
  let rankSum = 0;
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j < sorted.length && sorted[j][key] === sorted[i][key]) j++;
    const rank = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (sorted[k].fixed) rankSum += rank;
    i = j;
  }
  const positives = sorted.filter((item) => item.fixed).length;
  const negatives = sorted.length - positives;
  return positives === 0 || negatives === 0 ? null : (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives);
}

function topTenth(items, key) {
  const k = Math.max(1, Math.round(items.length / 10));
  const top = [...items].sort((a, b) => b[key] - a[key] || (a.path < b.path ? -1 : 1)).slice(0, k);
  return { files: k, hits: top.filter((item) => item.fixed).length };
}

const results = [];
for (const spec of repos) {
  const [name, repo] = spec.split('=');
  try {
    const all = await readHistory(repo, 'HEAD', { limit: 50_000 });
    const split = all[Math.floor(all.length / 4)];
    const { model } = await loadCity(repo, split.hash);
    const past = await readHistory(repo, split.hash, { limit: 50_000 });
    const risks = scoreRisk(model, historyByFile(past), null, Date.parse(split.date));
    const truth = JSON.parse(execFileSync(python, [join(import.meta.dirname, 'later_fixes.py'), repo, split.hash], { encoding: 'utf8', maxBuffer: 1e8 }));
    const lines = new Map(model.buildings.map((building) => [building.id, building.lines]));
    const byFile = historyByFile(past);
    const next = random(2026);
    const items = risks.map((risk) => ({ path: risk.id, score: risk.score, lines: lines.get(risk.id), churn: byFile.get(risk.id)?.commits.length ?? 0, random: next(), fixed: truth.fixes[risk.id] !== undefined }));
    const keys = ['score', 'churn', 'lines', 'random'];
    const aucs = Object.fromEntries(keys.map((key) => [key, auc(items, key)]));
    const samples = keys.map(() => []);
    const differences = { churn: [], lines: [], random: [] };
    for (let b = 0; b < 1000; b++) {
      const sample = Array.from({ length: items.length }, () => items[Math.floor(next() * items.length)]);
      const values = keys.map((key) => auc(sample, key));
      if (values.some((value) => value === null)) continue;
      values.forEach((value, i) => samples[i].push(value));
      for (const key of Object.keys(differences)) differences[key].push(values[0] - values[keys.indexOf(key)]);
    }
    const interval = (list) => {
      const sorted = [...list].sort((a, b) => a - b);
      return [sorted[Math.floor(sorted.length * 0.025)], sorted[Math.floor(sorted.length * 0.975)]];
    };
    // Layout drift over the newest 50 commits.
    let layout = emptyLayout();
    let grid = null;
    const drift = { kept: 0, moved: 0, gridMoved: 0 };
    for (const commit of all.slice(0, 51).reverse()) {
      const paths = (await listTree(repo, commit.hash)).map((entry) => entry.path).filter((path) => /\.[cm]?tsx?$/.test(path));
      const renames = new Map(commit.files.filter((file) => file.from).map((file) => [file.path, file.from]));
      const now = nextLayout(layout, paths, renames);
      const sorted = sortedGrid(paths);
      if (grid) {
        const a = measureDrift(layout.lots, now.lots, renames);
        drift.kept += a.kept;
        drift.moved += a.moved;
        drift.gridMoved += measureDrift(grid, sorted, renames).moved;
      }
      layout = now;
      grid = sorted;
    }
    results.push({
      name, head: all[0].hash, split: split.hash, splitDate: split.date, commits: all.length, laterCommits: truth.later, laterFixes: truth.fixCommits, files: items.length, fixedFiles: items.filter((item) => item.fixed).length,
      auc: Object.fromEntries(keys.map((key, i) => [key, { value: aucs[key], interval: interval(samples[i]) }])), difference: Object.fromEntries(Object.entries(differences).map(([key, list]) => [key, interval(list)])),
      top: Object.fromEntries(keys.map((key) => [key, topTenth(items, key)])), drift,
    });
    console.log(name, items.length, 'files', JSON.stringify(aucs), JSON.stringify(results.at(-1).difference), JSON.stringify(drift));
  } catch (error) {
    results.push({ name, error: error.message.slice(0, 300) });
    console.log(name, 'failed:', error.message.slice(0, 200));
  }
}
writeFileSync(out, JSON.stringify(results, null, 1));
