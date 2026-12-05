import type { Cents } from '../lib/money';
import { addMonths, monthDiff, type Month } from '../lib/month';
import type { CardBill, Data, Debt, Plan, Recurring } from './types';
import { recurringAmount } from './recurring';
import { cardSubscriptions, dayToDayAverage } from './savings';
import { merchantKey, normalizeDesc } from './categorize';
export { recurringAmount };
import { splitInstallments } from '../lib/money';

export interface MonthLine { label: string; amount: Cents; kind: 'entrada' | 'fixa' | 'divida' | 'cartao' | 'plano' }

export interface MonthProjection {
  month: Month;
  entradas: Cents;
  fixas: Cents;
  dividas: Cents;
  cartao: Cents;
  /** sobra só com contas certas (sem gasto do dia a dia) */
  sobraFixos: Cents;
  /** sobra descontando também o gasto do dia a dia (média) */
  sobraComDiaADia: Cents;
  /** gasto do dia a dia considerado no mês (sem duplicar o que já está numa fatura importada) */
  diaADia: Cents;
  /** saldo previsto na conta corrente no fim do mês, só com contas certas */
  saldoFixos: Cents;
  /** saldo previsto na conta corrente no fim do mês, com gasto do dia a dia */
  saldoComDiaADia: Cents;
  lines: MonthLine[];
}


/**
 * Valor de cartão que cai em cada mês (mês de vencimento), por cartão.
 * - Se existe fatura importada para aquele mês, usa o total dela.
 * - Senão, soma as parcelas futuras conhecidas da fatura mais recente de cada cartão.
 */
export function cardByMonth(bills: CardBill[], months: Month[]): Map<Month, Cents> {
  const out = new Map<Month, Cents>(months.map((m) => [m, 0]));
  const byCard = new Map<string, CardBill[]>();
  for (const b of bills) {
    const l = byCard.get(b.cardId) ?? [];
    l.push(b);
    byCard.set(b.cardId, l);
  }
  for (const list of byCard.values()) {
    const known = new Map(list.map((b) => [b.dueMonth, b]));
    // base = fatura mais recente que traz a lista do banco de parcelas futuras (senão, a mais recente)
    const byNewest = [...list].sort((a, b) => b.dueMonth.localeCompare(a.dueMonth));
    const latest = byNewest.find((b) => b.upcoming?.length) ?? byNewest[0];
    const future = new Map<Month, Cents>();
    if (latest.upcoming?.length) {
      // lista oficial do banco: n = número da parcela na próxima fatura
      for (const it of latest.upcoming) {
        const { n, of } = it.installment ?? { n: 1, of: 1 };
        for (let k = n; k <= of; k++) {
          const m = addMonths(latest.dueMonth, 1 + k - n);
          future.set(m, (future.get(m) ?? 0) + it.amount);
        }
      }
    } else {
      for (const it of latest.items) {
        if (!it.installment) continue;
        const { n, of } = it.installment;
        for (let k = n + 1; k <= of; k++) {
          const m = addMonths(latest.dueMonth, k - n);
          future.set(m, (future.get(m) ?? 0) + it.amount);
        }
      }
    }
    for (const m of months) {
      const b = known.get(m);
      const v = b ? b.total : monthDiff(latest.dueMonth, m) > 0 ? (future.get(m) ?? 0) : 0;
      out.set(m, (out.get(m) ?? 0) + v);
    }
  }
  return out;
}

export function planByMonth(plans: Plan[], m: Month): Cents {
  let t = 0;
  for (const p of plans) {
    const i = monthDiff(p.firstMonth, m);
    if (i >= 0 && i < p.n) t += splitInstallments(p.total, p.n)[i];
  }
  return t;
}

/**
 * Soma do que entrou no extrato no mês e corresponde a esta entrada.
 * Casa pelo nome ou estabelecimento; para "salário", também por créditos com "salário" no texto,
 * mas só perto do dia cadastrado (até 5 dias depois) e que não pertençam a outra entrada (ex.: 13º).
 */
