'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { isLang, t, type Lang, type MessageKey } from '@temelash/i18n';
import { authed } from '@temelash/ui';
import { DateTime, GiftsEditor, Look, MenuEditor, Poster, Security, Wifi, dateTimeSummary, formatDay, setPrefs, type Prefs } from './owner-more';
import { IC, Icon, Row, useLoad } from './owner-ui';
import { AlertSettings, Unusual, alertSub } from './owner-safety';
import { AccountRows, ChangePhone, CloseBiz, Privacy } from './owner-account';
import { Help, OfflineBanner, Roles, SetupCard, type Setup } from './owner-help';
import { PayForm } from './owner-pay';
import { AskSheet, InvoiceScreen, LockScreen, TrialBanner, type Lock } from './owner-trial';
import { StandCart, StandOrderScreen, StandOrders, StandPlaced, StandRows, Stands, type Cart } from './owner-stands';
import deboLogo from './brand/debo-logo.svg';
import s from './app.module.css';
import { Customer, Customers, FixDone, type FixDoneInfo, type FixKind, FixScreen } from './owner-customers';
import { Compose, Inbox, MessageScreen, MyRequests, News, PlanScreen } from './owner-messages';
import { Log, Reports } from './owner-reports';
import type { Branch } from './owner-shared';
import { WhereIsShop, type Unset } from './owner-location';
import { BranchForm, Branches, CardEditor, CardRules, Details, ShopScreen, TeamRules } from './owner-shop';
import { PersonScreen, StaffForm, StaffPin, type StaffPinInfo, Team } from './owner-team';
import { Kpis, NearCard, Review, Week } from './owner-today';

/**
 * Owner board, signed in: Today, Review (approvals and typed by hand),
 * Customers with the fix sheet, Team, Shop (card, rules, branches and hours,
 * details), Reports and the Activity log. Managers get the same screens held
 * to their branch, without the Shop tab and owner-only actions (OwnMgr*).
 */
export type Screen =
  | { name: 'today' } | { name: 'review'; tab: 'appr' | 'hand' } | { name: 'customers'; filter?: 'new' } | { name: 'customer'; cardId: string }
  | { name: 'team' } | { name: 'person'; id: string } | { name: 'addPerson'; editId?: string } | { name: 'staffpin'; pin: StaffPinInfo } | { name: 'shop' } | { name: 'card' } | { name: 'rules' } | { name: 'rulescard' }
  | { name: 'branches' } | { name: 'branch'; id: string | null } | { name: 'details' } | { name: 'reports'; period?: 'today' | '7' | '30' } | { name: 'log'; kind?: 'reward' }
  | { name: 'look' } | { name: 'wifi' } | { name: 'menu' } | { name: 'gifts' } | { name: 'poster' } | { name: 'security' } | { name: 'datetime' } | { name: 'plan' } | { name: 'invoice' } | { name: 'pay'; purpose: 'plan' | 'stand'; orderId?: string; amount: number }
  | { name: 'inbox' } | { name: 'msg'; id: string } | { name: 'myreq' } | { name: 'news' } | { name: 'compose'; aud?: 'all' | 'near' | 'quiet' }
  | { name: 'stands' } | { name: 'standcart' } | { name: 'standplaced'; id: string } | { name: 'standorders' } | { name: 'standorder'; id: string }
  | { name: 'fix'; cardId: string; kind: FixKind } | { name: 'fixdone'; info: FixDoneInfo }
  | { name: 'alert'; id: string } | { name: 'alertset' } | { name: 'changephone' } | { name: 'closebiz' } | { name: 'privacy' } | { name: 'help' } | { name: 'roles' };
