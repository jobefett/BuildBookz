// The database of the Vercel previews: made again from the migrations and the mock data.
//
//   npm run db:preview            the hosted project "buildbookz-preview", then its Edge Functions
//   npm run db:preview -- --local the local database over the same path, to try the script
//
// Run it when a pull request opens, so that its preview has the schema the code expects.
// Everything in that database is thrown away. The project is found by its name, and the linked
// one (production) is refused.
//
// The mock readers get the password PREVIEW_PASSWORD from .env.preview.local instead of the one
// in supabase/seed.sql, which everybody can read: a hosted database is open to the internet.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = 'buildbookz-preview';
const SEED_PASSWORD = 'buildbookz-dev';
const LOCAL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const local = process.argv.includes('--local');

function fail(message) {
  console.error(message);
  process.exit(1);
}

// the CLI from node_modules, run by this Node (no shell, so no argument parsing)
function supabase(args, stdio = 'inherit') {
  const cli = join('node_modules', 'supabase', 'dist', 'supabase.js');
  const result = spawnSync(process.execPath, [cli, ...args], { stdio, encoding: 'utf8' });
  if (result.status !== 0) {
    if (result.stderr) console.error(result.stderr);
    throw new Error(`supabase ${args.slice(0, 2).join(' ')} failed`);
  }
  return result.stdout;
}

function previewRef() {
  const listed = supabase(['projects', 'list', '--output-format', 'json'], 'pipe');
  const found = JSON.parse(listed.slice(listed.indexOf('{'))).projects.filter(
    (project) => project.name === NAME,
  );
  if (found.length !== 1) fail(`Expected one project named ${NAME}, found ${found.length}.`);
  const linked = readFileSync(join('supabase', '.temp', 'project-ref'), 'utf8').trim();
  if (!linked || found[0].ref === linked) fail(`${NAME} is the linked project: refused.`);
  return found[0].ref;
}

try {
  process.loadEnvFile('.env.preview.local');
} catch {
  // the check below says what is missing
}
const password = process.env.PREVIEW_PASSWORD ?? '';
// bcrypt reads 72 bytes; the public password of the seed would leave the door open
if (password.length < 12 || Buffer.byteLength(password) > 72 || password === SEED_PASSWORD) {
  fail(
    'Put PREVIEW_PASSWORD=<12 to 72 characters> into .env.preview.local; in quotes if it has #.',
  );
}

const target = `--remote=${local ? LOCAL : previewRef()}`;
const folder = join('supabase', '.temp');
const seed = join(folder, 'preview-seed.sql');
try {
  const sql = readFileSync(join('supabase', 'seed.sql'), 'utf8');
  const literal = `'${password.replaceAll("'", "''")}'`;
  const own = sql.replaceAll(`crypt('${SEED_PASSWORD}'`, () => `crypt(${literal}`);
  if (own === sql) throw new Error('No password found in supabase/seed.sql.');
  mkdirSync(folder, { recursive: true });
  writeFileSync(seed, own);
  supabase(['db', 'reset', target, '--sql-paths', '.temp/preview-seed.sql', '--yes']);
  // all of them; `reports` sends no emails there, because it has no key of Resend
  if (!local) supabase(['functions', 'deploy', target, '--yes']);
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(seed, { force: true });
}
if (!process.exitCode) console.log(`\n${local ? 'The local database' : NAME} is ready.`);