function actualCredit(data: Data, r: Recurring, m: Month): Cents | null {
  const own = (x: Recurring, t: { description: string }) => {
    const n = normalizeDesc(x.name);
    return (x.match && merchantKey(t.description) === x.match) || (n.length >= 3 && normalizeDesc(t.description).includes(n));
  };
  const others = data.recurring.filter((x) => x.id !== r.id && x.type === 'entrada');
  const isSalary = /salari/.test(normalizeDesc(r.name));
  const hits = data.txns.filter((t) => {
    if (t.amount <= 0 || !t.date.startsWith(m)) return false;
    if (own(r, t)) return true;
    if (!isSalary || others.some((x) => own(x, t))) return false;
    const d = +t.date.slice(8, 10);
    return d >= r.day - 2 && d <= r.day + 5 && /salari/.test(normalizeDesc(`${t.description} ${t.memo ?? ''}`));
  });
  return hits.length ? hits.reduce((a, t) => a + t.amount, 0) : null;
}

export function debtAmount(d: Debt, m: Month): Cents {
  return d.payments[m] ?? 0;
}

export interface ProjectOptions {
  today: Date;
  months?: number;
  /** compras extras para simular (não salvas) */
  extraPlans?: Plan[];
}

/**
 * Projeção mês a mês.
 * No mês atual, o saldo previsto parte do saldo das contas correntes e soma só o que ainda vai
 * acontecer (dia de entrada/vencimento a partir de hoje). O gasto do dia a dia do mês atual é
 * proporcional aos dias que faltam.
 */
export function project(data: Data, opts: ProjectOptions): MonthProjection[] {
  const n = opts.months ?? data.settings.months;
  const today = opts.today;
  const cur: Month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const day = today.getDate();
  const months = Array.from({ length: n }, (_, i) => addMonths(cur, i));
  const plans = [...data.plans, ...(opts.extraPlans ?? [])];
  const cards = cardByMonth(data.bills, months);
  const dueDay = data.cards[0]?.dueDay ?? 1;

  const avg = dayToDayAverage(data, today);
  const subs = cardSubscriptions(data, today).monthly;
  const lastBill = data.bills.reduce((m, b) => (b.dueMonth > m ? b.dueMonth : m), '');
  const startBalance = data.accounts.filter((a) => a.group !== 'reserva').reduce((s, a) => s + a.balance, 0);
  let saldoF = startBalance;
  let saldoV = startBalance;
  const out: MonthProjection[] = [];

  for (const m of months) {
    const isCur = m === cur;
    const pending = (d: number) => !isCur || d >= day;
    const lines: MonthLine[] = [];
    let entradas = 0, fixas = 0, dividas = 0, cartao = 0;
    let restE = 0, restS = 0;

    for (const r of data.recurring) {
      let v = recurringAmount(r, m);
      // entrada do mês atual que já caiu: vale o que entrou de verdade no extrato
      if (isCur && r.type === 'entrada' && r.day < day) v = actualCredit(data, r, m) ?? v;
      if (!v) continue;
      lines.push({ label: r.name, amount: r.type === 'entrada' ? v : -v, kind: r.type === 'entrada' ? 'entrada' : 'fixa' });
      if (r.type === 'entrada') { entradas += v; if (pending(r.day)) restE += v; }
      else { fixas += v; if (pending(r.day)) restS += v; }
    }
    for (const d of data.debts) {
      const v = debtAmount(d, m);
      if (!v) continue;
      lines.push({ label: d.name, amount: -v, kind: 'divida' });
      dividas += v;
      if (pending(d.day)) restS += v;
    }
    const closedBill = data.bills.some((b) => b.dueMonth === m && b.status === 'fechada');
    const pend = closedBill ? 0 : data.pending.filter((x) => x.target === 'cartao' && billMonthOf(x.date, data) === m).reduce((a, x) => a + x.amount, 0);
    const c = (cards.get(m) ?? 0) + pend;
    const pl = planByMonth(plans, m);
    if (c) lines.push({ label: 'Fatura do cartão', amount: -c, kind: 'cartao' });
    // meses sem fatura ainda: as assinaturas do cartão continuam vindo
    const sub = lastBill && m > lastBill ? subs : 0;
    if (sub) lines.push({ label: 'Assinaturas no cartão', amount: -sub, kind: 'cartao' });
    if (pl) lines.push({ label: 'Compras parceladas planejadas', amount: -pl, kind: 'plano' });
    cartao = c + pl + sub;
    if (pending(dueDay)) restS += cartao;

    const sobraFixos = entradas - fixas - dividas - cartao;
    // gasto do dia a dia: parte do cartão só entra se ainda não há fatura importada para o mês
    // (fatura aberta: só o que falta para chegar na média); parte da conta, proporcional no mês atual.
    const bill = data.bills.filter((b) => b.dueMonth === m);
    let ddCartao = avg.cartao;
    if (bill.some((b) => b.status === 'fechada')) ddCartao = 0;
    else if (bill.length) {
      const already = bill.flatMap((b) => b.items).filter((i) => !i.installment && i.amount > 0).reduce((a, i) => a + i.amount, 0);
      ddCartao = Math.max(0, avg.cartao - already);
    }
    const ddConta = isCur ? Math.round((avg.conta * daysLeft(today)) / daysIn(today)) : avg.conta;
    const dd = ddCartao + avg.conta;
    const ddRest = (pending(dueDay) ? ddCartao : 0) + ddConta;

    saldoF += restE - restS;
    saldoV += restE - restS - ddRest;

    out.push({
      month: m, entradas, fixas, dividas, cartao,
      sobraFixos,
      sobraComDiaADia: sobraFixos - dd,
      diaADia: dd,
      saldoFixos: saldoF,
      saldoComDiaADia: saldoV,
      lines,
    });
  }
  return out;
}

