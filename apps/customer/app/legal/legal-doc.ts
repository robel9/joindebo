/**
 * Turns a legal draft (the small part of Markdown it uses) into blocks the page can show
 * without injecting HTML. The review box at the top (lines starting with ">") and the
 * *(italic notes)* for reviewers are left out; the page shows a "Draft" banner instead.
 */
export type Inline = string | { b: string } | { a: string; href: string };
export type Block = { k: 'h1' | 'h2' | 'h3' | 'p'; t: Inline[] } | { k: 'ul'; items: Inline[][] };

function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(m[1] !== undefined ? { b: m[1] } : { a: m[2], href: m[3] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

export function parseLegal(md: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ k: 'p', t: inline(para.join(' ')) });
    if (list.length) blocks.push({ k: 'ul', items: list.map(inline) });
    para = [];
    list = [];
  };
  for (const raw of md.split(/\r?\n/)) {
    if (raw.startsWith('>')) continue;
    const line = raw.replace(/\s*\*\(.*?\)\*/g, '').trimEnd();
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      flush();
      blocks.push({ k: (['h1', 'h2', 'h3'] as const)[h[1].length - 1], t: inline(h[2]) });
    } else if (line.startsWith('- ')) {
      if (para.length) { blocks.push({ k: 'p', t: inline(para.join(' ')) }); para = []; }
      list.push(line.slice(2));
    } else if (!line.trim()) {
      flush();
    } else {
      if (list.length) { blocks.push({ k: 'ul', items: list.map(inline) }); list = []; }
      para.push(line.trim());
    }
  }
  flush();
  return blocks;
}
