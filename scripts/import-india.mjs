// Loads India districts, towns and colleges into the linked Supabase project.
// Run from the project folder (after `npx supabase login`):
//   node scripts/import-india.mjs
// Safe to run again: rows that already exist are skipped.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const ref = process.argv[2] ?? 'zqfbkmabjhckeyjrnprh';
if (!/^[a-z0-9]+$/.test(ref)) throw new Error('Unexpected project ref');
const files = readdirSync('scripts/india-data').filter((f) => f.endsWith('.sql')).sort();

for (const [i, file] of files.entries()) {
  console.log(`[${i + 1}/${files.length}] ${file}`);
  const run = spawnSync(
    `npx --yes supabase@latest db query --remote=${ref} --yes --file scripts/india-data/${file}`,
    { stdio: 'inherit', shell: true },
  );
  if (run.status !== 0) {
    console.error(`Stopped at ${file}. Send a screenshot of the message above, then run the command again.`);
    process.exit(1);
  }
}
console.log('Import finished.');
