'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@temelash/i18n';
import { ApiFailure, authed } from '@temelash/ui';
import { IC, Icon, useLoad, type Lfn, PhoneInput } from './owner-ui';
import s from './app.module.css';
import { BOX, type Branch, FX, FX_STEP, type Person, when } from './owner-shared';

/** OwnTeam, OwnStaffDetail, OwnStaffNew (add and edit) and OwnStaffPin. */

/** OwnTeam status pill: words and colours as on the board. */
const ST_LABEL = { active: 'owner.stActive', invited: 'owner.stInvited', locked: 'owner.stLocked', off: 'owner.stOff' } as const;
const ST_COLOR = { active: ['#333', '1.5px solid #bdbdbd'], invited: ['#444', '1.5px dashed #8a8a8a'], locked: ['#b3261e', '1.5px solid #b3261e'], off: ['#595959', '1.5px solid #d6d6d6'] } as const;
const TEAM_IC = { settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  key: 'M15 7a4 4 0 1 1-3.5 6L5 19.5V22H2v-3l6.5-6.5A4 4 0 0 1 15 7zM16 8h.01', signout: 'M9 4H5v16h4M15 8l4 4-4 4M19 12H9', unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', gift: 'M4 10h16v10H4zM3 10h18M12 10v10M12 10C9.5 5.5 6 6.5 7.5 8.5 8.5 9.8 10.5 10 12 10zM12 10c2.5-4.5 6-3.5 4.5-1.5-1 1.3-3 1.5-4.5 1.5z' };
const roleOf = (L: Lfn, r: string) => (r === 'manager' ? L('owner.mgrTitle') : L('staff.role'));

function StatusPill({ L, state }: { L: Lfn; state: NonNullable<Person['state']> }) {
  const [c, b] = ST_COLOR[state];
  return <span style={{ flex: 'none', display: 'inline-block', padding: '3px 10px', borderRadius: 12, border: b, fontSize: 13, lineHeight: '18px', fontWeight: 700, color: c }}>{L(ST_LABEL[state])}</span>;
}

/** A row as on the owner boards: icon, title and sub, a value, and the chevron. */
export function BoardRow({ ico, t, sub, v, sc = '#555', first, onClick }: { ico: string; t: string; sub?: string; v?: string; sc?: string; first: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ width: '100%', minHeight: 60, padding: '8px 0', border: 0, borderTop: first ? 'none' : '1.5px dashed #e0e0e0', background: 'none', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#333', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
      <Icon d={ico} size={22} color="#444" />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{t}</span>
        {sub && <span style={{ display: 'block', marginTop: 1, fontSize: 13, lineHeight: '18px', color: sc }}>{sub}</span>}
      </span>
      {v && <span style={{ flex: 'none', fontSize: 13, fontWeight: 700, color: '#333' }}>{v}</span>}
      <Icon d={IC.chev} size={18} color="#8a8a8a" />
    </button>
  );
}

export function Team({ L, lang, isMgr, branchName, onOpen, onAdd, onRoles, onRules, onToast }: { L: Lfn; lang: Lang; isMgr: boolean; branchName: string; onOpen: (id: string) => void; onAdd: () => void; onRoles: () => void; onRules: () => void; onToast: (m: string) => void }) {
  const team = useLoad<Person[]>('/owner/team');
  const rules = useLoad<{ hourlyLimit: number | null }>(isMgr ? null : '/owner/rules');
  const list = team.data ?? [];
  // Staff sign-in link: copied for SMS or Telegram (OwnTeam "Staff sign-in link").
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/staff`); } catch { /* the toast still says where it goes */ }
    onToast(L('owner.linkCopied'));
  };
  const line = (p: Person) => {
    const st = p.state ?? 'active';
    if (st === 'active') return p.role === 'manager' ? (p.lastSeen ? L('owner.lastSeen', { a: when(p.lastSeen, lang) }) : '') : L('owner.stampsToday', { a: p.stampsToday ?? 0 }, p.stampsToday ?? 0);
    return st === 'invited' ? L('owner.neverSignedIn') : st === 'locked' ? L('owner.lockedHint') : L('owner.offHint');
  };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#333' }}>{L('owner.teamTitle', { a: list.length })}</h1>
        <button type="button" onClick={onAdd} style={{ flex: 'none', minHeight: 44, padding: '0 16px', border: 0, borderRadius: 22, background: '#333', color: '#fff', display: 'flex', alignItems: 'center', gap: 6, font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
          <Icon d="M12 5v14M5 12h14" size={18} color="#fff" /><span>{L('owner.addPerson')}</span>
        </button>
      </div>
      {isMgr && (
        <div style={{ marginTop: 12, display: 'flex' }}>
          <div className={s.scope} style={{ marginTop: 0 }}><Icon d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" size={16} color="#444" /><span>{L('owner.mgScope', { a: branchName })}</span></div>
        </div>
      )}
      {list.map((p) => (
        <button key={p.id} type="button" onClick={() => onOpen(p.id)}
          style={{ ...BOX, width: '100%', marginTop: 8, padding: '12px 14px', border: 0, display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', color: '#333', font: "400 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", cursor: 'pointer' }}>
          <span style={{ flex: 'none', width: 44, height: 44, borderRadius: '50%', background: '#f3f3f3', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, color: '#444' }}>{p.name.charAt(0).toUpperCase()}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>{p.name}</span>
            <span style={{ display: 'block', fontSize: 13, lineHeight: '18px', color: '#595959' }}>{[roleOf(L, p.role), (p.branchNames ?? []).join(', ')].filter(Boolean).join(' · ')}</span>
            <span style={{ display: 'block', fontSize: 13, lineHeight: '18px', color: '#595959' }}>{line(p)}</span>
          </span>
          <StatusPill L={L} state={p.state ?? 'active'} />
        </button>
      ))}
      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.teamMore')}</div>
      <div style={{ ...BOX, marginTop: 12, padding: '0 16px' }}>
        {!isMgr && <BoardRow first ico={TEAM_IC.settings} t={L('owner.tlRules')} sub={rules.data?.hourlyLimit ? L('owner.tlRulesSub', { a: rules.data.hourlyLimit }) : undefined} onClick={onRules} />}
        <BoardRow first={isMgr} ico={TEAM_IC.shield} t={L('owner.tlRoles')} sub={L('owner.tlRolesSub')} onClick={onRoles} />
        <BoardRow first={false} ico={TEAM_IC.link} t={L('owner.tlLink')} sub={L('owner.tlLinkSub')} v={L('owner.copy')} onClick={copyLink} />
      </div>
    </>
  );
}

export function PersonScreen({ L, lang, id, isMgr, onToast, onGone, onEdit, onPin }: { L: Lfn; lang: Lang; id: string; isMgr: boolean; onToast: (m: string) => void; onGone: () => void; onEdit: (id: string) => void; onPin: (p: StaffPinInfo) => void }) {
  const team = useLoad<Person[]>('/owner/team');
  const act = useLoad<{ today: number; week: number; handPct: number; recent: Array<{ at: string; kind: 'stamp' | 'hand' | 'reward'; branch: string | null; phone: string | null }> }>(`/owner/team/${id}/activity`);
  const rules = useLoad<{ hourlyLimit: number | null }>('/owner/rules');
  const [confirm, setConfirm] = useState<null | 'reset' | 'off' | 'out' | 'del'>(null);
  const p = team.data?.find((x) => x.id === id);
  if (!p) return null;
  const st = p.state ?? 'active';
  const post = (path: string, body: object = {}) => authed<Record<string, unknown>>('owner', 'POST', `/owner/team/${id}/${path}`, body);
  const done = (m: string) => { onToast(m); team.reload(); act.reload(); };
  const pinAge = p.pinSetAt ? Math.max(0, Math.floor((Date.now() - Date.parse(p.pinSetAt)) / 86_400_000)) : 0;
  const pinLine = p.pinDaysLeft === null ? L('owner.sdPinNever', { a: pinAge }) : p.pinDaysLeft <= 0 ? L('owner.sdPinToday') : L('owner.sdPinLine', { a: pinAge, b: p.pinDaysLeft });
  const pinRed = p.pinDaysLeft !== null && p.pinDaysLeft <= 14;
  const cashier = p.role === 'staff';
  const warn = st === 'locked' ? L('owner.warnLocked', { a: p.name }) : st === 'invited' ? L('owner.warnInvited') : st === 'off' ? L('owner.warnOff') : '';
  const sheets = {
    reset: { t: L('owner.cfResetT', { a: p.name }), x: L('owner.cfResetX'), y: L('owner.cfResetY'), red: false, go: async () => { const r = await post('reset-pin'); onPin({ mode: 'reset', id, who: p.name, phone: p.phone, pin: String(r.tempPin), role: p.role }); } },
    off: { t: L('owner.cfOffT', { a: p.name }), x: L('owner.cfOffX'), y: L('owner.cfOffY'), red: true, go: async () => { await post('remove'); done(L('owner.toastOff', { a: p.name })); } },
    del: { t: L('owner.cfDelT', { a: p.name }), x: L('owner.cfDelX'), y: L('owner.cfDelY'), red: true, go: async () => { await post('delete'); onToast(L('owner.toastDeleted', { a: p.name })); } },
    out: { t: L('owner.cfOutT', { a: p.name }), x: L('owner.cfOutX'), y: L('owner.cfOutY'), red: false, go: async () => { await post('signout-all'); done(L('owner.toastOutAll', { a: p.name })); } },
  };
  const rows: Array<{ ico: string; t: string; s: string; sc?: string; go: () => void }> = [{ ico: TEAM_IC.key, t: L('owner.sdReset'), s: L('owner.sdResetSub'), go: () => setConfirm('reset') }];
  if (st === 'locked') rows.push({ ico: TEAM_IC.unlock, t: L('owner.sdUnlock'), s: L('owner.sdUnlockSub'), go: async () => { await post('unlock'); done(L('owner.toastUnlock', { a: p.name })); } });
  if (st === 'active' || st === 'invited') rows.push({ ico: TEAM_IC.signout, t: L('owner.sdOutAll'), s: L('owner.sdOutAllSub'), go: () => setConfirm('out') });
  if (!isMgr) rows.push({ ico: TEAM_IC.pencil, t: L('owner.sdChange'), s: L('owner.sdChangeSub'), go: () => onEdit(id) });
  if (st === 'off') rows.push({ ico: IC.check, t: L('owner.sdOn'), s: L('owner.sdOnSub'), go: async () => { await post('enable'); done(L('owner.toastOn', { a: p.name })); } });
  // Delete: only once access is turned off; the history stays (DECISIONS 2026-11-25).
  if (st === 'off') rows.push({ ico: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', t: L('owner.sdDelete'), s: L('owner.sdDeleteSub'), sc: '#b3261e', go: () => setConfirm('del') });
  else rows.push({ ico: IC.x, t: L('owner.sdOff'), s: L('owner.sdOffSub'), sc: '#b3261e', go: () => setConfirm('off') });
  const recentIco = { stamp: IC.check, hand: TEAM_IC.pencil, reward: TEAM_IC.gift } as const;
  const recentT = (k: 'stamp' | 'hand' | 'reward') => (k === 'reward' ? L('owner.rewardLine') : k === 'hand' ? `${L('owner.stampLine')} · ${L('owner.byHand')}` : L('owner.stampLine'));
  const cf = confirm ? sheets[confirm] : null;
  return (
    <>
      <div style={{ ...BOX, marginTop: 4, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ flex: 'none', width: 56, height: 56, borderRadius: '50%', background: '#f3f3f3', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 21, fontWeight: 700, color: '#444' }}>{p.name.charAt(0).toUpperCase()}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#333' }}>{p.name}</div>
            <div style={{ marginTop: 2, fontSize: 14, color: '#444' }}>{p.phone}</div>
            <div style={{ marginTop: 2, fontSize: 13, color: '#595959' }}>{[roleOf(L, p.role), (p.branchNames ?? []).join(', ')].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div style={{ marginTop: 12 }}><StatusPill L={L} state={st} /></div>
        {cashier && <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: '18px', color: '#444' }}>{p.hourlyLimit ? L('owner.sdLimOwn', { a: p.hourlyLimit }, p.hourlyLimit) : L('owner.sdLimDef', { a: rules.data?.hourlyLimit ?? '–' })}</p>}
        {st === 'active' && <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: '18px', color: pinRed ? '#b3261e' : '#555', fontWeight: pinRed ? 700 : 400 }}>{pinLine}</p>}
        {warn && <p role="status" style={{ margin: '12px 0 0', padding: '10px 12px', border: '1.5px dashed #b3261e', borderRadius: 10, fontSize: 13, lineHeight: '18px', fontWeight: 700, color: '#b3261e' }}>{warn}</p>}
      </div>
      {st === 'active' && cashier && act.data && (
        <>
          <div className={s.section} style={{ marginTop: 20 }}>{L('owner.sdStats')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            {([[act.data.today, L('owner.today')], [act.data.week, L('owner.thisWeek')], [`${act.data.handPct}%`, L('owner.byHandShort')]] as Array<[string | number, string]>).map(([v, l]) => (
              <div key={l} style={{ ...BOX, padding: '12px 8px', textAlign: 'center' }}>
                <div style={{ fontSize: 22, lineHeight: '26px', fontWeight: 700, color: '#333' }}>{v}</div>
                <div style={{ marginTop: 2, fontSize: 13, lineHeight: '16px', color: '#595959' }}>{l}</div>
              </div>
            ))}
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{act.data.handPct >= 15 ? L('owner.handHigh', { a: act.data.handPct }) : L('owner.handNormal', { a: act.data.handPct })}</p>
        </>
      )}
      <div className={s.section} style={{ marginTop: 22 }}>{L('owner.sdActions')}</div>
      <div style={{ ...BOX, marginTop: 12, padding: '0 16px' }}>
        {rows.map((r, i) => <BoardRow key={r.t} first={i === 0} ico={r.ico} t={r.t} sub={r.s} sc={r.sc} onClick={r.go} />)}
      </div>
      {st === 'active' && cashier && !!act.data?.recent.length && (
        <>
          <div className={s.section} style={{ marginTop: 22 }}>{L('owner.sdRecent')}</div>
          <div style={{ ...BOX, padding: '4px 16px' }}>
            {act.data.recent.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}>
                <Icon d={recentIco[r.kind]} size={20} color="#444" />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: '#333' }}>{recentT(r.kind)}</div>
                  <div style={{ fontSize: 13, lineHeight: '18px', color: '#595959' }}>{[r.phone, r.branch, when(r.at, lang)].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {cf && (
        <div className={`${s.dim} tc-fade`} onClick={() => setConfirm(null)}>
          <div className={`${s.sheet} tc-sheet`} role="dialog" aria-modal="true" aria-label={cf.t} onClick={(e) => e.stopPropagation()}>
            <h2 className={s.h1} style={{ fontSize: 20 }}>{cf.t}</h2>
            <p className={s.help}>{cf.x}</p>
            <button type="button" className={s.cta} style={cf.red ? { background: '#b3261e' } : undefined} onClick={async () => { setConfirm(null); await cf.go(); if (confirm === 'off' || confirm === 'del') onGone(); }}>{cf.y}</button>
            <button type="button" className={s.ghost} onClick={() => setConfirm(null)}>{L('owner.cancel')}</button>
          </div>
        </div>
      )}
    </>
  );
}

export type StaffPinInfo = { mode: 'new' | 'reset'; id: string; who: string; phone: string; pin: string; role: string };
const SN_CHIP = (on: boolean) => ({ minHeight: 44, padding: '0 16px', borderRadius: 22, border: on ? '1.5px solid #333' : '1.5px solid #bdbdbd', background: on ? '#333' : '#fff', color: on ? '#fff' : '#333', font: "700 14px 'Lato', 'Noto Sans Ethiopic', system-ui, sans-serif", letterSpacing: 0.3, cursor: 'pointer' }) as const;
const SN_SEC = { margin: '16px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#595959' } as const;
const SN_LBL = { display: 'block', margin: '16px 0 6px', fontSize: 13, letterSpacing: 0.7, color: '#555' } as const;
const SN_ERR = { margin: '6px 0 0', fontSize: 13, lineHeight: '18px', color: '#b3261e' } as const;

/** OwnStaffNew: add a person, or (editId) change their role, branches and own hourly limit. */
export function StaffForm({ L, isMgr, branches, editId, onCreated, onSaved }: { L: Lfn; isMgr: boolean; branches: Branch[]; editId?: string; onCreated: (p: StaffPinInfo) => void; onSaved: () => void }) {
  const team = useLoad<Person[]>(editId ? '/owner/team' : null);
  const rules = useLoad<{ hourlyLimit: number | null }>(isMgr ? null : '/owner/rules');
  const editing = editId ? team.data?.find((x) => x.id === editId) : undefined;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'staff' | 'manager'>('staff');
  // A manager adds cashiers at their own branch only, which is the one branch they see.
  const [sel, setSel] = useState<string[]>(isMgr && branches[0] ? [branches[0].id] : []);
  const [own, setOwn] = useState(false);
  const [lim, setLim] = useState(0);
  const [errN, setErrN] = useState(false);
  const [errP, setErrP] = useState<'' | 'bad' | 'dup'>('');
  const [errB, setErrB] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [filled, setFilled] = useState(false);
  const teamLimit = rules.data?.hourlyLimit ?? 0;
  useEffect(() => {
    if (!editing || filled) return;
    setFilled(true);
    setName(editing.name);
    setPhone(editing.phone);
    setRole(editing.role === 'manager' ? 'manager' : 'staff');
    setSel(editing.branches);
    setOwn(editing.hourlyLimit !== null);
    setLim(editing.hourlyLimit ?? teamLimit);
  }, [editing, filled, teamLimit]);
  useEffect(() => { if (!own && teamLimit) setLim(teamLimit); }, [teamLimit, own]);
  if (editId && !editing) return null;
  const toggle = (id: string) => { setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]); setErrB(false); };
  const limOn = !isMgr && role === 'staff';
  const save = async () => {
    const eN = !name.trim();
    const eP = phone.replace(/\D/g, '').length < 9 ? 'bad' : '';
    const eB = sel.length === 0;
    setErrN(eN);
    setErrP(eP);
    setErrB(eB);
    if (eN || eP || eB) return;
    setBusy(true);
    setErr('');
    const body = { role, branchIds: sel, limit: limOn && own ? lim : null };
    try {
      if (editId) {
        await authed('owner', 'POST', `/owner/team/${editId}/edit`, body);
        onSaved();
      } else {
        const r = await authed<{ id: string; tempPin: string }>('owner', 'POST', '/owner/team', { ...body, name: name.trim(), phone });
        onCreated({ mode: 'new', id: r.id, who: name.trim(), phone, pin: r.tempPin, role });
      }
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'phone_in_use') setErrP('dup');
      else if (e instanceof ApiFailure && e.code === 'bad_phone') setErrP('bad');
      else setErr(L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  const roles: Array<['staff' | 'manager', string]> = isMgr ? [['staff', L('owner.roCashier')]] : [['staff', L('owner.roCashier')], ['manager', L('owner.roManager')]];
  return (
    <>
      <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: '20px', color: '#555' }}>{L('owner.snHelp')}</p>
      <label htmlFor="f_sname" style={SN_LBL}>{L('owner.snName')}</label>
      <input id="f_sname" className={s.input} type="text" maxLength={40} autoComplete="off" placeholder="Selam W." value={name} readOnly={!!editId} onChange={(e) => { setName(e.target.value); setErrN(false); }} />
      <p role="alert" style={SN_ERR}>{errN ? L('owner.snNeedName') : ''}</p>
      <label htmlFor="f_sphone" style={{ ...SN_LBL, marginTop: 12 }}>{L('owner.phoneLbl')}</label>
      <PhoneInput id="f_sphone" value={phone} readOnly={!!editId} onChange={(v) => { setPhone(v); setErrP(''); }} />
      <p role="alert" style={SN_ERR}>{errP === 'dup' ? L('owner.snDup') : errP ? L('join.errPhone') : ''}</p>
      <div style={SN_SEC}>{L('owner.snRole')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {roles.map(([v, l]) => <button key={v} type="button" aria-pressed={role === v} style={SN_CHIP(role === v)} onClick={() => setRole(v)}>{l}</button>)}
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{role === 'manager' ? L('owner.roleHelpMgr') : L('owner.roleHelpCash')}</p>
      <div style={SN_SEC}>{L('owner.snBranch')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {branches.map((br) => <button key={br.id} type="button" aria-pressed={sel.includes(br.id)} style={SN_CHIP(sel.includes(br.id))} onClick={() => toggle(br.id)}>{br.name}</button>)}
      </div>
      <p role="alert" style={{ ...SN_ERR, margin: '6px 4px 0' }}>{errB ? L('owner.snNeedBranch') : ''}</p>
      {limOn && (
        <>
          <div style={SN_SEC}>{L('owner.limSecLbl')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" aria-pressed={!own} style={SN_CHIP(!own)} onClick={() => setOwn(false)}>{L('owner.limSame', { a: teamLimit })}</button>
            <button type="button" aria-pressed={own} style={SN_CHIP(own)} onClick={() => { setOwn(true); if (!lim) setLim(teamLimit || 20); }}>{L('owner.limOwn')}</button>
          </div>
          {own && (
            <div style={{ ...BOX, marginTop: 10, padding: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 56 }}>
                <span style={{ fontSize: 14, color: '#333', flex: 1 }}>{L('owner.ruPerHour')}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button type="button" aria-label="-" style={FX_STEP} onClick={() => setLim(Math.max(1, lim - 1))}><Icon d={FX.minus} size={20} color="#333" /></button>
                  <span aria-live="polite" style={{ minWidth: 62, textAlign: 'center', fontSize: 17, fontWeight: 700, color: '#333' }}>{lim}</span>
                  <button type="button" aria-label="+" style={FX_STEP} onClick={() => setLim(Math.min(1000, lim + 1))}><Icon d={FX.plus} size={20} color="#333" /></button>
                </span>
              </div>
            </div>
          )}
          <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.limSecHelp')}</p>
        </>
      )}
      {!editId && (
        <div style={{ ...BOX, marginTop: 16, padding: 14 }}>
          <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.snPinNote')}</p>
        </div>
      )}
      <p role="alert" className={s.alert}>{err}</p>
      <button type="button" className={s.cta} aria-busy={busy} disabled={busy} onClick={save}>{editId ? L('owner.snSave') : L('owner.snCreate')}</button>
    </>
  );
}

/** OwnStaffPin: the temporary PIN once, "Text the PIN and link", and the three steps for the person. */
export function StaffPin({ L, info, onDone }: { L: Lfn; info: StaffPinInfo; onDone: () => void }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      await authed('owner', 'POST', `/owner/team/${info.id}/text-pin`, { pin: info.pin });
      setSent(true);
    } catch {
      setErr(L('common.offline'));
    } finally {
      setBusy(false);
    }
  };
  // Cashiers sign in at /staff; managers at /owner, with an SMS code.
  const mgr = info.role === 'manager';
  const steps = [L(mgr ? 'owner.pm1' : 'owner.ps1'), L(mgr ? 'owner.pm2' : 'owner.ps2'), L('owner.ps3')];
  return (
    <>
      <div style={{ marginTop: 14, textAlign: 'center' }}>
        <div className="tc-slam-work" style={{ display: 'inline-flex', width: 72, height: 72, borderRadius: '50%', background: '#333', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h1 style={{ margin: '14px 0 0', fontSize: 20, fontWeight: 700, color: '#333' }}>{info.mode === 'reset' ? L('owner.pinResetTitle', { a: info.who }) : L('owner.pinNewTitle', { a: info.who })}</h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: '20px', color: '#444' }}>{info.mode === 'reset' ? L('owner.pinResetSub') : L('owner.pinNewSub')}</p>
      </div>
      <div style={{ ...BOX, marginTop: 18, padding: 16 }}>
        <div style={{ fontSize: 13, letterSpacing: 0.8, color: '#595959', textAlign: 'center' }}>{L('owner.tempPinLbl')}</div>
        <div style={{ marginTop: 8, textAlign: 'center', fontSize: 36, fontWeight: 700, letterSpacing: 8, color: '#222', padding: '12px 0', border: '1.5px dashed #9a9a9a', borderRadius: 10 }}>{info.pin.slice(0, 3)} {info.pin.slice(3)}</div>
        <p style={{ margin: '10px 0 0', textAlign: 'center', fontSize: 13, lineHeight: '18px', color: '#555' }}>{L('owner.tempOnce')}</p>
      </div>
      <button type="button" className={s.outline} style={{ marginTop: 12, minHeight: 52 }} aria-busy={busy} disabled={busy || sent} onClick={send}>{sent ? L('owner.smsSent', { a: info.phone }) : L('owner.smsSend', { a: info.phone })}</button>
      {sent && <p role="status" className={s.muted} style={{ margin: '6px 4px 0' }}>{L('owner.smsToast')}</p>}
      <p role="alert" className={s.alert}>{err}</p>
      <div style={{ margin: '20px 4px 8px', fontSize: 13, letterSpacing: 0.8, color: '#595959' }}>{L('owner.stepsLbl')}</div>
      <div style={{ ...BOX, padding: '4px 16px' }}>
        {steps.map((t, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '9px 0', borderTop: i === 0 ? 'none' : '1.5px dashed #e0e0e0' }}>
            <span style={{ flex: 'none', width: 26, height: 26, borderRadius: '50%', background: '#f3f3f3', textAlign: 'center', fontSize: 13, lineHeight: '26px', fontWeight: 700, color: '#333' }}>{i + 1}</span>
            <span style={{ fontSize: 14, lineHeight: '20px', color: '#444' }}>{t}</span>
          </div>
        ))}
      </div>
      <button type="button" className={s.cta} style={{ marginTop: 18 }} onClick={onDone}>{L('owner.done')}</button>
    </>
  );
}
