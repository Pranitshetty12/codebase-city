// The one command that regenerates every table: node evaluation/tables.mjs
// Reads evaluation/results and docs/performance.json. Writes docs/EVALUATION_TABLES.md and data/evaluation.json.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const load = (set) => {
  const dir = join(root, 'evaluation/results', set);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => /^\w+\.json$/.test(name)).sort().map((name) => ({ row: read(`evaluation/results/${set}/${name}`), truth: read(`evaluation/results/${set}/${name.replace('.json', '.truth.json')}`) }));
};

/** Wilson score interval, 95%. */
function wilson(k, n) {
  if (n === 0) return null;
  const z = 1.959964;
  const p = k / n;
  const middle = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
}
const percent = (value) => `${Math.round(value * 100)}%`;
const share = (k, n) => (n === 0 ? 'none' : `${k} of ${n} (${percent(wilson(k, n)[0])} to ${percent(wilson(k, n)[1])})`);

function place(list, wanted) {
  const at = [...new Set(list)].findIndex((item) => (Array.isArray(wanted) ? wanted.includes(item) : item === wanted));
  return at < 0 ? Infinity : at + 1;
}

const tables = [];
const charts = [];
const summary = [];
const sets = { dev: load('dev'), 'held-out': load('held-out') };
const names = { dev: 'Development', 'held-out': 'Held out' };

for (const set of ['held-out', 'dev']) {
  const all = sets[set];
  if (all.length === 0) continue;
  const faulty = all.filter((item) => item.truth.fault);
  const clean = all.filter((item) => !item.truth.fault);
  const method = {
    'Codebase City': (item) => {
      const main = item.row.findings[0];
      const commits = main ? [...(main.confirmed ? [main.confirmed] : []), ...main.ranking] : [];
      return { commits, files: main?.buildings ?? [] };
    },
    'Newest commit': (item) => item.row.baselines.newest,
    'Most changed file': (item) => item.row.baselines.mostChanged,
    'Top stack frame': (item) => item.row.baselines.topFrame,
    'Error count list': (item) => item.row.baselines.errorCount,
  };
  const rows = Object.entries(method).map(([name, pick]) => {
    const commit = faulty.map((item) => place(pick(item).commits, item.truth.commit));
    const file = faulty.map((item) => place(pick(item).files, item.truth.files));
    const at = (list, n) => list.filter((value) => value <= n).length;
    return [name, share(at(commit, 1), faulty.length), share(at(commit, 3), faulty.length), faulty.length - at(commit, 3), share(at(file, 1), faulty.length), share(at(file, 3), faulty.length)];
  });
  charts.push({
    title: `${names[set]}: how often is the true commit ranked first?`, note: `${faulty.length} incidents with a fault. The line is the 95% interval.`, axis: 'share of incidents', from: 0, to: 1, percent: true,
    groups: [{ name: '', rows: Object.entries(method).map(([name, pick]) => {
      const k = faulty.filter((item) => place(pick(item).commits, item.truth.commit) === 1).length;
      const [low, high] = wilson(k, faulty.length);
      return { name, value: k / faulty.length, low, high, text: `${k} of ${faulty.length}`, own: name === 'Codebase City' };
    }) }],
  });
  tables.push({ title: `${names[set]}: is the true cause ranked first?`, note: `${faulty.length} incidents with a fault, as measured by the independent truth program. Counts with 95% intervals. The baselines see the same deploy.`, columns: ['Method', 'Commit 1st', 'Commit in top 3', 'Missed', 'File 1st', 'File in top 3'], rows });

  const confirmed = (item) => item.row.findings.filter((finding) => finding.label === 'CONFIRMED');
  const right = faulty.filter((item) => confirmed(item).some((finding) => finding.confirmed === item.truth.commit));
  const wrong = all.filter((item) => confirmed(item).some((finding) => finding.confirmed !== item.truth.commit));
  const labels = (list, label) => list.filter((item) => item.row.findings[0]?.label === label && !confirmed(item).length).length;
  const none = (list) => list.filter((item) => item.row.findings.length === 0).length;
  tables.push({
    title: `${names[set]}: what was confirmed?`, note: 'An incident counts once. A false confirmation is a CONFIRMED label on a commit that the truth program does not call the cause, or on an incident with no fault.',
    columns: ['Incidents', 'Confirmed, right commit', 'False confirmations', 'Likely', 'Unstable', 'Unknown', 'No finding'],
    rows: [
      [`${faulty.length} with a fault`, share(right.length, faulty.length), wrong.filter((item) => item.truth.fault).length, labels(faulty, 'LIKELY'), labels(faulty, 'UNSTABLE'), labels(faulty, 'UNKNOWN'), none(faulty)],
      [`${clean.length} without a fault`, 'not possible', wrong.filter((item) => !item.truth.fault).length, labels(clean, 'LIKELY'), labels(clean, 'UNSTABLE'), labels(clean, 'UNKNOWN'), none(clean)],
    ],
  });
  const tests = all.flatMap((item) => item.row.findings).filter((finding) => finding.test);
  const spans = all.reduce((sum, item) => sum + item.row.mapping.spans, 0);
  const lost = all.reduce((sum, item) => sum + item.row.mapping.unmapped, 0);
  tables.push({ title: `${names[set]}: tests and mapping`, note: 'A generated test counts as good when it was really run, failed on the commit and passed on its parent.', columns: ['Measure', 'Result'], rows: [['Generated tests that fail on the commit and pass on its parent', share(tests.filter((finding) => finding.test.onSuspect === 'failed' && finding.test.onParent === 'passed').length, tests.length)], ['Spans that could not be mapped to code', `${lost.toLocaleString('en-GB')} of ${spans.toLocaleString('en-GB')} (${percent(lost / spans)})`], ['Truth and author agree on whether there is a fault', share(all.filter((item) => item.truth.fault === Number(item.row.id.slice(1)) <= (set === 'dev' ? 21 : 11)).length, all.length)]] });
  const settled = all.filter((item) => (item.truth.seconds ?? 12) > 12);
  if (settled.length > 0) tables.at(-1).rows.push(['Claims the short truth run missed, settled by a longer one', `${settled.length}: ${settled.map((item) => `${item.row.id} ${item.truth.fault ? 'is a fault' : 'is not a fault'}`).join(', ')}`]);
  if (set === 'held-out') {
    const cause = faulty.filter((item) => place(method['Codebase City'](item).commits, item.truth.commit) === 1).length;
    summary.push(`On ${all.length} held-out incidents, run once after the engine was frozen, the true commit was ranked first in ${share(cause, faulty.length)} of those with a fault, and confirmed by replay in ${share(right.length, faulty.length)}. There ${wrong.length === 1 ? 'was 1 false confirmation' : `were ${wrong.length} false confirmations`}.`);
    const others = Object.entries(method).slice(1).map(([name, pick]) => [name, faulty.filter((item) => place(pick(item).commits, item.truth.commit) === 1).length]);
    const ahead = others.filter(([, count]) => count >= cause);
    if (ahead.length > 0) summary.push(`${ahead.map(([name, count]) => `The ${name.toLowerCase()} ranked the true commit first in ${count} of ${faulty.length}`).join('. ')}, ${ahead.some(([, count]) => count > cause) ? 'more than' : 'as many as'} Codebase City. The intervals overlap, and it confirms nothing.`);
  }
  const odd = all.filter((item) => item.truth.fault ? !right.includes(item) : item.row.findings.length > 0);
  if (odd.length > 0) tables.push({ title: `${names[set]}: every incident that did not go as hoped`, note: 'Faults that were not confirmed, and findings where there was no fault.', columns: ['Incident', 'Truth', 'Engine'], rows: odd.map((item) => [item.row.id, item.truth.fault ? `${item.truth.files.join(', ')} breaks ${Object.keys(item.truth.counts[item.truth.position].failed).join(', ')}` : 'no fault', item.row.findings.map((finding) => `${finding.label}: ${finding.cause}${finding.note ? ` (${finding.note})` : ''}`).join('; ') || 'no finding']) });
}

