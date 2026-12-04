#!/usr/bin/env node
// Reads one piece of a design board without loading the whole file (the boards are 80–560 KB).
//   npm run board -- Owner --list              the views (v_*) on Owner.dc.html
//   npm run board -- Owner v_reports           that view's markup, one tag per line
//   npm run board -- Owner --strings psStats   the text of a key in every language
//   npm run board -- Owner --logic rpKpis      the board's code lines that set V.rpKpis
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [board, a, b] = process.argv.slice(2);
if (!board) {
  console.log('usage: npm run board -- <Owner|Main|Staff|Admin|ScanJoin|Welcome> (--list | v_name | --strings key | --logic name)');
  process.exit(1);
}
const t = readFileSync(join(ROOT, 'docs/prototype/project', `${board}.dc.html`), 'utf8');

if (a === '--list') {
  console.log([...new Set([...t.matchAll(/<sc-if value="\{\{ (v_\w+) \}\}"/g)].map((m) => m[1]))].join('\n'));
} else if (a === '--strings' && b) {
  // Each language block defines `key: '...'` or `key: (args) => ...`.
  const re = new RegExp(`\\b${b}: ('(?:[^'\\\\]|\\\\.)*'|\\([^)]*\\) => [^\\n]*?)(?=, \\w+:|\\n)`, 'g');
  const found = [...t.matchAll(re)].map((m) => m[1]);
  console.log(found.length ? found.join('\n') : `no string ${b}`);
} else if (a === '--logic' && b) {
  t.split('\n').forEach((l, i) => { if (l.includes(`V.${b} `) || l.includes(`V.${b}=`) || l.includes(`const ${b} `)) console.log(`${i + 1}: ${l.slice(0, 400)}`); });
} else if (a) {
  const start = t.indexOf(`<sc-if value="{{ ${a} }}"`);
  if (start < 0) { console.log(`no view ${a}; try --list`); process.exit(1); }
  const re = /<sc-if\b|<\/sc-if>/g;
  re.lastIndex = start;
  let depth = 0;
  let end = -1;
  for (let m; (m = re.exec(t));) {
    depth += m[0] === '<sc-if' ? 1 : -1;
    if (depth === 0) { end = m.index + 8; break; }
  }
  let ind = 0;
  for (const part of t.slice(start, end).replace(/>\s*</g, '>\n<').split('\n')) {
    const p = part.trim();
    if (!p || /^<\/?(path|svg|use)\b/.test(p)) continue;
    if (/^<\//.test(p)) ind = Math.max(0, ind - 1);
    console.log('  '.repeat(ind) + p.slice(0, 260));
    if (/^<[a-z][^>]*[^/]>$/i.test(p) && !/^<(input|img|br|hr|meta)\b/i.test(p) && !p.includes('</')) ind++;
  }
}
