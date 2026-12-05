import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { brl, type Cents } from '../lib/money';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, []);
  return (
    <div class="sheet-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="grab" />
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Formata centavos como no PIX: digitar 1, 5, 0 mostra R$ 1,50 */
export function maskCents(c: Cents): string {
  return brl(c).replace(/\u00a0/g, ' ');
}
export function digitsToCents(s: string): Cents {
  const d = s.replace(/\D/g, '').slice(0, 13);
  return d ? Number(d) : 0;
}

/** Campo de dinheiro estilo PIX: os números entram pelos centavos; teclado numérico no celular */
export function CentsField({ value, onChange, class: cls = 'input money', style, ariaLabel, autoFocus }: { value: Cents; onChange: (c: Cents) => void; class?: string; style?: Record<string, string | number>; ariaLabel?: string; autoFocus?: boolean }) {
  return (
    <input
      class={cls}
      style={style}
      inputMode="numeric"
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      value={maskCents(value)}
      onInput={(e) => {
        const el = e.target as HTMLInputElement;
        const c = digitsToCents(el.value);
        el.value = maskCents(c);
        el.setSelectionRange(el.value.length, el.value.length);
        onChange(c);
      }}
      onFocus={(e) => { const el = e.target as HTMLInputElement; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); }}
    />
  );
}

export function MoneyInput({ value, onChange, label, autoFocus }: { value: Cents; onChange: (c: Cents) => void; label: string; autoFocus?: boolean }) {
  return (
    <label class="field">
      <span>{label}</span>
      <CentsField value={value} onChange={onChange} autoFocus={autoFocus} />
    </label>
  );
}

export function TextInput({ value, onChange, label, placeholder, type = 'text', inputMode }: { value: string; onChange: (s: string) => void; label: string; placeholder?: string; type?: 'text' | 'month' | 'number'; inputMode?: 'numeric' | 'text' }) {
  return (
    <label class="field">
      <span>{label}</span>
      <input class="input" {...({ type } as Record<string, string>)} inputMode={inputMode} placeholder={placeholder} value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
    </label>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button class="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Seg<T extends string>({ value, options, onChange, wide }: { value: T; options: [T, string][]; onChange: (v: T) => void; wide?: boolean }) {
  return (
    <div class={wide ? 'seg wrap' : 'seg'} role="group">
      {options.map(([v, l]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export function Empty({ icon, title, text, action, onAction }: { icon: ComponentChildren; title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <div class="empty">
      <div class="ico">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <button class="btn" onClick={onAction}>{action}</button>}
    </div>
  );
}
