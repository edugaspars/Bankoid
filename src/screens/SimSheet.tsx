import { useMemo, useState } from 'preact/hooks';
import { getData, update } from '../store';
import { brl } from '../lib/money';
import { addMonths, monthName, monthOf, monthShort } from '../lib/month';
import { simulate } from '../model/projection';
import { uid } from '../model/types';
import { MoneyInput, Sheet, TextInput } from '../ui/kit';

const N = [1, 2, 3, 4, 5, 6, 8, 10, 12];

/** Mês da fatura em que cai uma compra feita hoje */
export function nextBillMonth(today: Date, closingDay: number, dueDay: number): string {
  const cur = monthOf(today);
  const closeMonth = today.getDate() < closingDay ? cur : addMonths(cur, 1);
  return dueDay <= closingDay ? addMonths(closeMonth, 1) : closeMonth;
}

export function SimSheet({ onClose }: { onClose: () => void }) {
  const data = getData();
  const today = new Date();
  const [total, setTotal] = useState(0);
  const [n, setN] = useState(10);
  const [name, setName] = useState('');
  const first = nextBillMonth(today, data.cards[0]?.closingDay ?? 28, data.cards[0]?.dueDay ?? 5);
  const r = useMemo(() => (total > 0 ? simulate(data, today, total, n, first) : null), [total, n]);

  const save = () => {
    update((d) => { d.plans.push({ id: uid(), name: name.trim() || 'Compra parcelada', total, n, firstMonth: first }); });
    onClose();
  };

  return (
    <Sheet title="Cabe parcelar?" onClose={onClose}>
      <MoneyInput label="Valor da compra" value={total} onChange={setTotal} autoFocus />
      <div class="field">
        <span>Parcelas</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {N.map((k) => (
            <button key={k} class={`pill ${k === n ? 'ok' : ''}`} style={{ minWidth: 52, minHeight: 44, justifyContent: 'center', border: '1px solid var(--line)', background: k === n ? undefined : 'var(--bg)' }} onClick={() => setN(k)}>{k}x</button>
          ))}
        </div>
      </div>

      {r && (
        <div class="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
          <div class="label">{n}x de</div>
          <div class="big">{brl(r.parcela)}</div>
          <div class="small">Primeira na fatura de {monthName(first)}</div>
          <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
            <Verdict ok={r.cabeFixos} title="Com as contas fixas" worst={r.piorSaldoFixos} />
            <Verdict ok={r.cabeComDiaADia} title="Com o seu dia a dia" worst={r.piorSaldoComDiaADia} soft />
          </div>
        </div>
      )}

      {r && (
        <>
          <TextInput label="Nome (para salvar na projeção)" value={name} onChange={setName} placeholder="Ex.: Geladeira" />
          <div class="btns">
            <button class="btn" onClick={save}>Salvar na projeção</button>
            <button class="btn plain" onClick={onClose}>Só estava simulando</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function Verdict({ ok, title, worst, soft }: { ok: boolean; title: string; worst: { month: string; value: number }; soft?: boolean }) {
  const cls = ok ? 'ok' : soft ? 'apertado' : 'falta';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span class={`pill ${cls}`} style={{ minWidth: 76, justifyContent: 'center' }}>{ok ? 'Cabe' : 'Não cabe'}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600 }}>{title}</div>
        <div class="small">Menor saldo: {brl(worst.value)} em {monthShort(worst.month)}</div>
      </div>
    </div>
  );
}
