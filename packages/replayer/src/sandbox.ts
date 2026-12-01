import { randomBytes } from 'node:crypto';
import { docker, dockerOk } from './docker.ts';
import { tar } from './tar.ts';
import type { TarEntry } from './tar.ts';

const POSTGRES = 'postgres:17-alpine';
const LABEL = 'codecity.run';

export interface Limits {
  memory: string;
  cpus: string;
  pids: number;
  seconds: number;
}

export const LIMITS: Limits = { memory: '640m', cpus: '1.5', pids: 160, seconds: 1200 };

/** The flags every container that runs project code gets. */
export function isolationFlags(run: string, network: string, limits: Limits = LIMITS): string[] {
  return [
    '--label', `${LABEL}=${run}`,
    '--network', network,
    '--user', '1000:1000',
    '--read-only',
    '--tmpfs', '/work:rw,exec,nosuid,nodev,size=256m,uid=1000,gid=1000',
    '--tmpfs', '/tmp:rw,nosuid,nodev,size=96m,uid=1000,gid=1000',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--memory', limits.memory,
    '--memory-swap', limits.memory,
    '--cpus', limits.cpus,
    '--pids-limit', String(limits.pids),
    '--ulimit', 'nofile=1024:1024',
    '--ulimit', 'core=0',
    '--ipc', 'private',
    '--init',
    '--env', 'HOME=/tmp',
    '--env', 'TZ=UTC',
  ];
}

const live = new Set<string>();
const secret = (): string => randomBytes(18).toString('hex');

/** One version of the project with its own network and its own Postgres. */
export class Sandbox {
  readonly run = randomBytes(5).toString('hex');
  readonly #admin = secret();
  readonly #password = secret();
  #databases = 0;

  constructor() {
    live.add(this.run);
  }

  name(part: string): string {
    return `codecity-${this.run}-${part}`;
  }

  async start(image: string, files: readonly TarEntry[]): Promise<void> {
    await dockerOk(['network', 'create', '--internal', '--label', `${LABEL}=${this.run}`, this.name('net')]);
    await dockerOk(['run', '-d', '--name', this.name('app'), ...isolationFlags(this.run, this.name('net')), image, 'sleep', String(LIMITS.seconds)], { timeoutMs: 180_000 });
    await dockerOk(['exec', '-i', this.name('app'), 'tar', '-xf', '-', '-C', '/work', '--no-same-owner', '--no-same-permissions'], { input: tar(files) });
    // A real folder of links: tools may write their caches beside the read-only packages.
    await dockerOk(['exec', this.name('app'), 'sh', '-c', 'mkdir /work/node_modules && ln -s /deps/node_modules/* /work/node_modules/ 2>/dev/null; ln -s /deps/node_modules/.bin /work/node_modules/.bin']);
  }

  /** Runs one command as the project's user. The time limit is enforced inside the container. */
  exec(command: readonly string[], options: { env?: Record<string, string>; seconds?: number; input?: string } = {}) {
    const env = Object.entries(options.env ?? {}).flatMap(([key, value]) => ['--env', `${key}=${value}`]);
    const seconds = options.seconds ?? 60;
    return docker(['exec', '-i', ...env, this.name('app'), 'timeout', '-k', '2', String(seconds), ...command], {
      timeoutMs: (seconds + 15) * 1000, maxBytes: 8_000_000, ...(options.input === undefined ? {} : { input: options.input }),
    });
  }

  /** Starts Postgres and prepares one template that every run copies. */
  async startDatabase(scripts: readonly string[]): Promise<void> {
    await dockerOk(
      [
        'run', '-d', '--name', this.name('db'), '--label', `${LABEL}=${this.run}`, '--network', this.name('net'), '--network-alias', 'db',
        '--memory', '320m', '--pids-limit', '200', '--security-opt', 'no-new-privileges', '--tmpfs', '/var/lib/postgresql/data:rw,size=400m',
        '--env', `POSTGRES_PASSWORD=${this.#admin}`, POSTGRES,
        '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off', '-c', 'shared_buffers=32MB', '-c', 'max_connections=60', '-c', 'autovacuum=off',
      ],
      { timeoutMs: 180_000 },
    );
    for (let attempt = 0; ; attempt++) {
      // The image restarts once while it starts up; TCP only answers after that.
      const probe = await docker(['exec', '-e', `PGPASSWORD=${this.#admin}`, this.name('db'), 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-c', 'select 1'], { timeoutMs: 10_000 });
      if (probe.code === 0) break;
      if (attempt > 100) throw new Error('The replay database did not start');
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    await this.#psql('postgres', this.#admin, 'postgres', `CREATE ROLE app LOGIN PASSWORD '${this.#password}' NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 30;
CREATE DATABASE tpl OWNER app;
REVOKE ALL ON DATABASE tpl FROM PUBLIC;`, false);
    for (const script of scripts) await this.#psql('app', this.#password, 'tpl', script, true);
  }

  async #psql(user: string, password: string, database: string, script: string, restricted: boolean): Promise<string> {
    // \restrict stops psql meta commands such as \! inside untrusted SQL.
    const input = restricted ? `\\restrict ${randomBytes(12).toString('hex')}\n${script}\n` : script;
    return dockerOk(
      ['exec', '-i', '--user', '65534', '-e', `PGPASSWORD=${password}`, '-e', 'PGOPTIONS=-c statement_timeout=60000', this.name('db'), 'psql', '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-U', user, database],
      { input, timeoutMs: 120_000 },
    );
  }

  /** A new database, identical to every other one this sandbox hands out. */
  async newDatabase(): Promise<{ name: string; url: string }> {
    const name = `run_${++this.#databases}`;
    await this.#psql('postgres', this.#admin, 'postgres', `CREATE DATABASE ${name} TEMPLATE tpl OWNER app;\nREVOKE ALL ON DATABASE ${name} FROM PUBLIC;`, false);
    return { name, url: `postgresql://app:${this.#password}@db:5432/${name}` };
  }

  async dropDatabase(name: string): Promise<void> {
    await this.#psql('postgres', this.#admin, 'postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE);`, false);
  }

  async close(): Promise<void> {
    await removeRun(this.run);
    live.delete(this.run);
  }
}

/** Removes everything this process started. Used when it is interrupted. */
export async function removeOwnRuns(): Promise<void> {
  for (const run of live) await removeRun(run);
}

/** Removes every container and network of one run. Safe to repeat. */
export async function removeRun(run: string): Promise<void> {
  const filter = ['--filter', `label=${LABEL}=${run}`];
  const containers = (await docker(['ps', '-aq', ...filter])).stdout.split('\n').filter(Boolean);
  if (containers.length > 0) await docker(['rm', '-f', '-v', ...containers]);
  const networks = (await docker(['network', 'ls', '-q', ...filter])).stdout.split('\n').filter(Boolean);
  for (const network of networks) await docker(['network', 'rm', network]);
}

/** Removes what crashed runs left behind. */
export async function removeStaleRuns(olderThanSeconds = LIMITS.seconds + 300): Promise<number> {
  const out = (await docker(['ps', '-a', '--filter', `label=${LABEL}`, '--format', `{{.Label "${LABEL}"}} {{.ID}}`])).stdout;
  const stale = new Set<string>();
  for (const line of out.split('\n').filter(Boolean)) {
    const [run, id] = line.split(' ');
    const created = (await docker(['inspect', '-f', '{{.Created}}', id!])).stdout.trim();
    if (Date.now() - Date.parse(created) > olderThanSeconds * 1000) stale.add(run!);
  }
  for (const run of stale) await removeRun(run);
  return stale.size;
}
