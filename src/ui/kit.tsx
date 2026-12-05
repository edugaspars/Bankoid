import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { brl, parseBRL, type Cents } from '../lib/money';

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

/** Campo de dinheiro: mostra "1.234,56" e devolve centavos */
export function MoneyInput({ value, onChange, label, autoFocus }: { value: Cents; onChange: (c: Cents) => void; label: string; autoFocus?: boolean }) {
  const [text, setText] = useState(value ? brl(value).replace('R$', '').trim() : '');
  return (
    <label class="field">
      <span>{label}</span>
      <input
        class="input money"
        inputMode="decimal"
        placeholder="0,00"
        value={text}
        autoFocus={autoFocus}
        onInput={(e) => {
          const t = (e.target as HTMLInputElement).value;
          setText(t);
          const c = parseBRL(t);
          onChange(c ?? 0);
        }}
      />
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

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="group">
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
