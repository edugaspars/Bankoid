import { useMemo, useState } from 'preact/hooks';
import { update, useData } from '../store';
import { brl } from '../lib/money';
import { monthShort } from '../lib/month';
import { dayToDayAverage, dayToDayItems, prettyName, type Spend } from '../model/savings';
import { Seg, Sheet } from '../ui/kit';

/** Mostra exatamente o que forma a média do dia a dia e deixa marcar compras pontuais (saem da média). */
export function DayToDaySheet({ onClose }: { onClose: () => void }) {
  const data = useData();
  const today = new Date();
  const avg = useMemo(() => dayToDayAverage(data, today), [data]);
  const { items, months } = useMemo(() => dayToDayItems(data, today), [data]);
  const [src, setSrc] = useState<'conta' | 'cartao'>('conta');
  const [all, setAll] = useState(false);
  const list = items.filter((i) => i.source === src);
  const shown = all ? list : list.slice(0, 15);
  const ms = months[src];

  const toggle = (s: Spend) => update((d) => {
    if (s.ref.kind === 'txn') {
      const ref = s.ref;
      const t = d.txns.find((x) => x.id === ref.id);
      if (t) t.oneOff = !t.oneOff;
    } else {
      const ref = s.ref;
      const it = d.bills.find((b) => b.id === ref.id)?.items[ref.index];
      if (it) it.oneOff = !it.oneOff;
    }
  });

  return (
    <Sheet title="O que entra no dia a dia" onClose={onClose}>
      <div class="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
        <div class="label">Média por mês</div>
        <div class="big">{brl(avg.total)}</div>
        <div class="small">Conta {brl(avg.conta)} · cartão {brl(avg.cartao)}</div>
      </div>
      <Seg value={src} onChange={setSrc} options={[['conta', 'Conta (PIX, débito)'], ['cartao', 'Cartão']]} />
      <p class="small" style={{ marginTop: -4 }}>
        {ms.length ? `${monthShort(ms[0])} a ${monthShort(ms[ms.length - 1])}. ` : ''}Toque em <b>Pontual</b> no que não se repete: sai da média.
      </p>
      <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        {shown.length === 0 && <div class="row muted">Nada aqui</div>}
        {shown.map((s, i) => (
          <div key={i} class="row" style={{ opacity: s.oneOff ? 0.5 : 1 }}>
            <div class="grow">
              <div style={{ fontWeight: 600, textDecoration: s.oneOff ? 'line-through' : 'none' }}>{prettyName(s.description)}</div>
              <div class="small">{monthShort(s.month)} · {s.category}</div>
            </div>
            <span class="val">{brl(s.amount)}</span>
            <button class={`pill ${s.oneOff ? 'apertado' : ''}`} style={{ border: '1px solid var(--line)', background: s.oneOff ? undefined : 'var(--bg)', minHeight: 36 }} onClick={() => toggle(s)} aria-pressed={!!s.oneOff}>
              Pontual
            </button>
          </div>
        ))}
        {list.length > 15 && !all && <button class="row blue" style={{ justifyContent: 'center', fontWeight: 600 }} onClick={() => setAll(true)}>Ver todos ({list.length})</button>}
      </div>
      <p class="small">Não entram: pagamento da fatura, cofrinho, transferências entre suas contas, conta "só para pagar contas", contas fixas e parcelas.</p>
    </Sheet>
  );
}
