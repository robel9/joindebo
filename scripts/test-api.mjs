#!/usr/bin/env node
// Runs API tests against the Docker test database without typing its address:
//   npm run test:api                  every API test
//   npm run test:api -- gifts menu    only files whose name has "gifts" or "menu"
// Prints the summary and any failures only, so the output stays short.
import { execFileSync, execSync, spawnSync } from 'node:child_process';

// The API imports the shared packages from their build output.
execSync('npm run build:packages', { stdio: 'ignore', shell: true });

let url = process.env.TEST_DATABASE_URL;
if (!url) {
  try {
    // Arguments, not a shell line: works the same from PowerShell, cmd and bash.
    url = execFileSync('docker', ['compose', 'exec', '-T', 'db', 'sh', '-c', 'printf postgresql://%s:%s@127.0.0.1:5433/temelash_test "$POSTGRES_USER" "$POSTGRES_PASSWORD"'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    console.error('The database container is not running: start Docker Desktop, then `docker compose up -d db`.');
    process.exit(1);
  }
}
const r = spawnSync('npm', ['test', '-w', '@temelash/api', '--', ...process.argv.slice(2)], {
  env: { ...process.env, TEST_DATABASE_URL: url }, encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024,
});
const text = `${r.stdout}\n${r.stderr}`;
// Keep failures (from the "●" line to the next blank pair) and the summary; drop request logs.
const keep = [];
let inFail = false;
for (const line of text.split('\n')) {
  if (/^\s+● (?!Console)/.test(line)) inFail = true;
  if (/^\s+● Console/.test(line)) inFail = false;
  if (/"level":"info"|request-id\.middleware|^\s+console\.log/.test(line)) continue;
  if (inFail && keep.length < 400) keep.push(line);
  if (/^(Tests|Test Suites|Snapshots|Time):/.test(line)) keep.push(line);
}
console.log(keep.join('\n'));
process.exit(r.status ?? 1);
