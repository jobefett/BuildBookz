// Manual database backup (Supabase Free has no backups of its own).
//
//   npm run backup:db            the linked cloud project (asks for the database password,
//                                or reads SUPABASE_DB_PASSWORD)
//   npm run backup:db -- --local the local stack, to try the script
//
// Writes backups/<cloud|local>-<UTC time>/roles.sql, schema.sql and data.sql with
// `supabase db dump` (pg_dump in Docker). backups/ is in .gitignore: data.sql holds every
// reader's email and password hash (auth.users), so keep the folder off shared drives.
//
// Restore into an empty database (Supabase's documented order):
//   psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql \
//     --command 'SET session_replication_role = replica' --file data.sql --dbname <url>
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const local = process.argv.includes('--local');
const stamp = new Date()
  .toISOString()
  .replace(/[:.]/g, '-')
  .replace(/-\d{3}Z$/, 'Z');
const folder = join('backups', `${local ? 'local' : 'cloud'}-${stamp}`);
mkdirSync(folder, { recursive: true });

const target = local ? [] : ['--remote'];
const dumps = [
  { file: 'roles.sql', flags: ['--role-only'] },
  { file: 'schema.sql', flags: [] },
  { file: 'data.sql', flags: ['--data-only', '--use-copy'] },
];

for (const { file, flags } of dumps) {
  const path = join(folder, file);
  console.log(`\n→ ${path}`);
  // the CLI from node_modules, run by this Node (no shell, so no argument parsing)
  const cli = join('node_modules', 'supabase', 'dist', 'supabase.js');
  const result = spawnSync(process.execPath, [cli, 'db', 'dump', ...target, ...flags, '-f', path], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    console.error(`\nBackup failed while writing ${file}; removing ${folder}.`);
    rmSync(folder, { recursive: true, force: true });
    process.exit(result.status ?? 1);
  }
}

console.log(`\nBackup written to ${folder}:`);
for (const file of readdirSync(folder)) {
  console.log(`  ${file}  ${(statSync(join(folder, file)).size / 1024).toFixed(1)} KiB`);
}
