'use client';

import { useEffect, useState } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { SiteNav, saveLang } from '../brand/site-nav';
import s from './get-started.module.css';

/**
 * The page behind "Get started" on the front page: two big buttons, business owner or staff.
 * Owners go to the owner app's sign-up, staff to the staff app. Plain anchors, because /owner
 * and /staff are separate apps behind Caddy. Customers join through a shop's QR code instead.
 */

type Choice = { href: string; title: MessageKey; sub: MessageKey; icon: string };
const OWNER_ICON = 'M4 21V9l8-5 8 5v12M9 21v-6h6v6', STAFF_ICON = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20a7 7 0 0 1 14 0';
const CHOICES: Choice[] = [
  { href: '/get-started/business', title: 'land.owner', sub: 'land.ownerSub', icon: OWNER_ICON },
  { href: '/staff', title: 'land.staff', sub: 'land.staffSub', icon: STAFF_ICON },
];
/** "Sign in" (/get-started?signin=1): the same question, but each answer opens that app's sign-in form. */
const SIGNIN: Choice[] = [
  { href: '/owner?signin=1', title: 'land.owner', sub: 'land.ownerSub', icon: OWNER_ICON },
  { href: '/staff', title: 'land.staff', sub: 'land.staffSub', icon: STAFF_ICON },
];

function Icon({ d, size }: { d: string; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export function GetStarted({ signIn = false }: { signIn?: boolean }) {
  // The server renders English; a language saved on the front page is applied after mount.
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const L = (k: MessageKey) => t(lang, k);
  const pickLang = (l: Lang) => { setLang(l); saveLang(l); };

  return (
    <div className={`${s.page} tc-fade`}>
      <SiteNav lang={lang} onLang={pickLang} />
      <main className={s.main}>
        <h1 className={s.title}>{L(signIn ? 'land.footSign' : 'land.pick')}</h1>
        <div className={s.choices}>
          {(signIn ? SIGNIN : CHOICES).map((c) => (
            <a key={c.href} href={c.href} className={s.choice}>
              <span className={s.icon}><Icon d={c.icon} size={34} /></span>
              <strong className={s.choiceTitle}>{L(c.title)}</strong>
              <span className={s.choiceSub}>{L(c.sub)}</span>
              <span className={s.arrow}><Icon d="M5 12h14M13 6l6 6-6 6" size={22} /></span>
            </a>
          ))}
        </div>
      </main>
    </div>
  );
}
