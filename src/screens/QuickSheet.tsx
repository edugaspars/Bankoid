import { useState } from 'preact/hooks';
import { getData, update } from '../store';
import { brl } from '../lib/money';
import { formatDate } from '../lib/month';
import { parseQuick } from '../import/quick';
import { uid } from '../model/types';
import { Sheet } from '../ui/kit';

/** Lançar gastos do dia (provisórios). Somem sozinhos quando o extrato/fatura com o mesmo valor for importado. */
export function QuickSheet({ onClose }: { onClose: () => void }) {
  const data = getData();
  const accs = data.accounts.filter((a) => a.group === 'corrente' && !a.ignoreSpending);
  const [text, setText] = useState('');
  const [target, setTarget] = useState<string>('cartao');
  const entries = parseQuick(text);

  const save = () => {
    update((d) => {
      for (const e of entries) {
        const t = e.hint === 'conta' && target === 'cartao' ? accs[0]?.id ?? 'cartao' : e.hint === 'cartao' ? 'cartao' : target;
        d.pending.push({ id: uid(), date: e.date, description: e.description, amount: e.amount, target: t });
        const acc = d.accounts.find((a) => a.id === t);
        if (acc) acc.balance -= e.amount;
      }
    });
    onClose();
  };

  return (
    <Sheet title="Lançar gasto" onClose={onClose}>
      <label class="field">
        <span>Um gasto por linha</span>
        <textarea class="input" rows={4} autoFocus value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder={'250 mercado\n45,90 ifood ontem\nou cole o resumo das notificações'} />
      </label>
      <div class="seg" role="group">
        <button aria-pressed={target === 'cartao'} onClick={() => setTarget('cartao')}>Cartão</button>
        {accs.map((a) => <button key={a.id} aria-pressed={target === a.id} onClick={() => setTarget(a.id)}>{a.name}</button>)}
      </div>
      {entries.length > 0 && (
        <div class="card tight" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
          {entries.map((e, i) => (
            <div key={i} class="row">
              <div class="grow"><div style={{ fontWeight: 600 }}>{e.description}</div><div class="small">{formatDate(e.date)}</div></div>
              <span class="val">{brl(e.amount)}</span>
            </div>
          ))}
        </div>
      )}
      <p class="small">Fica como provisório. Quando o extrato ou a fatura chegar, ele some sozinho para não contar duas vezes.</p>
      <div class="btns"><button class="btn" disabled={!entries.length} onClick={save}>Lançar {entries.length > 1 ? `${entries.length} gastos` : ''}</button></div>
    </Sheet>
  );
}
