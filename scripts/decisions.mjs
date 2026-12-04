#!/usr/bin/env node
// DECISIONS.md is long (40+ KB). Read only what a task needs:
//   npm run decisions                 the Open list titles (what is still undecided)
//   npm run decisions -- gift staff   decision rows that mention every word given (case-insensitive)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const t = readFileSync(join(ROOT, 'DECISIONS.md'), 'utf8');
const words = process.argv.slice(2).map((x) => x.toLowerCase());
const open = t.slice(t.indexOf('\n## Open'));
if (!words.length) {
  for (const l of open.split('\n')) if (/^\d+\. /.test(l)) console.log(l.slice(0, 200));
} else {
  const rows = t.split('\n').filter((l) => l.startsWith('| 20') && words.every((x) => l.toLowerCase().includes(x)));
  const opens = open.split(/\n(?=\d+\. )/).filter((b) => words.every((x) => b.toLowerCase().includes(x)));
  for (const r of rows) console.log(r.length > 900 ? `${r.slice(0, 900)} …` : r);
  for (const o of opens) console.log(`OPEN: ${o.trim().slice(0, 600)}`);
  if (!rows.length && !opens.length) console.log('nothing found');
}
