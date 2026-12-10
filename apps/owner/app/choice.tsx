'use client';

import s from './app.module.css';

/**
 * One choice from a short list, shown as a dropdown box (the owner asked for
 * dropdowns instead of rows of pill buttons, DECISIONS 2026-12-10).
 */
export function Choice<T extends string | number>({ value, options, onChange, label, id, style }: {
  value: T | null | undefined;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
  label: string;
  id?: string;
  style?: React.CSSProperties;
}) {
  const at = options.findIndex(([v]) => v === value);
  return (
    <div className={s.pick} style={{ marginTop: 4, ...style }}>
      <select id={id} className={s.pickSelect} aria-label={label} value={at < 0 ? '' : String(at)}
        onChange={(e) => { const o = options[Number(e.target.value)]; if (o) onChange(o[0]); }}>
        {at < 0 && <option value="" disabled>{label}</option>}
        {options.map(([v, l], i) => <option key={String(v)} value={String(i)}>{l}</option>)}
      </select>
      <svg className={s.pickCaret} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </div>
  );
}
