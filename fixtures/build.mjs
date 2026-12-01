// Builds the demo git repository, and incident commits on top of it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HISTORY } from './history.mjs';

export const SHOP = fileURLToPath(new URL('../demo-shop/', import.meta.url));
const FIRST_DAY = Date.UTC(2026, 7, 3, 9, 0, 0);
const HOUR = 3_600_000;

const gitIn = (dir) => (args, date, by) =>
  execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-C', dir, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}), ...(by ? person(by) : {}) },
  }).trim();

function person(name) {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}@example.test`;
  return { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
}

/** Replaces text that must appear exactly once. */
export function replaceOnce(content, before, after, label) {
  const first = content.indexOf(before);
  if (first < 0 || content.indexOf(before, first + 1) >= 0) throw new Error(`${label}: expected exactly one ${JSON.stringify(before.slice(0, 80))}`);
  return content.slice(0, first) + after + content.slice(first + before.length);
}

function shopFiles() {
  return execFileSync('git', ['-C', SHOP, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
}

const write = (dir, file, content) => {
  const path = join(dir, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

/** Builds the shop's history. Returns the hash of every commit, oldest first. */
export function buildRepo(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const git = gitIn(dir);
  git(['init', '-q', '-b', 'main']);
  const all = shopFiles();
  const final = new Map(all.map((file) => [file, readFileSync(join(SHOP, file), 'utf8').replace(/\r\n/g, '\n')]));
  const current = new Map(final);
  for (const step of [...HISTORY].reverse()) {
    for (const [file, before, after] of [...(step.edits ?? [])].reverse()) current.set(file, replaceOnce(current.get(file), after, before, `rewind ${step.msg}`));
  }
  const added = new Set();
  const hashes = [];
  let at = FIRST_DAY;
  HISTORY.forEach((step, i) => {
    for (const pattern of step.add ?? []) {
      const files = all.filter((file) => (pattern.endsWith('/') ? file.startsWith(pattern) : file === pattern)).filter((file) => !added.has(file));
      if (files.length === 0) throw new Error(`${step.msg}: ${pattern} adds nothing`);
      for (const file of files) {
        write(dir, file, current.get(file));
        added.add(file);
      }
    }
    for (const [file, before, after] of step.edits ?? []) {
      if (!added.has(file)) throw new Error(`${step.msg}: ${file} does not exist yet`);
      current.set(file, replaceOnce(current.get(file), before, after, step.msg));
      write(dir, file, current.get(file));
    }
    at += (30 + ((i * 17) % 40)) * HOUR;
    git(['add', '-A']);
    git(['commit', '-q', '-m', step.msg], new Date(at).toISOString(), step.by);
    hashes.push(git(['rev-parse', 'HEAD']));
  });
  const skipped = new Set(['prisma/mkseed.mjs']);
  for (const file of all) {
    if (skipped.has(file)) continue;
    if (!added.has(file)) throw new Error(`${file} is never added by the history`);
    if (current.get(file) !== final.get(file)) throw new Error(`${file} does not end as it is in demo-shop`);
  }
  return hashes;
}

/** Adds an incident's commits on a branch. Returns base first, then one hash per commit. */
export function addIncident(dir, incident) {
  const git = gitIn(dir);
  git(['checkout', '-q', '-f', '-B', `incident/${incident.id}`, 'main']);
  const hashes = [git(['rev-parse', 'HEAD'])];
  let at = Date.parse(git(['log', '-1', '--format=%cI']));
  incident.commits.forEach((commit, i) => {
    for (const [file, before, after] of commit.edits) {
      const content = before === null ? after : replaceOnce(readFileSync(join(dir, file), 'utf8'), before, after, `${incident.id}: ${commit.msg}`);
      write(dir, file, content);
    }
    at += (1 + ((i * 5) % 7)) * HOUR;
    git(['add', '-A']);
    git(['commit', '-q', '-m', commit.msg], new Date(at).toISOString(), commit.by ?? 'Tom Okoro');
    hashes.push(git(['rev-parse', 'HEAD']));
  });
  return hashes;
}

/** Writes one commit's files into a folder, without touching the repository's working tree. */
export function exportCommit(dir, hash, target) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const git = gitIn(dir);
  const files = git(['ls-tree', '-r', '--name-only', hash]).split('\n');
  for (const file of files) write(target, file, execFileSync('git', ['-C', dir, 'show', `${hash}:${file}`]));
}

if (import.meta.main) {
  const dir = process.argv[2] ?? fileURLToPath(new URL('../.codecity/demo-repo', import.meta.url));
  console.log(`${buildRepo(dir).length} commits in ${dir}`);
  for (const file of readdirSync(new URL('incidents', import.meta.url))) {
    if (file !== 'demo.mjs') continue;
    const { INCIDENTS } = await import(`./incidents/${file}`);
    for (const incident of INCIDENTS) addIncident(dir, incident);
  }
  gitIn(dir)(['checkout', '-q', '-f', 'main']);
}
