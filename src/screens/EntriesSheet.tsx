import { useMemo, useState } from 'preact/hooks';
import { useData } from '../store';
import type { Data } from '../model/types';
import { brl } from '../lib/money';
import { addMonths, monthName, monthOf, type Month } from '../lib/month';
import { Seg, Sheet } from '../ui/kit';
import { IChevron } from '../ui/icons';

export interface Line { date: string; description: string; detail?: string; amount: number }

/** Contas e cartão que têm lançamentos importados: [id, nome]. */
export function entrySources(data: Data): [string, string][] {
  return [
    ...data.accounts.filter((a) => data.txns.some((t) => t.accountId === a.id)).map((a) => [a.id, a.name] as [string, string]),
    ...(data.bills.length ? [['cartao', data.cards[0]?.name || 'Cartão'] as [string, string]] : []),
  ];
}

/** Lançamentos de uma conta (ou do cartão) agrupados por mês, mais novos primeiro.
 *  Cartão: mês = mês do vencimento da fatura; conta: mês da data. */
export function entriesByMonth(data: Data, src: string): Map<Month, Line[]> {
  const by = new Map<Month, Line[]>();
  const push = (m: Month, l: Line) => { if (!by.has(m)) by.set(m, []); by.get(m)!.push(l); };
  if (src === 'cartao') {
    for (const b of data.bills) for (const i of b.items) {
      push(b.dueMonth, {
        date: i.date, description: i.description, amount: -i.amount,
        detail: [i.installment ? `parcela ${i.installment.n}/${i.installment.of}` : '', i.category ?? ''].filter(Boolean).join(' · '),
      });
    }
  } else {
    for (const t of data.txns) if (t.accountId === src) push(t.date.slice(0, 7), { date: t.date, description: t.description, detail: t.memo, amount: t.amount });
  }
  for (const l of by.values()) l.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return by;
}

/** Lista fininha, linha a linha, de tudo que saiu (ou entrou) em cada conta e no cartão. */
export function EntriesSheet({ onClose, initial }: { onClose: () => void; initial?: string }) {
  const data = useData();
  const sources = entrySources(data);
  const [src, setSrc] = useState(initial && sources.some(([v]) => v === initial) ? initial : sources[0]?.[0] ?? '');
  const [kind, setKind] = useState<'saidas' | 'entradas'>('saidas');
  const all = useMemo(() => entriesByMonth(data, src), [data, src]);

  const months = [...all.keys()].sort();
  const [month, setMonth] = useState<Month | null>(null);
  const m = month && all.has(month) ? month : months[months.length - 1] ?? monthOf(new Date());
  const i = months.indexOf(m);
  const lines = (all.get(m) ?? []).filter((l) => (kind === 'saidas' ? l.amount < 0 : l.amount > 0));
  const total = lines.reduce((s, l) => s + Math.abs(l.amount), 0);
  const isCard = src === 'cartao';

  return (
    <Sheet title="Lançamentos" onClose={onClose}>
      {sources.length === 0 ? <p class="muted">Importe um extrato ou fatura para ver aqui.</p> : (
        <>
          <Seg wide value={src} onChange={(v) => { setSrc(v); setMonth(null); }} options={sources} />
          <div class="month-nav">
            <button class="icon-btn" aria-label="Mês anterior" disabled={i <= 0} onClick={() => setMonth(months[i - 1])} style={{ transform: 'scaleX(-1)' }}><IChevron /></button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700 }}>{isCard ? `Fatura de ${monthName(m)}` : monthName(m, true)}</div>
              <div class="small">{lines.length} {(isCard ? (kind === 'saidas' ? ['compra', 'compras'] : ['crédito', 'créditos']) : (kind === 'saidas' ? ['saída', 'saídas'] : ['entrada', 'entradas']))[lines.length === 1 ? 0 : 1]} · <b>{brl(total)}</b></div>
            </div>
            <button class="icon-btn" aria-label="Próximo mês" disabled={i < 0 || i >= months.length - 1} onClick={() => setMonth(months[i + 1] ?? addMonths(m, 1))}><IChevron /></button>
          </div>
          <Seg value={kind} onChange={setKind} options={[['saidas', isCard ? 'Compras' : 'Saídas'], ['entradas', isCard ? 'Créditos' : 'Entradas']]} />
          <div class="entries">
            {lines.length === 0 && <div class="muted" style={{ padding: 12 }}>Nada neste mês</div>}
            {lines.map((l, k) => (
              <div key={k} class="entry">
                <span class="d">{l.date.slice(8, 10)}/{l.date.slice(5, 7)}</span>
                <span class="t">{l.description}{l.detail ? <small>{l.detail}</small> : null}</span>
                <span class={`v ${l.amount > 0 ? 'pos' : ''}`}>{brl(Math.abs(l.amount))}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
