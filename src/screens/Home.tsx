import { useState } from 'preact/hooks';
import type { Route } from '../app';
import { useData } from '../store';
import { brl } from '../lib/money';
import { monthName } from '../lib/month';
import { GROUP_LABEL, type Account, type AccountGroup } from '../model/types';
import { project } from '../model/projection';
import { Top } from '../ui/Top';
import { Empty } from '../ui/kit';
import { IChevron, IPlus, IWallet } from '../ui/icons';
import { AccountSheet } from './AccountSheet';
import { QuickSheet } from './QuickSheet';
import { EntriesSheet, entriesByMonth, entrySources } from './EntriesSheet';
import { update } from '../store';
import { formatDate } from '../lib/month';
import { StatusPill } from './Projection';
import { useAdjust } from '../sync/drive';
import { AdjustSheet } from './AdjustSheet';

const COLORS: Record<AccountGroup, string> = { corrente: 'var(--g1)', contas: 'var(--g2)', reserva: 'var(--g3)' };

export function Home({ go }: { go: (r: Route) => void }) {
  const data = useData();
  const [edit, setEdit] = useState<Account | 'new' | null>(null);
  const [quick, setQuick] = useState(false);
  const [entries, setEntries] = useState<string | null>(null);
  const adj = useAdjust();
  const [adjOpen, setAdjOpen] = useState(false);
  const sources = entrySources(data);
  const sum = (g: AccountGroup) => data.accounts.filter((a) => a.group === g).reduce((s, a) => s + a.balance, 0);
  const total = data.accounts.reduce((s, a) => s + a.balance, 0);
  const groups = (['corrente', 'contas', 'reserva'] as AccountGroup[]).filter((g) => data.accounts.some((a) => a.group === g));

  const rows = project(data, { today: new Date(), months: 1 });
  const cur = rows[0];

  const oldest = data.accounts.length ? Math.min(...data.accounts.map((a) => +new Date(a.updatedAt))) : Date.now();
  const staleDays = Math.floor((Date.now() - oldest) / 864e5);

  return (
    <>
      <Top title="Bankoid" go={go} />
      {data.accounts.length === 0 ? (
        <div class="card">
          <Empty icon={<IWallet />} title="Quanto você tem hoje?" text="Adicione o saldo de cada conta, cofrinho e investimento." action="Adicionar saldo" onAction={() => setEdit('new')} />
        </div>
      ) : (
        <div class="desk-2">
          <div>
            {adj.pending.length > 0 && (
              <div class="banner info">{adj.pending.length === 1 ? 'Há ajustes sugeridos' : `${adj.pending.length} arquivos de ajustes`} <button onClick={() => setAdjOpen(true)}>Conferir</button></div>
            )}
            {staleDays >= 7 && (
              <div class="banner">Saldos de {staleDays} dias atrás <button onClick={() => go('importar')}>Atualizar</button></div>
            )}
            <section class="card" aria-label="Seu dinheiro">
              <div class="label">Seu dinheiro</div>
              <div class="big">{brl(total)}</div>
              <div class="bar" aria-hidden="true">
                {groups.map((g) => <i key={g} style={{ width: `${total > 0 ? (Math.max(sum(g), 0) / total) * 100 : 0}%`, background: COLORS[g] }} />)}
              </div>
              {groups.map((g) => (
                <div key={g} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                  <span class="muted"><span class="dot" style={{ background: COLORS[g] }} />{GROUP_LABEL[g]}</span>
                  <b>{brl(sum(g))}</b>
                </div>
              ))}
            </section>

            <button class="card row" style={{ padding: 20 }} onClick={() => go('projecao')}>
              <div class="grow">
                <div class="label">Fim de {monthName(cur.month)}, na conta · só contas fixas</div>
                <div class="mid" style={{ margin: '4px 0 6px' }}>{brl(cur.saldoFixos)}</div>
                <StatusPill p={cur} />
              </div>
              <IChevron />
            </button>
          </div>

          <div>
            <div class="section-title">Onde está</div>
            <div class="card tight">
              {(['corrente', 'contas', 'reserva'] as AccountGroup[]).flatMap((g) =>
                data.accounts.filter((a) => a.group === g).map((a) => (
                  <button key={a.id} class="row" onClick={() => setEdit(a)}>
                    <span class="dot" style={{ background: COLORS[a.group] }} />
                    <div class="grow">
                      <div style={{ fontWeight: 600 }}>{a.name}</div>
                      <div class="small">{GROUP_LABEL[a.group]}</div>
                    </div>
                    <span class="val">{brl(a.balance)}</span>
                  </button>
                )),
              )}
              <button class="row blue" onClick={() => setEdit('new')}>
                <IPlus size={20} /><span class="grow" style={{ fontWeight: 600 }}>Adicionar</span>
              </button>
            </div>
            <p class="small" style={{ textAlign: 'center' }}>Toque num saldo para atualizar</p>

            {sources.length > 0 && (
              <>
                <div class="section-title">Lançamentos</div>
                <div class="card tight">
                  {sources.map(([id, name]) => {
                    const by = entriesByMonth(data, id);
                    const m = [...by.keys()].sort().pop()!;
                    const out = (by.get(m) ?? []).filter((l) => l.amount < 0);
                    return (
                      <button key={id} class="row" onClick={() => setEntries(id)}>
                        <div class="grow">
                          <div style={{ fontWeight: 600 }}>{name}</div>
                          <div class="small">{id === 'cartao' ? `Fatura de ${monthName(m)}` : monthName(m)} · {out.length} {id === 'cartao' ? (out.length === 1 ? 'compra' : 'compras') : (out.length === 1 ? 'saída' : 'saídas')}</div>
                        </div>
                        <span class="val">{brl(out.reduce((s, l) => s - l.amount, 0))}</span>
                        <IChevron />
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div class="stack">
              <button class="btn ghost" onClick={() => setQuick(true)}><IPlus size={18} /> Lançar gasto do dia</button>
            </div>
            {data.pending.length > 0 && (
              <>
                <div class="section-title">Lançados à mão</div>
                <div class="card tight">
                  {data.pending.map((p) => (
                    <div key={p.id} class="row">
                      <div class="grow">
                        <div style={{ fontWeight: 600 }}>{p.description}</div>
                        <div class="small">{formatDate(p.date)} · {p.target === 'cartao' ? 'Cartão' : data.accounts.find((a) => a.id === p.target)?.name}</div>
                      </div>
                      <span class="val">{brl(p.amount)}</span>
                      <button class="icon-btn" aria-label="Apagar" onClick={() => update((d) => {
                        d.pending = d.pending.filter((x) => x.id !== p.id);
                        const acc = d.accounts.find((a) => a.id === p.target);
                        if (acc) acc.balance += p.amount;
                      })}>×</button>
                    </div>
                  ))}
                </div>
                <p class="small" style={{ textAlign: 'center' }}>Somem sozinhos quando o extrato ou a fatura chegar</p>
              </>
            )}
          </div>
        </div>
      )}
      {entries && <EntriesSheet initial={entries} onClose={() => setEntries(null)} />}
      {quick && <QuickSheet onClose={() => setQuick(false)} />}
      {adjOpen && <AdjustSheet items={adj.pending} onClose={() => setAdjOpen(false)} />}
      {edit && <AccountSheet account={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
