'use client';

import type { ReactNode } from 'react';
import { isLang, t, type Lang } from '@temelash/i18n';
import deboLogo from './debo-logo.svg';
import n from './site-nav.module.css';

/**
 * The one navbar of every Join Debo page: logo on the left, the language dropdown on the
 * right. The owner app's signed-out pages draw the same bar (apps/owner, .authHead).
 */

const LANGS: Array<[Lang, string]> = [['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']];

/** Saves the language for every app on this site (the owner and staff apps read the same cookie). */
export function saveLang(l: Lang) {
  document.cookie = `tc_lang=${l}; path=/; max-age=31536000; samesite=lax`;
}

/** Language dropdown: a native select, so it works with keyboards and phone pickers. */
export function LangChips({ lang, onLang, className = '' }: { lang: Lang; onLang: (l: Lang) => void; className?: string }) {
  return (
    <label className={`${n.pick} ${className}`}>
      <span className={n.srOnly}>{t(lang, 'join.langAria')}</span>
      <select className={n.select} value={lang} onChange={(e) => isLang(e.target.value) && onLang(e.target.value)}>
        {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
      <svg className={n.caret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </label>
  );
}

export function SiteNav({ lang, onLang, logoHref = '/', children }: { lang: Lang; onLang: (l: Lang) => void; logoHref?: string; children?: ReactNode }) {
  return (
    <header className={n.header}>
      <div className={n.bar}>
        <a href={logoHref} className={n.logo} aria-label={t(lang, 'common.appName')}><img src={deboLogo.src} alt="" /></a>
        {children ?? <LangChips lang={lang} onLang={onLang} />}
      </div>
    </header>
  );
}

