import { useMemo, useState } from 'preact/hooks';
import type { Route } from '../app';
import { update, useData } from '../store';
import { brl, brlSigned } from '../lib/money';
import { cap, monthName, monthShort } from '../lib/month';
import { project, statusFixos, type MonthProjection } from '../model/projection';
import { dayToDayAverage } from '../model/savings';
import { Top } from '../ui/Top';
import { Seg } from '../ui/kit';
import { ICard, IChevron, IPlus } from '../ui/icons';
import { SimSheet } from './SimSheet';
import { DayToDaySheet } from './DayToDaySheet';
import { RecurringSheet } from './RecurringSheet';
import { DebtSheet } from './DebtSheet';
import { recurringAmount } from '../model/recurring';
import type { Debt, Recurring } from '../model/types';
import { splitInstallments } from '../lib/money';

type Mode = 'contas' | 'diaadia';

const sobraOf = (p: MonthProjection, mode: Mode) => (mode === 'diaadia' ? p.sobraComDiaADia : p.sobraFixos);

export function statusOf(p: MonthProjection, mode: Mode) {
  const s = statusFixos(p);
  if (s === 'falta') return { cls: 'falta', text: 'Falta dinheiro para as contas' };
  if (mode === 'diaadia' && p.saldoComDiaADia < 0) return { cls: 'apertado', text: 'Aperta no dia a dia' };
  if (sobraOf(p, mode) < 0) return { cls: 'apertado', text: 'Sai mais do que entra' };
  return { cls: 'ok', text: 'Sobra dinheiro' };
}

export function StatusPill({ p, mode = 'contas' }: { p: MonthProjection; mode?: Mode }) {
  const s = statusOf(p, mode);
  return <span class={`pill ${s.cls}`}>{s.text}</span>;
}