function daysIn(d: Date) { return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
function daysLeft(d: Date) { return daysIn(d) - d.getDate() + 1; }

export type Status = 'ok' | 'apertado' | 'falta';

/**
 * Situação do mês, considerando SOMENTE contas certas (sem gasto do dia a dia).
 * - falta: o saldo da conta corrente não cobre as contas certas.
 * - apertado: sai mais do que entra no mês, mas o saldo acumulado cobre.
 * - ok: entra mais do que sai.
 */
export function statusFixos(p: MonthProjection): Status {
  if (p.saldoFixos < 0) return 'falta';
  if (p.sobraFixos < 0) return 'apertado';
  return 'ok';
}

/** Resultado do simulador de parcelamento */
export interface SimResult {
  parcela: Cents;
  /** pior saldo previsto (só contas certas) durante as parcelas */
  piorSaldoFixos: { month: Month; value: Cents };
  piorSaldoComDiaADia: { month: Month; value: Cents };
  cabeFixos: boolean;
  cabeComDiaADia: boolean;
}

export function simulate(data: Data, today: Date, total: Cents, n: number, firstMonth: Month): SimResult {
  const plan: Plan = { id: 'sim', name: 'Simulação', total, n, firstMonth };
  const rows = project(data, { today, months: Math.max(data.settings.months, monthDiff(rowsStart(today), firstMonth) + n + 1), extraPlans: [plan] });
  const worst = (k: 'saldoFixos' | 'saldoComDiaADia') =>
    rows.reduce((w, r) => (r[k] < w.value ? { month: r.month, value: r[k] } : w), { month: rows[0].month, value: rows[0][k] });
  const f = worst('saldoFixos');
  const v = worst('saldoComDiaADia');
  return {
    parcela: splitInstallments(total, n)[0],
    piorSaldoFixos: f,
    piorSaldoComDiaADia: v,
    cabeFixos: f.value >= 0,
    cabeComDiaADia: v.value >= 0,
  };
}

function rowsStart(d: Date): Month {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Mês de vencimento da fatura em que cai uma compra feita na data (AAAA-MM-DD) */
export function billMonthOf(date: string, data: Data): Month {
  const closing = data.cards[0]?.closingDay ?? 28;
  const due = data.cards[0]?.dueDay ?? 5;
  const m = date.slice(0, 7);
  const closeMonth = +date.slice(8, 10) < closing ? m : addMonths(m, 1);
  return due <= closing ? addMonths(closeMonth, 1) : closeMonth;
}
