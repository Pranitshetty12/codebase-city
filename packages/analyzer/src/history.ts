import { git } from './git.ts';

export interface FileChange {
  path: string;
  /** The path before this commit, when the commit moved the file. */
  from: string | null;
  added: number;
  deleted: number;
}

export interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  subject: string;
  isFix: boolean;
  files: FileChange[];
}

const NOT_A_FIX = /^(?:docs?|chore|test|tests|style|ci|build|refactor)(?:\([^)]*\))?!?:|\btypos?\b|\blint\b|\bformatting\b/i;
const A_FIX = /\b(?:fix(?:e[sd])?|bug(?:fix)?|hotfix|regression|crash(?:es)?|defect)\b/i;

export const isFixMessage = (subject: string): boolean => A_FIX.test(subject) && !NOT_A_FIX.test(subject);

/** Commits reachable from a revision, newest first, with the files each one changed. Merges are left out. */
export async function readHistory(repo: string, revision: string, options: { limit?: number; range?: string; prefix?: string } = {}): Promise<CommitInfo[]> {
  const prefix = options.prefix ? `${options.prefix}/` : '';
  const out = (
    await git(repo, [
      'log', '-z', '--numstat', '-M', '--no-merges', '--no-color', '--no-ext-diff', '--no-textconv', `--max-count=${options.limit ?? 20_000}`,
      '--format=%x01%H%x02%aN%x02%cI%x02%s', '--end-of-options', options.range ?? revision, '--', ...(prefix ? [prefix] : []),
    ])
  ).toString('utf8');
  const commits: CommitInfo[] = [];
  for (const block of out.split('\x01').slice(1)) {
    const end = block.search(/[\0\n]/);
    const [hash = '', author = '', date = '', subject = ''] = (end < 0 ? block : block.slice(0, end)).split('\x02');
    const tokens = end < 0 ? [] : block.slice(end).split('\0').map((token) => token.replace(/^\n+/, '')).filter(Boolean);
    const files: FileChange[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(tokens[i]!);
      if (!match) continue;
      let path = match[3]!;
      let from: string | null = null;
      if (path === '') {
        from = tokens[++i] ?? '';
        path = tokens[++i] ?? '';
      }
      if (!path.startsWith(prefix)) continue;
      files.push({ path: path.slice(prefix.length), from: from === null ? null : from.startsWith(prefix) ? from.slice(prefix.length) : null, added: Number(match[1]) || 0, deleted: Number(match[2]) || 0 });
    }
    commits.push({ hash, author: author.slice(0, 80), date, subject: subject.slice(0, 200), isFix: isFixMessage(subject), files });
  }
  return commits;
}

export interface FileHistory {
  commits: { hash: string; date: string; author: string; subject: string; isFix: boolean; lines: number }[];
}

/** History by the path each file has now. Older names are followed back through moves. */
export function historyByFile(commits: readonly CommitInfo[]): Map<string, FileHistory> {
  const now = new Map<string, string>();
  const result = new Map<string, FileHistory>();
  for (const commit of commits) {
    for (const change of commit.files) {
      const current = now.get(change.path) ?? change.path;
      const entry = result.get(current) ?? { commits: [] };
      entry.commits.push({ hash: commit.hash, date: commit.date, author: commit.author, subject: commit.subject, isFix: commit.isFix, lines: change.added + change.deleted });
      result.set(current, entry);
      if (change.from) now.set(change.from, current);
    }
  }
  return result;
}

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
}

export interface FileDiff {
  path: string;
  from: string | null;
  hunks: Hunk[];
  /** The changed lines, with + and - signs. Cut when long. */
  patch: string;
}

const MAX_PATCH = 6000;

/** What changed between two commits, as hunks. A null base means the first parent. */
export async function readDiff(repo: string, base: string | null, head: string, prefix = ''): Promise<FileDiff[]> {
  const args = base === null ? ['diff-tree', '-r', '--root', '-p', head] : ['diff', base, head];
  const out = (await git(repo, [args[0]!, '-M', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', ...args.slice(1)])).toString('utf8');
  const diffs: FileDiff[] = [];
  const inside = prefix ? `${prefix}/` : '';
  let current: FileDiff | null = null;
  let oldPath: string | null = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = null;
      oldPath = null;
    } else if (line.startsWith('--- ')) oldPath = line === '--- /dev/null' ? null : line.slice(6).replace(/\t$/, '');
    else if (line.startsWith('+++ ')) {
      const path = line === '+++ /dev/null' ? oldPath : line.slice(6).replace(/\t$/, '');
      if (path?.startsWith(inside)) {
        current = { path: path.slice(inside.length), from: oldPath && oldPath !== path && oldPath.startsWith(inside) ? oldPath.slice(inside.length) : null, hunks: [], patch: '' };
        diffs.push(current);
      }
    } else if (current) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (match) current.hunks.push({ oldStart: Number(match[1]), oldLines: Number(match[2] ?? 1), newStart: Number(match[3]), newLines: Number(match[4] ?? 1) });
      if (/^[-+@]/.test(line) && current.patch.length < MAX_PATCH) current.patch += `${match ? match[0] : line.slice(0, 400)}\n`;
    }
  }
  return diffs;
}