let cracksSentence = '';
if (existsSync(join(root, 'evaluation/results/backtest.json'))) {
  const backtest = read('evaluation/results/backtest.json');
  const ok = backtest.filter((item) => !item.error);
  const number = (value) => (Math.abs(value) < 0.005 ? '0.00' : value.toFixed(2));
  charts.push({
    title: 'Does the risk score find files that get fixed later?', note: 'AUC on the last quarter of each history. 0.5 is guessing. The line is the 95% interval.', axis: 'AUC', from: 0.3, to: 1, percent: false,
    groups: ok.map((item) => ({ name: item.name, rows: [['score', 'Risk score'], ['lines', 'Lines of code'], ['churn', 'Commit count'], ['random', 'Random']].map(([key, name]) => ({ name, value: item.auc[key].value, low: item.auc[key].interval[0], high: item.auc[key].interval[1], text: number(item.auc[key].value), own: key === 'score' })) })),
  });
  tables.push({
    title: 'Cracks: does the risk score find the files that get fixed later?', note: 'The last quarter of each history is the future. AUC is the chance that a file that was fixed later ranks above one that was not: 0.5 is guessing. Coverage was not measured for these repositories, so that part is unknown. Every attempt is listed.',
    columns: ['Repository', 'Files, fixed later', 'Risk score', 'Commit count', 'Lines of code', 'Random', 'Score minus commit count', 'Score minus lines'],
    rows: backtest.map((item) => item.error ? [item.name, `failed: ${item.error}`, '', '', '', '', '', ''] : [item.name, `${item.files}, ${item.fixedFiles}`, ...['score', 'churn', 'lines', 'random'].map((key) => `${number(item.auc[key].value)} (${number(item.auc[key].interval[0])} to ${number(item.auc[key].interval[1])})`), `${number(item.difference.churn[0])} to ${number(item.difference.churn[1])}`, `${number(item.difference.lines[0])} to ${number(item.difference.lines[1])}`]),
  });
  tables.push({ title: 'Cracks: fixed files among the top tenth', note: 'How many of the highest ranked 10% of files were fixed later.', columns: ['Repository', 'Risk score', 'Commit count', 'Lines of code', 'Random'], rows: ok.map((item) => [item.name, ...['score', 'churn', 'lines', 'random'].map((key) => `${item.top[key].hits} of ${item.top[key].files}`)]) });
  const beatsChurn = ok.filter((item) => item.difference.churn[0] > 0).length;
  const beatsLines = ok.filter((item) => item.difference.lines[0] > 0).length;
  const beatsRandom = ok.filter((item) => item.difference.random[0] > 0).length;
  cracksSentence = `The risk score beats random in ${beatsRandom} of ${ok.length} repositories, lines of code in ${beatsLines} and a plain commit count in ${beatsChurn}, counting only differences whose 95% interval is above zero.${beatsChurn < ok.length ? ' Where it does not beat a commit count, the commit count is the simpler choice.' : ''}`;
  summary.push(cracksSentence);
  tables.push({ title: 'Stable layout over 50 commits', note: 'Placements of files that stayed from one commit to the next, and how many of them moved.', columns: ['Repository', 'Placements', 'Moved here', 'Moved in a sorted grid'], rows: ok.map((item) => [item.name, item.drift.kept.toLocaleString('en-GB'), item.drift.moved, item.drift.gridMoved.toLocaleString('en-GB')]) });
}

