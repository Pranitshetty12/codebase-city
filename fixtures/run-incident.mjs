// Runs one incident: deploys each phase's commit, sends load, reports what clients saw.
// It knows nothing about the engine. Telemetry goes wherever the endpoint points.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportCommit, SHOP } from './build.mjs';

const require = createRequire(join(SHOP, 'package.json'));
const { Client } = require('pg');

/** Puts the database back to the migrations and the seed. */
export async function resetDatabase(url) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    for (const name of readdirSync(join(SHOP, 'prisma/migrations')).sort()) {
      const file = join(SHOP, 'prisma/migrations', name, 'migration.sql');
      if (existsSync(file)) await client.query(readFileSync(file, 'utf8'));
    }
    await client.query(readFileSync(join(SHOP, 'prisma/seed.sql'), 'utf8'));
  } finally {
    await client.end();
  }
}

/** Starts the shop from a folder and resolves when it answers. */
export async function startShop(dir, { port, databaseUrl, revision, endpoint }) {
  const child = spawn(process.execPath, ['--no-warnings', 'src/server/server.ts'], {
    cwd: dir,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), DATABASE_URL: databaseUrl, GIT_REVISION: revision, STOP_ON_STDIN: '1', ...(endpoint ? { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint } : {}) },
  });
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The shop did not start. ${errors.slice(-800)}`)), 30_000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('ready')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once('exit', (code) => reject(new Error(`The shop stopped with ${code}. ${errors.slice(-800)}`)));
  });
  return () =>
    new Promise((resolve) => {
      const timer = setTimeout(() => child.kill('SIGKILL'), 12_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      child.stdin.end();
    });
}

/** A folder with one commit's files, the shop's installed packages and its generated client. */
export function checkoutInto(repo, hash, target) {
  exportCommit(repo, hash, target);
  symlinkSync(join(SHOP, 'node_modules'), join(target, 'node_modules'), 'junction');
  cpSync(join(SHOP, 'src/generated'), join(target, 'src/generated'), { recursive: true });
}

export function removeCheckout(target) {
  const link = join(target, 'node_modules');
  if (existsSync(link)) (process.platform === 'win32' ? rmdirSync : unlinkSync)(link);
  rmSync(target, { recursive: true, force: true });
}

export async function runIncident({ repo, incident, hashes, databaseUrl, endpoint, workDir, port = 4100, seed = 1, scale = 1 }) {
  const { runLoad } = await import(pathToFileURL(join(SHOP, 'load/load.ts')).href);
  mkdirSync(workDir, { recursive: true });
  await resetDatabase(databaseUrl);
  const phases = [];
  for (const [i, phase] of incident.phases.entries()) {
    const dir = join(workDir, `phase-${i}`);
    checkoutInto(repo, hashes[phase.deploy], dir);
    const stop = await startShop(dir, { port, databaseUrl, revision: hashes[phase.deploy], endpoint });
    const startedAt = new Date().toISOString();
    const load = await runLoad({ base: `http://127.0.0.1:${port}`, seed: seed * 100 + i, seconds: phase.seconds * scale, rate: phase.rate, mix: phase.mix });
    await stop();
    phases.push({ deploy: phase.deploy, commit: hashes[phase.deploy], startedAt, endedAt: new Date().toISOString(), ...load });
    removeCheckout(dir);
  }
  return phases;
}
