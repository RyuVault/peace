// Menjalankan semua file db/*.sql berurutan dan mencatatnya di public._migrations.
import pg from 'pg';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LOCAL_URL = `postgres://peace:peace@127.0.0.1:${process.env.LOCAL_PG_PORT || 54329}/peace`;

export function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envLocal = path.join(root, '.env.local');
  if (existsSync(envLocal)) {
    const line = readFileSync(envLocal, 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=\s*\S/.test(l));
    if (line) return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  }
  return LOCAL_URL;
}

export async function runMigrations(connectionString) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`create table if not exists public._migrations (name text primary key, applied_at timestamptz not null default now())`);
    const dir = path.join(root, 'db');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const done = await client.query('select 1 from public._migrations where name = $1', [file]);
      if (done.rowCount) continue;
      const sql = readFileSync(path.join(dir, file), 'utf8');
      try {
        await client.query(sql);
        await client.query('insert into public._migrations (name) values ($1)', [file]);
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        console.error(`[migrate] FAILED ${file}: ${err.message}`);
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = resolveDatabaseUrl();
  runMigrations(url)
    .then(() => { console.log('[migrate] up to date'); process.exit(0); })
    .catch((err) => { console.error(err.message); process.exit(1); });
}