tables.push({
  title: 'Effort: actions needed to reach each answer', note: 'Counted by the author on the hero incident, starting from an open tool. The comparison is a plain error log with a trace list, where a reader greps, opens traces and runs git. An action is a click, a key press, a command, or opening one record to read. Human speed is not measured yet.',
  columns: ['Question', 'Codebase City', 'Log and trace list', 'Model, plan or list: fewest actions'],
  rows: [
    ['What is failing, since when, and for whom?', '0 actions, 1 screen', '4 actions: filter errors, sort by time, open a trace, find the page that calls the route', 'Sentence and picture: 0. Model: 1. List: 1'],
    ['Which commit, and is that confirmed?', '1 action, 1 more screen', '7 actions and no confirmation: read the stack, blame the line, list the deploy, read 4 commits', 'Sentence: 0. Evidence page: 1'],
    ['Which 5 files are riskiest, and why?', '1 action, 1 screen', 'Not answered by logs', 'List: 1. Model: 2'],
    ['Does this change touch risky code?', '1 action, or 0 in a pull request', 'Not answered by logs', 'List: 1'],
    ['Where does this request go?', '1 action, 1 screen', '2 actions: find a trace, open it. Functions and files must be matched by hand', 'Ordered steps: 1. Model beside them: 1'],
  ],
});
if (existsSync(join(root, 'docs/performance.json'))) {
  const performance = read('docs/performance.json');
  tables.push({ title: 'Smoothness on a real graphics card', note: `${performance.find((item) => item.gpu)?.gpu ?? ''}. Installed Chrome at 1440 by 900 on a 120 Hz display, gaps between animation frames measured by a separate loop. Buildings come from the engine's model of microsoft/vscode; the moving requests are a load for the test and not recorded traffic.`, columns: ['Buildings', 'Action', 'Median gap', '95th percentile', 'Worst frame', 'Frames over 50 ms'], rows: performance.map((item) => [item.buildings.toLocaleString('en-GB'), item.action, `${item.median} ms`, `${item.p95} ms`, `${item.worst} ms`, item.over50]) });
}

const held = sets['held-out'].length > 0;
const data = {
  generatedAt: new Date().toISOString(),
  headline: held ? summary[0].split(', run once')[0] + ': read the counts, then the limits.' : 'The held-out incidents have not been run yet.',
  summary,
  charts,
  tables,
  limits: [
    'This is an author-made benchmark. The shop, its faults, its harmless commits and its load were written by the person who wrote the engine.',
    'Every fault is one small commit in one service. Faults from configuration, data, infrastructure or two commits together are not covered.',
    'Load is generated and lasts seconds, not days. Baselines in production are noisier.',
    'A fault that needs production data which is not in the seed cannot be replayed, and stays LIKELY.',
    'Human speed is not measured yet. The effort table counts actions and was counted by the author.',
    'The risk score uses commit messages to see past fixes, and the independent check uses them to see later ones. Projects that write other messages would look different.',
  ],
};
data.headline = held ? `The true commit was ranked first in ${tables[0].rows[0][1].split(' (')[0]} held-out incidents with a fault.` : data.headline;
writeFileSync(join(root, 'data/evaluation.json'), JSON.stringify(data));
const cell = (value) => String(value).replace(/\|/g, '\\|');
writeFileSync(join(root, 'docs/EVALUATION_TABLES.md'), `# Evaluation tables\n\nWritten by \`node evaluation/tables.mjs\`. Do not edit by hand.\n\n${summary.map((text) => `${text}\n`).join('\n')}\n${tables.map((table) => `## ${table.title}\n\n${table.note}\n\n| ${table.columns.join(' | ')} |\n| ${table.columns.map(() => '---').join(' | ')} |\n${table.rows.map((row) => `| ${row.map(cell).join(' | ')} |`).join('\n')}\n`).join('\n')}`);
console.log(tables.length, 'tables', summary);
