import { useState } from 'preact/hooks';
import { update } from '../store';
import { brl, parseBRL, type Cents } from '../lib/money';
import { addMonths, monthOf, monthShort, type Month } from '../lib/month';
import { uid, type Debt } from '../model/types';
import { MoneyInput, Seg, Sheet, TextInput } from '../ui/kit';

/**
 * Financiamento/parcelamento com valor por mês editável.
 * Atalhos: "mesmo valor por N meses" e colar uma coluna do Excel.
 */
export function DebtSheet({ debt, onClose }: { debt?: Debt; onClose: () => void }) {
  const start = monthOf(new Date());
  const [name, setName] = useState(debt?.name ?? '');
  const [group, setGroup] = useState<'casa' | 'outra'>(debt?.group ?? 'casa');
  const [day, setDay] = useState(String(debt?.day ?? 10));
  const [payments, setPayments] = useState<Record<Month, Cents>>(debt?.payments ?? {});
  const [fillValue, setFillValue] = useState(0);
  const [fillN, setFillN] = useState('');
  const [paste, setPaste] = useState('');
  const [pasteFrom, setPasteFrom] = useState(start);
  const [extra, setExtra] = useState(0);

  const months = (() => {
    const keys = Object.keys(payments).filter((m) => m >= start && payments[m] > 0).sort();
    const last = keys[keys.length - 1];
    const n = (last ? Math.max(12, monthsBetween(start, last) + 1) : 12) + extra;
    return Array.from({ length: n }, (_, i) => addMonths(start, i));
  })();

  const remaining = Object.entries(payments).filter(([m]) => m >= start).reduce((a, [, v]) => a + v, 0);

  const fill = () => {
    const n = Number(fillN);
    if (!fillValue || !n) return;
    const p = { ...payments };
    for (let i = 0; i < n; i++) p[addMonths(start, i)] = fillValue;
    setPayments(p);
  };
  const applyPaste = () => {
    const vals = paste.split(/\r?\n/).map((l) => l.split('\t').pop()!.trim()).filter(Boolean).map(parseBRL);
    const p = { ...payments };
    vals.forEach((v, i) => { if (v != null) p[addMonths(pasteFrom, i)] = Math.abs(v); });
    setPayments(p);
    setPaste('');
  };

  const save = () => {
    update((d) => {
      const x: Debt = { id: debt?.id ?? uid(), name: name.trim() || 'Financiamento', group, day: Number(day) || 10, payments: clean(payments) };
      const i = d.debts.findIndex((y) => y.id === x.id);
      if (i >= 0) d.debts[i] = x; else d.debts.push(x);
    });
    onClose();
  };

  return (
    <Sheet title={debt ? debt.name : 'Financiamento ou parcelamento'} onClose={onClose}>
      <TextInput label="Nome" value={name} onChange={setName} placeholder="Ex.: Financiamento, Entrada do imóvel" />
      <Seg value={group} onChange={setGroup} options={[['casa', 'Casa'], ['outra', 'Outra dívida']]} />
      <TextInput label="Dia que vence" value={day} onChange={setDay} inputMode="numeric" />

      <div class="card" style={{ background: 'var(--bg)', boxShadow: 'none', padding: 16 }}>
        <div class="label">Falta pagar</div>
        <div class="mid">{brl(remaining)}</div>
      </div>

      <details style={{ marginBottom: 14 }}>
        <summary class="label" style={{ padding: '10px 0', cursor: 'pointer' }}>Preencher rápido</summary>
        <div class="fields-2">
          <MoneyInput label="Valor" value={fillValue} onChange={setFillValue} />
          <TextInput label="Por quantos meses" value={fillN} onChange={setFillN} inputMode="numeric" />
        </div>
        <button class="btn ghost" onClick={fill}>Preencher a partir de {monthShort(start)}</button>
        <label class="field" style={{ marginTop: 16 }}>
          <span>Ou cole a coluna de valores do Excel</span>
          <textarea class="input" rows={4} value={paste} onInput={(e) => setPaste((e.target as HTMLTextAreaElement).value)} placeholder={'1.523,40\n1.519,87\n...'} />
        </label>
        <div class="fields-2">
          <TextInput label="Primeiro mês colado" value={pasteFrom} onChange={setPasteFrom} type="month" />
          <button class="btn ghost" style={{ alignSelf: 'end', marginBottom: 14 }} onClick={applyPaste} disabled={!paste.trim()}>Aplicar</button>
        </div>
      </details>

      <div class="label" style={{ marginBottom: 6 }}>Valor de cada mês</div>
      <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        {months.map((m) => (
          <div key={m} class="row" style={{ padding: '6px 16px' }}>
            <div class="grow">{monthShort(m)}</div>
            <input
              class="input" style={{ maxWidth: 150, textAlign: 'right', minHeight: 44 }} inputMode="decimal" placeholder="0,00"
              value={payments[m] ? brl(payments[m]).replace('R$', '').trim() : ''}
              onChange={(e) => {
                const v = parseBRL((e.target as HTMLInputElement).value);
                setPayments({ ...payments, [m]: v ? Math.abs(v) : 0 });
              }}
            />
          </div>
        ))}
      </div>
      <button class="btn plain" onClick={() => setExtra(extra + 12)}>Mostrar mais meses</button>

      <div class="btns">
        <button class="btn" onClick={save}>Salvar</button>
        {debt && <button class="btn plain" onClick={() => { update((d) => { d.debts = d.debts.filter((x) => x.id !== debt.id); }); onClose(); }}>Apagar</button>}
      </div>
    </Sheet>
  );
}

function monthsBetween(a: Month, b: Month) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
function clean(p: Record<Month, Cents>) {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v > 0));
}
