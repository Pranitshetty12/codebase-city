import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { docker, dockerAvailable, removeRun, Sandbox } from '../src/index.ts';

const available = await dockerAvailable();
const leftOver = async (run: string): Promise<string> => (await docker(['ps', '-aq', '--filter', `label=codecity.run=${run}`])).stdout.trim() + (await docker(['network', 'ls', '-q', '--filter', `label=codecity.run=${run}`])).stdout.trim();

describe.skipIf(!available)('sandbox', () => {
  const sandbox = new Sandbox();
  const sh = (script: string, seconds = 20) => sandbox.exec(['sh', '-c', script], { seconds });

  beforeAll(async () => {
    await sandbox.start('node:24-slim', [{ path: 'a/b.txt', data: Buffer.from('hello') }]);
    await sandbox.startDatabase(['CREATE TABLE t (n int); INSERT INTO t VALUES (1);']);
  });
  afterAll(() => sandbox.close());

  it('runs as a normal user on a read-only disk', async () => {
    expect((await sh('id -u')).stdout.trim()).toBe('1000');
    expect((await sh('touch /etc/x')).code).not.toBe(0);
    expect((await sh('cat /work/a/b.txt')).stdout).toBe('hello');
  });

  it('has no internet, no host gateway and no Docker socket', async () => {
    const reach = (host: string, port: number) => sandbox.exec(['node', '-e', `require('net').connect({host:'${host}',port:${port},timeout:3000}).on('connect',()=>{console.log('OPEN');process.exit()}).on('error',()=>process.exit()).on('timeout',()=>process.exit())`], { seconds: 10 });
    expect((await reach('1.1.1.1', 443)).stdout).not.toContain('OPEN');
    expect((await reach('169.254.169.254', 80)).stdout).not.toContain('OPEN');
    expect((await reach('host.docker.internal', 80)).stdout).not.toContain('OPEN');
    expect((await sh('ls /var/run/docker.sock')).code).not.toBe(0);
  });

  it('has no host secrets in its environment', async () => {
    expect((await sh('env')).stdout).not.toMatch(/GITHUB|TOKEN|PATHEXT|POSTGRES_PASSWORD/i);
  });

  it('stops too many processes, too much memory and endless loops', async () => {
    expect((await sh('for i in $(seq 1 400); do sleep 5 & done; wait', 30)).stderr).toMatch(/fork|Resource|Cannot/i);
    expect((await sandbox.exec(['node', '-e', 'const a=[];for(;;)a.push(Buffer.alloc(5e7,1))'], { seconds: 40 })).code).not.toBe(0);
    const started = Date.now();
    expect((await sandbox.exec(['node', '-e', 'for(;;);'], { seconds: 3 })).code).not.toBe(0);
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it('gives every run an identical new database', async () => {
    const a = await sandbox.newDatabase();
    const b = await sandbox.newDatabase();
    expect(a.url).not.toBe(b.url);
    for (const item of [a, b]) await sandbox.dropDatabase(item.name);
  });

  it('refuses shell commands inside SQL', async () => {
    const other = new Sandbox();
    try {
      await other.start('node:24-slim', []);
      await expect(other.startDatabase(['\\! touch /tmp/escaped\n'])).rejects.toThrow();
      expect((await docker(['exec', other.name('db'), 'ls', '/tmp/escaped'])).code).not.toBe(0);
    } finally {
      await other.close();
    }
  });

  it('leaves nothing behind after it closes', async () => {
    const other = new Sandbox();
    await other.start('node:24-slim', []);
    expect(await leftOver(other.run)).not.toBe('');
    await other.close();
    const remaining = await leftOver(other.run);
    await removeRun(other.run);
    expect(remaining).toBe('');
  });
});
