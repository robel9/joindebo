import type { KeyboardEvent } from 'react';

/**
 * Enter in a text field presses the screen's main button (the one marked `data-enter`), as a
 * form would. The sign-in and sign-up screens have no <form>, so put this on their container.
 * A busy or disabled button is left alone, and Enter while typing with an input method is ignored.
 */
export function enterSubmits(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  const el = e.target as HTMLElement;
  if (el.tagName !== 'INPUT' || ['checkbox', 'radio', 'button', 'submit', 'file'].includes((el as HTMLInputElement).type)) return;
  const btn = e.currentTarget.querySelector<HTMLButtonElement>('button[data-enter]');
  if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.getAttribute('aria-busy') === 'true') return;
  e.preventDefault();
  btn.click();
}
