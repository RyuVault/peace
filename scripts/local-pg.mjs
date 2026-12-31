// Postgres lokal tanpa Docker: pakai binari embedded-postgres (npm) atau Postgres sistem.
// Dipanggil oleh `npm run dev` / `npm run start` (--ensure). Idempoten.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveDatabaseUrl, runMigrations, LOCAL_URL } from './migrate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findBins() {
  if (process.platform !== 'win32') {
    const sys = ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'];
    for (const dir of sys) {
      if (existsSync(path.join(dir, 'pg_ctl'))) return { dir, pgCtl: path.join(dir, 'pg_ctl'), initdb: path.join(dir, 'initdb') };
    }
    const which = spawnSync('which', ['pg_ctl'], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) {
      const dir = path.dirname(which.stdout.trim());
      return { dir, pgCtl: path.join(dir, 'pg_ctl'), initdb: path.join(dir, 'initdb') };
    }
  }
  return null;
}

async function embeddedBins() {
  const plat = process.platform;
  const arch = os.arch();
  const name = `${plat === 'win32' ? 'windows' : plat}-${arch}`;
  const require = createRequire(import.meta.url);
  const pkg = `@embedded-postgres/${name}`;
  const base = path.join(root, 'node_modules', pkg, 'native', 'bin');
  const ext = plat === 'win32' ? '.exe' : '';
  if (existsSync(path.join(base, 'pg_ctl' + ext))) {
    return { dir: base, pgCtl: path.join(base, 'pg_ctl' + ext), initdb: path.join(base, 'initdb' + ext) };
  }
  try {
    const mod = await import(pkg);
    return { dir: path.dirname(mod.pg_ctl), pgCtl: mod.pg_ctl, initdb: mod.initdb };
  } catch (err) {
    throw new Error(`Tidak menemukan binari Postgres. Pasang Docker (docker compose up -d) atau isi DATABASE_URL. (${err.message})`);
  }
}

function run(bin, args, opts = {}) {
  const res = spawnSync(bin, args, { encoding: 'utf8', ...opts });
  return res;
}

async function main() {
  const ensure = process.argv.includes('--ensure');
  const skipMigrate = process.argv.includes('--no-migrate');
  const url = resolveDatabaseUrl();
  if (url !== LOCAL_URL) {
    console.log('[local-pg] DATABASE_URL eksternal dipakai; Postgres lokal dilewati.');
    if (!skipMigrate && ensure) {
      try { await runMigrations(url); } catch (err) { console.error('[local-pg] migrasi gagal:', err.message); }
    }
    return;
  }
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    console.error('[local-pg] Postgres menolak jalan sebagai root. Jalankan sebagai user biasa, atau pakai Docker + DATABASE_URL.');
    process.exit(1);
  }
  const dataDir = path.resolve(root, process.env.LOCAL_PG_DIR || '.data/pg');
  const runDir = path.resolve(root, '.data/run');
  const logFile = path.resolve(root, '.data/postgres.log');
  const port = String(process.env.LOCAL_PG_PORT || 54329);
  mkdirSync(path.dirname(dataDir), { recursive: true });
  mkdirSync(runDir, { recursive: true });

  const bins = findBins() || (await embeddedBins());
  const isInit = existsSync(path.join(dataDir, 'PG_VERSION'));
  if (!isInit) {
    console.log('[local-pg] inisialisasi cluster di', dataDir);
    const pwFile = path.join(runDir, 'pw.txt');
    writeFileSync(pwFile, 'peace\n');
    const init = run(bins.initdb, ['--pgdata=' + dataDir, '--username=peace', '--pwfile=' + pwFile, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C']);
    rmSync(pwFile, { force: true });
    if (init.status !== 0) { console.error(init.stderr || init.stdout); throw new Error('initdb gagal'); }
  }

  const status = run(bins.pgCtl, ['-D', dataDir, 'status']);
  if (status.status !== 0) {
    console.log('[local-pg] menyalakan Postgres di port', port);
    const options = `-p ${port} -k ${runDir} -c listen_addresses=127.0.0.1 -c fsync=off -c synchronous_commit=off`;
    const st = run(bins.pgCtl, ['-D', dataDir, '-l', logFile, '-o', options, '-w', 'start']);
    if (st.status !== 0) {
      console.error(st.stdout, st.stderr);
      const log = existsSync(logFile) ? readFileSync(logFile, 'utf8').slice(-1500) : '';
      throw new Error('pg_ctl start gagal\n' + log);
    }
  }

  const admin = new pg.Client({ connectionString: `postgres://peace:peace@127.0.0.1:${port}/postgres` });
  await admin.connect();
  const exists = await admin.query(`select 1 from pg_database where datname = 'peace'`);
  if (!exists.rowCount) await admin.query('create database peace');
  await admin.end();

  if (!skipMigrate) await runMigrations(url);
}

main().then(() => process.exit(0)).catch((err) => { console.error('[local-pg]', err.message); process.exit(1); });
