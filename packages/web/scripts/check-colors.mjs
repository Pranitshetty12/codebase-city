// Checks every color by computation: contrast of text, and how far apart the marks are for normal
// vision and for three kinds of color blindness. Exits with 1 when a rule is broken.
import { readFileSync } from 'node:fs';

const tokens = JSON.parse(readFileSync(new URL('../src/tokens.json', import.meta.url), 'utf8'));
const channel = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
export const linear = (hex) => [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16) / 255));
const luminance = (hex) => linear(hex).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// Machado, Oliveira and Fernandes 2009, severity 1.
const CVD = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const see = (rgb, matrix) => matrix.map((row) => Math.min(1, Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])));
const oklab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
export const distance = (a, b, kind) => 100 * Math.hypot(...oklab(see(linear(a), CVD[kind])).map((value, i) => value - oklab(see(linear(b), CVD[kind]))[i]));

export function check() {
  const rows = [];
  for (const [theme, t] of Object.entries(tokens)) {
    for (const surface of ['ground', 'panel', 'raised']) {
      for (const [ink, needed] of [['ink', 7], ['ink2', 4.5], ['ink3', 4.5], ['plan', 4.5]]) rows.push({ theme, rule: `${ink} on ${surface}`, value: contrast(t[ink], t[surface]), needed });
      rows.push({ theme, rule: `fire mark on ${surface}`, value: contrast(t.fire, t[surface]), needed: 3 });
    }
    for (const mark of ['fire', 'window', 'plan']) if (mark !== 'fire') rows.push({ theme, rule: `${mark} mark on ground`, value: contrast(t[mark], t.ground), needed: 3 });
    const marks = ['fire', 'window', 'plan', 'card', 'fog'];
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        for (const kind of Object.keys(CVD)) rows.push({ theme, rule: `${marks[i]} apart from ${marks[j]} (${kind})`, value: distance(t[marks[i]], t[marks[j]], kind), needed: kind === 'normal' ? 15 : 8 });
      }
    }
  }
  return rows.map((row) => ({ ...row, value: Math.round(row.value * 10) / 10, ok: row.value >= row.needed }));
}

if (import.meta.main) {
  const rows = check();
  const bad = rows.filter((row) => !row.ok);
  for (const row of process.argv.includes('--all') ? rows : bad) console.log(row.ok ? 'ok  ' : 'FAIL', row.theme, row.rule, row.value, `needs ${row.needed}`);
  console.log(`${rows.length - bad.length} of ${rows.length} color checks pass`);
  if (bad.length > 0) process.exit(1);
}