export function Projection({ go }: { go: (r: Route) => void }) {
  const data = useData();
  const today = new Date();
  const mode: Mode = data.settings.includeDayToDay ? 'diaadia' : 'contas';
  const rows = useMemo(() => project(data, { today }), [data]);
  const avg = useMemo(() => dayToDayAverage(data, today), [data]);
  const [sel, setSel] = useState(0);
  const [sheet, setSheet] = useState<null | 'sim' | 'dd' | { r?: Recurring; type?: 'entrada' | 'saida' } | { d?: Debt }>(null);
  const p = rows[sel];

  const sobra = (r: MonthProjection) => (mode === 'diaadia' ? r.sobraComDiaADia : r.sobraFixos);
  const saldo = (r: MonthProjection) => (mode === 'diaadia' ? r.saldoComDiaADia : r.saldoFixos);
  const max = Math.max(1, ...rows.map((r) => Math.abs(sobra(r))));
  const empty = data.recurring.length === 0 && data.debts.length === 0 && data.bills.length === 0;

  const setMode = (m: Mode) => update((d) => { d.settings.includeDayToDay = m === 'diaadia'; });

  return (
    <>
      <Top title="Projeção" go={go} />
      <Seg value={mode} onChange={setMode} options={[['contas', 'Só contas fixas'], ['diaadia', 'Com dia a dia']]} />
      <p class="small" style={{ margin: '-4px 4px 12px' }}>
        {mode === 'contas'
          ? 'Sem gastos do dia a dia (mercado, delivery...).'
          : avg.total
            ? <>Inclui {brl(avg.total)}/mês de dia a dia (média de 3 meses). <button class="blue" style={{ border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 600 }} onClick={() => setSheet('dd')}>Ver o que entra</button></>
            : 'Importe extratos e faturas para calcular a média do dia a dia.'}
      </p>

      <div class="desk-2">
        <div>
          <section class="card">
            <div class="label">Sobra em {monthName(p.month)}</div>
            <div class={`big ${sobra(p) < 0 ? 'amber' : ''}`}>{brl(sobra(p))}</div>
            <div class="small">Entra {brl(p.entradas)} · sai {brl(p.entradas - sobra(p))}</div>

            <div class="months" role="group" aria-label="Meses">
              {rows.map((r, i) => (
                <button key={r.month} aria-pressed={i === sel} onClick={() => setSel(i)} aria-label={`${monthName(r.month, true)}: ${brl(sobra(r))}`}>
                  <i class={sobra(r) < 0 ? 'neg' : ''} style={{ height: `${Math.max(4, (Math.abs(sobra(r)) / max) * 92)}px` }} />
                  <span>{monthShort(r.month).slice(0, 3)}</span>
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <div>
                <div class="label">{data.accounts.some((a) => a.group === 'contas') ? 'Conta + separado, fim do mês' : 'Na conta no fim do mês'}</div>
                <div class="mid">{brl(saldo(p))}</div>
              </div>
              <StatusPill p={p} mode={mode} />
            </div>
          </section>

          <button class="btn" onClick={() => setSheet('sim')}><ICard size={20} /> Cabe uma compra parcelada?</button>

          <div class="section-title">{cap(monthName(p.month, true))}</div>
          <div class="card tight">
            {p.lines.length === 0 && mode === 'contas' && <div class="row muted">Nada cadastrado neste mês</div>}
            {p.lines.map((l, i) => (
              <div key={i} class="row">
                <div class="grow">{l.label}</div>
                <span class={`val ${l.amount > 0 ? 'blue' : ''}`}>{brlSigned(l.amount)}</span>
              </div>
            ))}
            {mode === 'diaadia' && p.diaADia > 0 && (
              <button class="row" onClick={() => setSheet('dd')}><div class="grow">Dia a dia (média)<div class="small blue">Ver o que entra</div></div><span class="val">{brlSigned(-p.diaADia)}</span><IChevron /></button>
            )}
            <div class="row" style={{ fontWeight: 700 }}>
              <div class="grow">Sobra</div><span class="val">{brl(sobra(p))}</span>
            </div>
          </div>
        </div>

        <div>
          <div class="section-title">Todo mês</div>
          <div class="card tight">
            {empty && <div class="row muted">Cadastre salário, contas fixas e financiamentos.</div>}
            {data.recurring.map((r) => (
              <button key={r.id} class="row" onClick={() => setSheet({ r })}>
                <div class="grow"><div style={{ fontWeight: 600 }}>{r.name}</div><div class="small">{r.type === 'entrada' ? 'Entra' : 'Sai'} dia {r.day}</div></div>
                <span class={`val ${r.type === 'entrada' ? 'blue' : ''}`}>{brl(recurringAmount(r, p.month) || r.amount)}</span>
                <IChevron />
              </button>
            ))}
            {data.debts.map((d) => {
              const left = Object.entries(d.payments).filter(([m, v]) => m >= rows[0].month && v > 0);
              return (
                <button key={d.id} class="row" onClick={() => setSheet({ d })}>
                  <div class="grow"><div style={{ fontWeight: 600 }}>{d.name}</div><div class="small">{left.length} parcelas · falta {brl(left.reduce((a, [, v]) => a + v, 0))}</div></div>
                  <span class="val">{brl(d.payments[p.month] ?? 0)}</span>
                  <IChevron />
                </button>
              );
            })}
            {data.plans.map((pl) => (
              <div key={pl.id} class="row">
                <div class="grow"><div style={{ fontWeight: 600 }}>{pl.name}</div><div class="small">{pl.n}x de {brl(splitInstallments(pl.total, pl.n)[pl.n - 1])} a partir de {monthShort(pl.firstMonth)}</div></div>
                <button class="btn plain" style={{ width: 'auto', minHeight: 40 }} onClick={() => update((d) => { d.plans = d.plans.filter((x) => x.id !== pl.id); })}>Remover</button>
              </div>
            ))}
          </div>
          <div class="stack">
            <div class="split">
              <button class="btn ghost" onClick={() => setSheet({ type: 'entrada' })}><IPlus size={18} /> Entrada</button>
              <button class="btn ghost" onClick={() => setSheet({ type: 'saida' })}><IPlus size={18} /> Conta fixa</button>
            </div>
            <button class="btn ghost" onClick={() => setSheet({ d: undefined })}><IPlus size={18} /> Financiamento ou parcelamento</button>
          </div>
        </div>
      </div>

      {sheet === 'sim' && <SimSheet onClose={() => setSheet(null)} />}
      {sheet === 'dd' && <DayToDaySheet onClose={() => setSheet(null)} />}
      {sheet && sheet !== 'sim' && sheet !== 'dd' && ('r' in sheet || 'type' in sheet) && <RecurringSheet item={(sheet as { r?: Recurring }).r} type={(sheet as { type?: 'entrada' | 'saida' }).type} onClose={() => setSheet(null)} />}
      {sheet && sheet !== 'sim' && sheet !== 'dd' && 'd' in sheet && <DebtSheet debt={sheet.d} onClose={() => setSheet(null)} />}
    </>
  );
}
