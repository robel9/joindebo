'use client';

import { useEffect, useState } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { apiGet } from '@temelash/ui';
import { SiteNav, saveLang } from '../../brand/site-nav';
import s from './business.module.css';

/**
 * Two questions before the owner sign-up: kind of business and how many branches. The business
 * kind is the same list as the sign-up's "What kind of business?" and is passed on as ?cat= so the
 * owner does not choose it twice. The branch answer only picks the suggested plan; nothing is saved
 * here. (A "what do you want to use?" step was removed 2026-12-10: its answer was never used.)
 */

interface Site { trialDays: number; starter: number; full: number; extraBranch: number; fullBranches: number }

const CATS: Array<[string, MessageKey, string]> = [
  ['food', 'owner.catFood', 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3'],
  ['salon', 'owner.catSalon', 'M7 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 7l11 11M9 17L20 6'],
  ['spa', 'owner.catSpa', 'M12 21c-5 0-8-3-8-8 4 0 6 1 8 4 2-3 4-4 8-4 0 5-3 8-8 8zM12 15c-2-3-2-7 0-11 2 4 2 8 0 11z'],
  ['bakery', 'owner.catBakery', 'M5 11a7 4 0 0 1 14 0v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM9 9v3M12 8v4M15 9v3'],
  ['barber', 'owner.catBarber', 'M4 9h16v4H4zM6 13v5M9 13v5M12 13v5M15 13v5M18 13v5'],
  ['car', 'owner.catCar', 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2'],
  ['other', 'owner.catOther', 'M4 9l2-5h12l2 5M4 9v11h16V9M4 9h16M10 20v-5h4v5'],
];
const BRANCHES: Array<[1 | 2, MessageKey, string]> = [
  [1, 'land.obB1', 'M4 21V9l8-5 8 5v12M9 21v-6h6v6'],
  [2, 'land.obB2', 'M2 21V11l5-3 5 3v10M12 21V8l5-3 5 3v13M5 21v-4h4v4M15 21v-4h4v4'],
];
const ARROW = 'M5 12h14M13 6l6 6-6 6';
const BACK = 'M19 12H5M11 6l-6 6 6 6';

function Icon({ d, size = 22 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export function BusinessSteps() {
  // The server renders English; a language saved on the front page is applied after mount.
  const [lang, setLang] = useState<Lang>('en');
  const [site, setSite] = useState<Site | null>(null);
  const [step, setStep] = useState(1);
  const [cat, setCat] = useState('');
  // "Other": the owner writes their kind of business; it goes on to the sign-up with the answer.
  const [kind, setKind] = useState('');
  const [branches, setBranches] = useState<1 | 2 | 0>(0);
  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )tc_lang=(\w+)/);
    if (m && isLang(m[1])) setLang(m[1]);
    apiGet<Site>('/site').then(setSite).catch(() => {});
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const L = (k: MessageKey, v?: Record<string, string | number>) => t(lang, k, v);
  const pickLang = (l: Lang) => { setLang(l); saveLang(l); };
  const birr = (n: number) => L('owner.birr', { a: n.toLocaleString('en-US') });

  const ready = step === 1 ? Boolean(cat) && (cat !== 'other' || kind.trim().length >= 2) : branches > 0;
  const signUp = `/owner?start=1${cat ? `&cat=${cat}` : ''}${cat === 'other' && kind.trim() ? `&kind=${encodeURIComponent(kind.trim())}` : ''}`;

  return (
    <div className={s.page}>
      <SiteNav lang={lang} onLang={pickLang} />
      <main className={s.main}>
        <section className={s.intro}>
          <h1 className={s.title}>{L('land.obTitle')}</h1>
          {site && <p className={s.sub}>{L('land.obSub', { a: site.trialDays })}</p>}
        </section>
        <section className={s.side}>
          <div className={s.card}>
            <p className={s.stepLbl}>{L('land.obStep', { a: step, b: 2 })}</p>
            <div className={s.bar} role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={step}><i style={{ width: `${(step / 2) * 100}%` }} /></div>

            <div key={step} className="tc-fade">
              {step === 1 && (
                <>
                  <h2 className={s.q}>{L('land.obQ1')}</h2>
                  <p className={s.qSub}>{L('land.obQ1S')}</p>
                  <div className={s.grid2}>
                    {CATS.map(([v, k, icon], i) => (
                      <button key={v} type="button" className={s.tile} aria-pressed={cat === v} onClick={() => setCat(v)}
                        style={i === CATS.length - 1 && CATS.length % 2 ? { gridColumn: '1 / -1' } : undefined}>
                        <Icon d={icon} size={26} /><span>{L(k)}</span>
                      </button>
                    ))}
                  </div>
                  {cat === 'other' && (
                    <div className="tc-fade">
                      <label htmlFor="f_kind" className={s.kindLbl}>{L('owner.catOtherLbl')}</label>
                      <input id="f_kind" className={s.kind} type="text" maxLength={40} autoComplete="off" autoFocus placeholder={L('owner.catOtherPh')} value={kind} onChange={(e) => setKind(e.target.value)} />
                    </div>
                  )}
                </>
              )}
              {step === 2 && (
                <>
                  <h2 className={s.q}>{L('land.obQ3')}</h2>
                  <p className={s.qSub}>{L('land.obQ3S')}</p>
                  <div className={s.grid2}>
                    {BRANCHES.map(([n, k, icon]) => (
                      <button key={n} type="button" className={s.tile} aria-pressed={branches === n} onClick={() => setBranches(n)}>
                        <Icon d={icon} size={26} /><span>{L(k)}</span>
                      </button>
                    ))}
                  </div>
                  {branches > 0 && (
                    <div className={`${s.plan} tc-pop`}>
                      <span className={s.planTag}>{L('land.obRec')}</span>
                      <strong className={s.planName}>{L(branches === 1 ? 'owner.plStarter' : 'owner.plFull')}</strong>
                      {site && <span className={s.planPrice}>{L('land.perYear', { a: birr(branches === 1 ? site.starter : site.full) })}</span>}
                      <span className={s.planText}>
                        {branches === 1 ? L('land.priceStarter') : site ? L('land.priceFull', { a: site.fullBranches, b: birr(site.extraBranch) }) : ''}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className={s.nav}>
              {step > 1 && (
                <button type="button" className={s.back} onClick={() => setStep(step - 1)} aria-label={L('land.obBack')}><Icon d={BACK} /></button>
              )}
              {step < 2 ? (
                <button type="button" className={s.next} disabled={!ready} onClick={() => setStep(step + 1)}>
                  {L('land.obContinue')} <Icon d={ARROW} size={20} />
                </button>
              ) : (
                <a href={ready ? signUp : undefined} aria-disabled={!ready} className={`${s.next} ${ready ? '' : s.nextOff}`}>
                  {L('land.obCreate')} <Icon d={ARROW} size={20} />
                </a>
              )}
            </div>
            {/* Owners with an account skip the questions: sign-in, or straight in when still signed in. */}
            <a href="/owner?signin=1" className={s.have}>{L('owner.suHave')}</a>
          </div>
        </section>
      </main>
    </div>
  );
}
