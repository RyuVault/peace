// Setup sekali jalan: siapkan Postgres lokal (kalau perlu), migrasi, lalu seed demo.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
function run(script, args = []) {
  const res = spawnSync(process.execPath, [path.join(here, script), ...args], { stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
run('local-pg.mjs', ['--ensure']);
run('seed.mjs', process.argv.slice(2));
run('gen-theme.mjs');
console.log('[setup] beres. Jalankan `npm run dev` lalu buka http://localhost:3000');
