'use client';

import { useEffect, useState } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { SiteNav, saveLang } from '../brand/site-nav';
import type { Block, Inline } from './legal-doc';
import s from './legal.module.css';

/** /terms and /privacy: the legal drafts, behind a "Draft" banner until a lawyer approves them. */
function Text({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? p : 'b' in p ? <strong key={i}>{p.b}</strong> : <a key={i} href={p.href} className={s.link}>{p.a}</a>))}
    </>
  );
}

export function LegalPage({ blocks }: { blocks: Block[] }) {
  // The server renders English; a language saved on the front page is applied after mount.
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
  }, []);
  const L = (k: MessageKey) => t(lang, k);
  const pickLang = (l: Lang) => { setLang(l); saveLang(l); };
  return (
    <div className={s.page}>
      <SiteNav lang={lang} onLang={pickLang} />
      <main className={s.main}>
        <div className={s.banner} role="note">
          <span className={s.tag}>{L('legal.draftT')}</span>
          <p>{L('legal.draftText')}</p>
        </div>
        <article className={`${s.doc} tc-fade`} lang="en">
          {blocks.map((b, i) => {
            if (b.k === 'ul') return <ul key={i}>{b.items.map((it, j) => <li key={j}><Text parts={it} /></li>)}</ul>;
            const Tag = b.k;
            return <Tag key={i}><Text parts={b.t} /></Tag>;
          })}
        </article>
        <nav className={s.other} aria-label={L('legal.draftT')}>
          <a href="/terms" className={s.link}>{L('legal.terms')}</a>
          <span aria-hidden="true">·</span>
          <a href="/privacy" className={s.link}>{L('legal.privacy')}</a>
        </nav>
      </main>
    </div>
  );
}
