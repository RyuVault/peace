import pg from 'pg';
import { env } from './env';

type GlobalWithPool = typeof globalThis & { __peacePool?: pg.Pool; __peaceMigrated?: Promise<void> | null };

// bigint (count) & numeric → number
pg.types.setTypeParser(20, (v: string) => Number(v));
pg.types.setTypeParser(1700, (v: string) => Number(v));
// date (OID 1082) tetap string YYYY-MM-DD
pg.types.setTypeParser(1082, (v: string) => v);

const g = globalThis as GlobalWithPool;

export function pool(): pg.Pool {
  if (!g.__peacePool) {
    g.__peacePool = new pg.Pool({ connectionString: env.databaseUrl, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: false });
    g.__peacePool.on('error', (err) => { console.error('[db] idle client error:', err.message); });
  }
  return g.__peacePool;
}

async function migrateOnce(): Promise<void> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const client = await pool().connect();
  try {
    await client.query('select pg_advisory_lock(918273645)');
    await client.query('create table if not exists public._migrations (name text primary key, applied_at timestamptz not null default now())');
    for (const file of ['auth.sql', 'schema.sql']) {
      const done = await client.query('select 1 from public._migrations where name = $1', [file]);
      if (done.rowCount) continue;
      const sql = await fs.readFile(path.join(process.cwd(), 'db', file), 'utf8');
      await client.query(sql);
      await client.query('insert into public._migrations (name) values ($1)', [file]);
    }
  } finally {
    await client.query('select pg_advisory_unlock(918273645)').catch(() => undefined);
    client.release();
  }
}

export function ensureMigrated(): Promise<void> {
  if (!g.__peaceMigrated) {
    g.__peaceMigrated = migrateOnce().catch((err) => {
      g.__peaceMigrated = null;
      throw err;
    });
  }
  return g.__peaceMigrated;
}

export type Db = pg.Pool | pg.PoolClient;

export async function q<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = [], db?: Db): Promise<pg.QueryResult<T>> {
  if (!db) { await ensureMigrated(); return pool().query<T>(text, params as never[]); }
  return db.query<T>(text, params as never[]);
}

export async function many<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = [], db?: Db): Promise<T[]> {
  const res = await q<T>(text, params, db);
  return res.rows;
}

export async function one<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = [], db?: Db): Promise<T | null> {
  const res = await q<T>(text, params, db);
  return res.rows[0] ?? null;
}

export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  await ensureMigrated();
  const client = await pool().connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