export function OwnerApp({ lang, me, onSignOut, onLang }: { lang: Lang; me: { actorType: string; businessId: string | null; name?: string | null; phone?: string | null; actingAdmin?: string | null }; onSignOut: () => void; onLang: (l: Lang) => void }) {
  const L = useCallback((k: string, v?: Record<string, string | number>, n?: number) => t(lang, k as MessageKey, v, n), [lang]);
  const isMgr = me.actorType === 'manager';
  const [stack, setStack] = useState<Screen[]>([{ name: 'today' }]);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [branch, setBranch] = useState<string>('');
  const [cart, setCart] = useState<Cart>({});
  // Trial screens (DECISIONS 2026-11-23): the ask sheet, and a key that makes the bill screens load again.
  const [askOpen, setAskOpen] = useState(false);
  const [billKey, setBillKey] = useState(0);
  const lock = useLoad<Lock>(`/owner/lock?r=${billKey}`);
  const [, setPrefsLoaded] = useState(0);
  useEffect(() => {
    authed<Prefs>('owner', 'GET', '/owner/prefs').then((p) => { setPrefs(p); setPrefsLoaded((n) => n + 1); }).catch(() => {});
  }, []);
  const shop = useLoad<{ name: string; shopCode: string; city?: string; phone?: string | null }>('/owner/shop');
  const branches = useLoad<Branch[]>('/owner/branches');
  // Unread messages from Temelash, for the menu (owners only).
  const inboxCount = useLoad<{ unread: number }>(isMgr ? null : '/owner/inbox');
  const cur = stack[stack.length - 1];
  const go = (sc: Screen) => setStack([...stack, sc]);
  const back = () => setStack(stack.length > 1 ? stack.slice(0, -1) : stack);
  const tab = (sc: Screen) => setStack([sc]);
  const q = branch ? `branchId=${branch}` : '';
  const today = useLoad<{ needsLocation?: Unset[]; attention: { pendingApprovals: number; toCheck: number; locked: Array<{ id: string; name: string }>; pinsExpiringSoon: Array<{ id: string; name: string; daysLeft: number }>; standsWaiting: Array<{ id: string; code: string }>; unusual: Array<{ id: string; kind: string; staff: string | null }>; closing: { state: 'pending' | 'approved'; closesOn: string | null } | null; trialOver?: { state: 'grace' | 'paused'; graceEndsOn: string | null } | null }; setup: Setup | null; today: { stamps: number; rewards: number; stampsWeekAgo?: number; newCustomers?: number; working?: { on: number; of: number } }; killSwitch?: { on: boolean; message: string } }>(`/owner/today?${q}`);
  const attnCount = today.data ? today.data.attention.pendingApprovals + today.data.attention.toCheck + today.data.attention.locked.length + (today.data.attention.standsWaiting?.length ?? 0) + (today.data.attention.unusual?.length ?? 0) + (today.data.attention.closing ? 1 : 0) + (today.data.attention.trialOver ? 1 : 0) : 0;
  // Coming back to Today shows what changed meanwhile (a request sent, an order on the way).
  const atToday = stack.length === 1 && cur.name === 'today';
  useEffect(() => { if (atToday) today.reload(); }, [atToday]);

  // The menu closes with Escape too (a dialog must be closable from the keyboard).
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  // ---------------------------------------------------------------- screens
  const screens: Record<Screen['name'], () => ReactNode> = {
    today: () => {
      const a = today.data?.attention;
      return (
        <>
          <h1 className={s.h1}>{L('owner.todayTitle')}</h1>
          {today.data?.killSwitch?.on && <p className={s.killNote} role="alert">{today.data.killSwitch.message}</p>}
          {!isMgr && <TrialBanner key={billKey} L={L} lang={lang} onInvoice={() => go({ name: 'invoice' })} />}
          {/* The branch is chosen in the menu (owners); a chosen branch shows here, and tapping it opens the menu. */}
          {isMgr ? (
            <div className={s.scope}><Icon d={IC.store} size={16} color="#2f4a46" /><span>{branches.data?.[0]?.name ?? ''}</span></div>
          ) : branch ? (
            <button type="button" className={`${s.scope} ${s.scopeBtn}`} onClick={() => setMenu(true)}><Icon d={IC.store} size={16} color="#2f4a46" /><span>{branches.data?.find((b) => b.id === branch)?.name ?? ''}</span></button>
          ) : null}
          {/* A new shop sets up first; its numbers come once the four steps are done (owner's request 2026-12-10). */}
          {today.data?.setup && <SetupCard L={L} setup={today.data.setup} go={(to) => go({ name: to } as Screen)} />}
          {/* After setup: Wi-Fi and Menu on top. */}
          {today.data && !today.data.setup && (
            <div className={s.shortcuts}>
              <button type="button" className={`${s.card} ${s.shortcut}`} onClick={() => go({ name: 'wifi' })}>
                <Icon d={'M2 8.8a15 15 0 0 1 20 0M5.5 12.4a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5h.01'} size={22} color="#0f3d3a" /><span>{L('owner.qWifi')}</span>
              </button>
              <button type="button" className={`${s.card} ${s.shortcut}`} onClick={() => go({ name: 'menu' })}>
                <Icon d={'M4 5h16M4 10h16M4 15h10M4 20h7'} size={22} color="#0f3d3a" /><span>{L('owner.qMenu')}</span>
              </button>
            </div>
          )}
          {a && attnCount + a.pinsExpiringSoon.length > 0 && (
            <>
              <div className={s.section}>{L('owner.attnLbl')}</div>
              <ul className={`${s.card} ${s.rows}`}>
                {a.trialOver && <Row icon={IC.card} title={L(a.trialOver.state === 'paused' ? 'owner.plPausedT' : 'owner.plGraceT')} sub={a.trialOver.state === 'paused' ? L('owner.attnPausedSub') : L('owner.attnGraceSub', { a: a.trialOver.graceEndsOn ? formatDay(new Date(`${a.trialOver.graceEndsOn}T12:00:00+03:00`), lang) : '' })} onClick={() => go({ name: 'plan' })} />}
                {a.closing?.state === 'approved' && <Row icon="M12 3l10 18H2zM12 10v5M12 18h.01" title={L('owner.attnCloseOk')} sub={L('owner.attnCloseOkSub', { a: a.closing.closesOn ? formatDay(new Date(`${a.closing.closesOn}T12:00:00+03:00`), lang) : '' })} onClick={() => go({ name: 'closebiz' })} />}
                {a.closing?.state === 'pending' && <Row icon={IC.clock} title={L('owner.attnClosePend')} sub={L('owner.attnClosePendSub')} onClick={() => go({ name: 'closebiz' })} />}
                {(a.unusual ?? []).map((u) => <Row key={u.id} icon="M12 3l10 18H2zM12 10v5M12 18h.01" title={L('owner.attnUnusual')} sub={alertSub(L, u)} onClick={() => go({ name: 'alert', id: u.id })} />)}
                {a.pendingApprovals > 0 && <Row icon={IC.clock} title={L('owner.attnAppr', { a: a.pendingApprovals }, a.pendingApprovals)} sub={L('owner.attnApprSub')} onClick={() => go({ name: 'review', tab: 'appr' })} />}
                {a.toCheck > 0 && <Row icon={IC.hand} title={L('owner.attnHand', { a: a.toCheck }, a.toCheck)} sub={L('owner.attnHandSub')} onClick={() => go({ name: 'review', tab: 'hand' })} />}
                {a.locked.map((p) => <Row key={p.id} icon={IC.lock} title={L('owner.attnLocked', { a: p.name })} sub={L('owner.attnLockedSub')} onClick={() => go({ name: 'person', id: p.id })} />)}
                {(a.standsWaiting ?? []).map((o) => <Row key={o.id} icon={IC.store} title={L('owner.attnStand')} sub={L('owner.attnStandSub', { a: o.code })} onClick={() => go({ name: 'standorder', id: o.id })} />)}
                {a.pinsExpiringSoon.length > 0 && <Row icon={IC.lock} title={L('owner.attnPin', { a: a.pinsExpiringSoon.length }, a.pinsExpiringSoon.length)} sub={a.pinsExpiringSoon.map((p) => p.name).join(', ')} onClick={() => tab({ name: 'team' })} />}
              </ul>
            </>
          )}
          {today.data && !today.data.setup && (
            <>
            <Kpis L={L} t={today.data?.today} onOpen={(k) => go(k === 'stamps' ? { name: 'reports', period: 'today' } : k === 'new' ? { name: 'customers', filter: 'new' } : k === 'rewards' ? { name: 'log', kind: 'reward' } : { name: 'team' })} />
            <Week path={`/owner/reports?days=7&${q}`} L={L} />
            {!isMgr && <NearCard L={L} onWrite={() => go({ name: 'compose', aud: 'near' })} />}
            </>
          )}
          <div className={s.section}>{L('owner.quickLbl')}</div>
          <ul className={`${s.card} ${s.rows}`}>
            <Row icon={IC.userplus} title={L('owner.qAddCashier')} sub={L('owner.qAddCashierSub')} onClick={() => go({ name: 'addPerson' })} />
            <Row icon="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" title={L('owner.qPoster')} sub={L('owner.qPosterSub')} onClick={() => go({ name: 'poster' })} />
            {!isMgr && <Row icon={IC.mega} title={L('owner.qNews')} sub={L('owner.qNewsSub')} onClick={() => go({ name: 'news' })} />}
          </ul>
        </>
      );
    },

    review: () => <Review L={L} q={q} start={cur.name === 'review' ? cur.tab : 'appr'} onDone={(m) => { setToast(m); today.reload(); }} />,

    customers: () => <Customers L={L} q={q} start={cur.name === 'customers' ? cur.filter : undefined} lang={lang} isMgr={isMgr} branchName={branches.data?.[0]?.name ?? ''} onOpen={(cardId) => go({ name: 'customer', cardId })} onPoster={() => go({ name: 'poster' })} />,

    customer: () => <Customer L={L} lang={lang} isMgr={isMgr} cardId={cur.name === 'customer' ? cur.cardId : ''} onFix={(kind) => cur.name === 'customer' && go({ name: 'fix', cardId: cur.cardId, kind })} />,

    fix: () => cur.name === 'fix' ? <FixScreen L={L} lang={lang} cardId={cur.cardId} kind={cur.kind} shopName={shop.data?.name ?? ''} onDone={(info) => setStack([...stack.slice(0, -1), { name: 'fixdone', info }])} /> : null,

    // OwnFixDone: Done goes back to the customer (fresh), "See the activity log" to Today > Activity log.
    fixdone: () => cur.name === 'fixdone' ? <FixDone L={L} info={cur.info} onDone={back} onLog={() => setStack([{ name: 'today' }, { name: 'log' }])} /> : null,

    team: () => <Team L={L} lang={lang} isMgr={isMgr} branchName={branches.data?.[0]?.name ?? ''} onOpen={(id) => go({ name: 'person', id })} onAdd={() => go({ name: 'addPerson' })} onRoles={() => go({ name: 'roles' })} onRules={() => go({ name: 'rules' })} onToast={setToast} />,

    person: () => <PersonScreen L={L} lang={lang} id={cur.name === 'person' ? cur.id : ''} isMgr={isMgr} onToast={setToast} onGone={back} onEdit={(editId) => go({ name: 'addPerson', editId })} onPin={(pin) => go({ name: 'staffpin', pin })} />,

    addPerson: () => <StaffForm L={L} isMgr={isMgr} branches={branches.data ?? []} editId={cur.name === 'addPerson' ? cur.editId : undefined}
      onCreated={(pin) => setStack([{ name: 'team' }, { name: 'staffpin', pin }])} onSaved={() => { setToast(L('owner.snSavedToast')); back(); }} />,

    staffpin: () => cur.name === 'staffpin' ? <StaffPin L={L} info={cur.pin} onDone={() => setStack([{ name: 'team' }])} /> : null,

    shop: () => <ShopScreen L={L} isMgr={isMgr} shop={shop.data} branches={branches.data ?? []} go={(sc) => go(sc)} />,

    card: () => <CardEditor L={L} onSaved={(m) => { setToast(m); back(); }} />,
    rules: () => <TeamRules L={L} onSaved={(m) => { setToast(m); back(); }} />,
    rulescard: () => <CardRules L={L} onSaved={(m) => { setToast(m); back(); }} />,
    branches: () => <Branches L={L} list={branches.data ?? []} isMgr={isMgr} onOpen={(id) => go({ name: 'branch', id })} />,
    branch: () => <BranchForm L={L} lang={lang} branch={(branches.data ?? []).find((b) => cur.name === 'branch' && b.id === cur.id) ?? null} onSaved={(m) => { setToast(m); branches.reload(); back(); }} />,
    details: () => <Details L={L} shop={shop.data} onSaved={(m) => { setToast(m); shop.reload(); back(); }} />,
    reports: () => <Reports L={L} lang={lang} isMgr={isMgr} branches={branches.data ?? []} start={cur.name === 'reports' ? cur.period : undefined} />,
    log: () => <Log L={L} lang={lang} start={cur.name === 'log' ? cur.kind : undefined} />,
    look: () => <Look L={L} shopName={shop.data?.name ?? ''} onSaved={(m) => { setToast(m); shop.reload(); back(); }} />,
    wifi: () => <Wifi L={L} onSaved={(m) => { setToast(m); back(); }} />,
    gifts: () => <GiftsEditor L={L} onSaved={(m) => { setToast(m); back(); }} />,
    menu: () => <MenuEditor L={L} onSaved={(m) => { setToast(m); back(); }} />,
    poster: () => <><Poster L={L} shop={shop.data} />{!isMgr && <StandRows L={L} onOrder={() => go({ name: 'stands' })} onOrders={() => go({ name: 'standorders' })} />}</>,
    stands: () => <Stands L={L} lang={lang} cart={cart} setCart={setCart} onReview={() => go({ name: 'standcart' })} onToast={setToast} />,
    standcart: () => <StandCart L={L} lang={lang} cart={cart} onToast={setToast} onPlaced={(o) => { setCart({}); setStack([...stack.slice(0, -2), { name: 'standplaced', id: o.id }]); }} />,
    standplaced: () => <StandPlaced L={L} lang={lang} id={(cur as { id: string }).id} onOrders={() => setStack([...stack.slice(0, -1), { name: 'standorders' }])} onPoster={back} />,
    standorders: () => <StandOrders L={L} lang={lang} onOpen={(id) => go({ name: 'standorder', id })} />,
    alert: () => <Unusual L={L} lang={lang} isMgr={isMgr} id={(cur as { id: string }).id} onReview={() => go({ name: 'review', tab: 'hand' })} onPerson={(id) => go({ name: 'person', id })} onDone={(m) => { setToast(m); today.reload(); back(); }} />,
    alertset: () => <AlertSettings L={L} onSaved={(m) => { setToast(m); back(); }} />,
    standorder: () => <StandOrderScreen L={L} lang={lang} id={(cur as { id: string }).id} onToast={setToast} onChanged={today.reload} onPay={(orderId, amount) => go({ name: 'pay', purpose: 'stand', orderId, amount })} />,
    security: () => <><Security L={L} onSaved={setToast} /><AccountRows key={stack.length} L={L} lang={lang} isMgr={isMgr} phone={me.phone ?? ''} onPhone={() => go({ name: 'changephone' })} onClose={() => go({ name: 'closebiz' })} /></>,
    changephone: () => <ChangePhone L={L} phone={me.phone ?? ''} onDone={(m) => { setToast(m); back(); }} />,
    closebiz: () => <CloseBiz L={L} lang={lang} onToast={setToast} onChanged={() => {}} />,
    privacy: () => <Privacy L={L} lang={lang} onToast={setToast} />,
    help: () => <Help L={L} onToast={setToast} />,
    roles: () => <Roles L={L} isMgr={isMgr} />,
    datetime: () => <DateTime L={L} lang={lang} onSaved={(m) => { setToast(m); back(); }} />,
    plan: () => <PlanScreen L={L} lang={lang} onPay={(amount) => go({ name: 'pay', purpose: 'plan', amount })} onInvoice={() => go({ name: 'invoice' })} />,
    invoice: () => <InvoiceScreen L={L} lang={lang} reloadKey={billKey} onPay={(amount) => go({ name: 'pay', purpose: 'plan', amount })} onAsk={() => setAskOpen(true)} />,
    pay: () => { const p = cur as Extract<Screen, { name: 'pay' }>; return <PayForm L={L} purpose={p.purpose} orderId={p.orderId} amount={p.amount} onSent={(m) => { setToast(m); setBillKey((k) => k + 1); back(); }} />; },
    inbox: () => <Inbox L={L} lang={lang} onOpen={(id) => go({ name: 'msg', id })} />,
    msg: () => <MessageScreen L={L} lang={lang} id={(cur as { id: string }).id} onPlan={() => go({ name: 'plan' })} onOrder={(id) => go({ name: 'standorder', id })} onRead={inboxCount.reload} />,
    myreq: () => <MyRequests L={L} lang={lang} onOrder={(id) => go({ name: 'standorder', id })} />,
    news: () => <News L={L} lang={lang} onWrite={() => go({ name: 'compose' })} />,
    compose: () => <Compose L={L} shopName={shop.data?.name ?? ''} onDone={back} startAud={cur.name === 'compose' ? cur.aud : undefined} />,
  };

  const titles: Partial<Record<Screen['name'], string>> = {
    review: L('owner.attnLbl'), customer: L('owner.tabCustomers'), fix: L('owner.tabCustomers'), fixdone: L('owner.ttl_fixdone'), person: L('owner.tabTeam'), addPerson: cur.name === 'addPerson' && cur.editId ? L('owner.ttl_staffedit') : L('owner.addPerson'), staffpin: L('owner.ttl_staffpin'),
    card: L('owner.shCard'), rules: L('owner.ttl_rules'), rulescard: L('owner.ttl_rulescard'), branches: L('owner.shBranches'), branch: L('owner.shBranches'),
    details: L('owner.shDetails'), reports: L('owner.mnReports'), log: L('owner.mnLog'),
    look: L('owner.shLook'), wifi: L('owner.shWifi'), menu: L('owner.shMenu'), gifts: L('owner.ttl_gifts'), poster: L('owner.shPoster'), security: L('owner.mnSecurity'), datetime: L('owner.mnDateTime'), plan: L('owner.ttl_plan'), invoice: L('owner.ttl_invoice'), pay: L('owner.ttl_pay'), inbox: L('owner.ttl_inbox'), msg: L('owner.ttl_msg'), myreq: L('owner.ttl_myreq'), news: L('owner.ttl_news'), compose: L('owner.ttl_compose'),
    stands: L('owner.ttl_stands'), standcart: L('owner.ttl_standcart'), standplaced: L('owner.ttl_standplaced'), standorders: L('owner.ttl_standorders'), standorder: L('owner.ttl_standorder'), alert: L('owner.ttl_alert'), alertset: L('owner.ttl_alertset'), changephone: L('owner.ttl_changephone'), closebiz: L('owner.ttl_closebiz'), privacy: L('owner.ttl_privacy'), help: L('owner.ttl_help'), roles: L('owner.ttl_roles'),
  };
  const isRoot = stack.length === 1 && ['today', 'customers', 'team', 'shop'].includes(cur.name);
  const tabs: Array<[Screen['name'], string, string]> = [['today', L('owner.tabToday'), IC.home], ['customers', L('owner.tabCustomers'), IC.users], ['team', L('owner.tabTeam'), IC.userplus]];
  if (!isMgr) tabs.push(['shop', L('owner.tabShop'), IC.store]);

  // The owner menu's rows (phone menu and PC sidebar).
  const unread = inboxCount.data?.unread ?? 0;
  const more: Array<{ k: Screen['name']; icon: string; t: string; sub?: string; badge?: number }> = [
    { k: 'reports', icon: IC.chart, t: L('owner.mnReports'), sub: L('owner.mnReportsSub') },
    ...(!isMgr ? [
      { k: 'plan' as const, icon: IC.card, t: L('owner.mnPlan'), sub: L('owner.mnPlanSub') },
      { k: 'inbox' as const, icon: IC.mega, t: L('owner.mnInbox'), sub: unread ? L('owner.mnInboxSub', { a: unread }) : undefined, badge: unread || undefined },
      { k: 'myreq' as const, icon: IC.log, t: L('owner.mnMyReq'), sub: L('owner.mnMyReqSub') },
      { k: 'news' as const, icon: IC.mega, t: L('owner.mnNews'), sub: L('owner.mnNewsSub') },
    ] : []),
    { k: 'log', icon: IC.log, t: L('owner.mnLog'), sub: L('owner.mnLogSub') },
    { k: 'alertset', icon: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0', t: L('owner.mnAlerts'), sub: L('owner.mnAlertsSub') },
    { k: 'datetime', icon: IC.clock, t: L('owner.mnDateTime'), sub: dateTimeSummary(L) },
    ...(!isMgr ? [{ k: 'privacy' as const, icon: IC.lock, t: L('owner.mnPrivacy'), sub: L('owner.mnPrivacySub') }] : []),
    { k: 'security', icon: IC.lock, t: L('owner.mnSecurity'), sub: L('owner.mnSecuritySub') },
    { k: 'help', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01', t: L('owner.mnHelp'), sub: L('owner.mnHelpSub') },
  ];
  const tabLabel = tabs.find(([k]) => k === cur.name)?.[1] ?? '';
  const caret = <svg className={s.pickCaret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;
  // Which branch the numbers on Today are for (owners only; a manager sees their own branch).
  const branchPick = (id: string) => !isMgr && (
    <>
      <label htmlFor={id} className={s.menuLang}>{L('owner.shBranches')}</label>
      <div className={s.pick}>
        <select id={id} className={s.pickSelect} value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">{L('owner.allBranches')}</option>
          {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {caret}
      </div>
    </>
  );
  const langPick = (id: string) => (
    <>
      <label htmlFor={id} className={s.menuLang}>{L('owner.langLbl')}</label>
      <div className={s.pick}>
        <select id={id} className={s.pickSelect} value={lang} onChange={(e) => isLang(e.target.value) && onLang(e.target.value)}>
          {(['en', 'am', 'om'] as Lang[]).map((l) => <option key={l} value={l}>{{ en: 'English', am: 'አማርኛ', om: 'Afaan Oromoo' }[l]}</option>)}
        </select>
        {caret}
      </div>
    </>
  );
  // PC sidebar: the shop, the four tabs, the menu rows, then who is signed in and the language.
  const side = (
    <aside className={s.side} aria-label={L('owner.menuAria')}>
      <div className={s.sideBrand}>
        <img src={deboLogo.src} alt={L('common.appName')} className={s.sideLogo} />
        <div className={s.kicker}>{isMgr ? L('owner.mgrTitle') : L('owner.ownerTitle')}</div>
        <div className={s.biz}>{shop.data?.name ?? ''}</div>
      </div>
      <nav aria-label={L('owner.tabsAria')}>
        {tabs.map(([k, label, icon]) => (
          <button key={k} type="button" className={s.sideItem} aria-current={stack[0].name === k ? 'page' : undefined} onClick={() => tab({ name: k } as Screen)}>
            <Icon d={icon} size={20} color={stack[0].name === k ? '#0f3d3a' : '#56625f'} /><span className={s.sideText}>{label}</span>
            {k === 'today' && attnCount > 0 && <span className={s.badge}>{attnCount}</span>}
          </button>
        ))}
      </nav>
      <div className={s.sideRule} />
      <nav aria-label={L('owner.menuAria')}>
        {more.map((m) => (
          <button key={m.k} type="button" className={s.sideItem} aria-current={stack[0].name === m.k ? 'page' : undefined} onClick={() => setStack([{ name: m.k } as Screen])}>
            <Icon d={m.icon} size={20} color={stack[0].name === m.k ? '#0f3d3a' : '#56625f'} /><span className={s.sideText}>{m.t}</span>
            {m.badge && <span className={s.badge}>{m.badge}</span>}
          </button>
        ))}
      </nav>
      <div className={s.sideMe}>
        <div className={s.menuName} style={{ fontSize: 14 }}>{me.name ?? ''}</div>
        <div className={s.menuSub}>{isMgr ? L('owner.roManager') : L('owner.roOwner')}</div>
        <button type="button" className={s.menuOut} style={{ marginTop: 10 }} onClick={onSignOut}><Icon d={IC.out} size={16} color="#2f4a46" /><span>{L('owner.signOut')}</span></button>
        {branchPick('side_branch')}
        {langPick('side_lang')}
      </div>
    </aside>
  );

  const askSheet = askOpen && <AskSheet L={L} onClose={() => setAskOpen(false)} onSent={(m) => { setAskOpen(false); setToast(m); setBillKey((k) => k + 1); }} />;
  const toastEl = toast && <div className={`${s.toast} tc-fade`} role="status">{toast}</div>;
  // OwnTrialLocked / OwnTrialManager: while the shop is paused for an unpaid plan the lock screen covers
  // the app; the owner can still open the payment form from it.
  // "Where is your shop?" (DECISIONS 2026-12-10): until every branch is pinned, customers cannot find it.
  // Manage as owner (DECISIONS 2026-12-15): always say that Join Debo support is in this business.
  const supportBar = me.actingAdmin ? (
    <div role="status" className={s.supportBar}>
      <span>{L('owner.supportBar', { a: me.actingAdmin })}</span>
      <button type="button" className={s.supportBarBtn} onClick={onSignOut}>{L('owner.supportBarDone')}</button>
    </div>
  ) : null;
  const unpinned = !isMgr ? today.data?.needsLocation ?? [] : [];
  if (unpinned.length && !(lock.data?.locked && cur.name !== 'pay')) {
    return (
      <main className={s.screen}>
        <OfflineBanner L={L} />
        {supportBar}
        <WhereIsShop key={unpinned[0].id} L={L} branches={unpinned}
          onDone={() => { today.reload(); branches.reload(); setToast(L('owner.locSaved')); }} onSignOut={onSignOut} />
        {toastEl}
      </main>
    );
  }
  if (lock.data?.locked && cur.name !== 'pay') {
    return (
      <main className={s.screen}>
        <OfflineBanner L={L} />
        {supportBar}
        <LockScreen L={L} lang={lang} isMgr={isMgr} lock={lock.data} reloadKey={billKey} onPay={(amount) => go({ name: 'pay', purpose: 'plan', amount })} onAsk={() => setAskOpen(true)} />
        {askSheet}
        {toastEl}
      </main>
    );
  }

  return (
    <main className={`${s.screen} ${s.withSide}`}>
      {side}
      <OfflineBanner L={L} />
      {supportBar}
      {/* PC: Today, Team and Shop open with their own heading; Customers has none on the board. */}
      {cur.name === 'customers' && <h1 className={s.deskTitle}>{tabLabel}</h1>}
      {isRoot ? (
        <div className={s.rootHdr}>
          <img src={deboLogo.src} alt={L('common.appName')} className={s.hdrLogo} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className={s.kicker}>{isMgr ? L('owner.mgrTitle') : L('owner.ownerTitle')}</div>
            <div className={s.biz}>{shop.data?.name ?? ''}</div>
          </div>
          <button type="button" className={s.iconBtn} aria-label={L('owner.menuAria')} aria-haspopup="dialog" onClick={() => setMenu(true)}><Icon d={IC.menu} /></button>
        </div>
      ) : (
        <div className={s.subHdr}>
          {/* A page opened from the PC sidebar is the first one: nothing to go back to. */}
          {stack.length > 1 && <button type="button" className={s.iconBtn} aria-label={L('owner.back')} onClick={back}><Icon d={IC.back} /></button>}
          <h1 className={s.subTitle}>{titles[cur.name] ?? ''}</h1>
        </div>
      )}
      <div key={stack.length + cur.name} className={`${s.body} ${stack.length > 1 ? 'tc-panel-work' : 'tc-fade'}`}>{screens[cur.name]()}</div>
      {isRoot && (
        <nav className={s.tabs} aria-label={L('owner.tabsAria')}>
          {tabs.map(([k, label, icon]) => (
            <button key={k} type="button" className={s.tab} aria-current={cur.name === k ? 'page' : undefined} onClick={() => tab({ name: k } as Screen)}>
              <Icon d={icon} color={cur.name === k ? '#0f3d3a' : '#56625f'} />{label}
              {k === 'today' && attnCount > 0 && <span className={s.tabBadge}>{attnCount}</span>}
            </button>
          ))}
        </nav>
      )}
      {menu && (
        <div className={`${s.menuWrap} tc-fade`}>
          <button type="button" className={s.menuDim} aria-label={L('owner.closeMenu')} onClick={() => setMenu(false)} />
          {/* Owner board menu: title and close, who is signed in with Sign out, the rows, then language. */}
          <div className={`${s.menu} tc-panel-work`} role="dialog" aria-modal="true" aria-label={L('owner.menuAria')}>
            <div className={s.menuHdr}>
              <h2 className={s.menuTitle}>{L('owner.menuAria')}</h2>
              <button type="button" className={s.iconBtn} style={{ marginRight: -10 }} aria-label={L('owner.closeMenu')} onClick={() => setMenu(false)} autoFocus><Icon d={IC.x} /></button>
            </div>
            <div className={s.menuMe}>
              <div style={{ minWidth: 0 }}>
                <div className={s.menuName}>{me.name ?? ''}</div>
                <div className={s.menuSub}>{isMgr ? L('owner.roManager') : L('owner.roOwner')}</div>
                <div className={s.menuSub} style={{ marginTop: 2 }}>{me.phone ?? ''}</div>
              </div>
              <button type="button" className={s.menuOut} onClick={onSignOut}><Icon d={IC.out} size={16} color="#2f4a46" /><span>{L('owner.signOut')}</span></button>
            </div>
            {branchPick('menu_branch')}
            <ul className={`${s.menuRows} ${s.rows}`}>
              {more.map((m) => <Row key={m.k} icon={m.icon} title={m.t} sub={m.sub} onClick={() => { setMenu(false); go({ name: m.k } as Screen); }} right={m.badge ? <span className={s.badge}>{m.badge}</span> : undefined} />)}
            </ul>
            {langPick('menu_lang')}
          </div>
        </div>
      )}
      {askSheet}
      {toastEl}
    </main>
  );
}

// ---------------------------------------------------------------- shared pieces
