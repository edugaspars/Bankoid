import type { Cents } from '../lib/money';
import { addMonths, monthOf, type Month } from '../lib/month';
import { categorize, merchantKey, normalizeDesc } from '../model/categorize';
import { isTransfer } from '../model/savings';
import { uid, type BillItem, type CardBill, type Data, type Recurring, type Txn } from '../model/types';
import { dedupKeys, type ParsedDoc, type ParsedLine } from './parse';
import { prettyName } from '../model/savings';

export interface Prepared {
  doc: ParsedDoc & { upcoming?: ParsedLine[]; closingDay?: number; accountBalance?: Cents; owner?: string; itemsTotal?: Cents };
  fileName: string;
  /** extrato: lançamentos novos (sem os que já existem) */
  newTxns: Txn[];
  dupCount: number;
  /** fatura: já existe fatura deste mês? */
  replacesBill?: CardBill;
  check: { ok: boolean; expected?: Cents; got: Cents; diff?: Cents; label: string } | null;
}

/** Monta o que será salvo, sem duplicar o que já existe. */
export function prepare(data: Data, doc: Prepared['doc'], fileName: string, accountId: string): Prepared {
  const check = docCheck(doc);
  if (doc.kind === 'fatura') {
    const due = doc.dueDate?.slice(0, 7);
    const replacesBill = data.bills.find((b) => b.dueMonth === due);
    return { doc, fileName, newTxns: [], dupCount: 0, replacesBill, check };
  }
  const keys = dedupKeys(doc.lines);
  const existing = new Set(data.txns.filter((t) => t.accountId === accountId).map((t) => t.key));
  const newTxns: Txn[] = [];
  let dupCount = 0;
  doc.lines.forEach((l, i) => {
    if (existing.has(keys[i])) { dupCount++; return; }
    newTxns.push({ id: uid(), accountId, date: l.date, description: l.description, amount: l.amount, key: keys[i], memo: l.memo, category: l.amount < 0 ? categorize(l.description, l.memo) : undefined });
  });
  return { doc, fileName, newTxns, dupCount, check };
}

function docCheck(doc: Prepared['doc']): Prepared['check'] {
  const got = doc.lines.reduce((a, l) => a + l.amount, 0);
  if (doc.kind === 'fatura') {
    const expected = doc.itemsTotal ?? doc.total;
    if (expected == null) return null;
    return { ok: Math.abs(expected - got) <= 1, expected, got, diff: expected - got, label: 'Soma dos lançamentos' };
  }
  if (doc.initialBalance == null || doc.finalBalance == null) return null;
  const expected = doc.finalBalance - doc.initialBalance;
  return { ok: Math.abs(expected - got) <= 1, expected, got, diff: expected - got, label: 'Saldo inicial + lançamentos = saldo final' };
}

/** Grava no estado. Fatura do mesmo vencimento é substituída (nunca somada). */
export function commit(d: Data, p: Prepared, opts: { accountId: string; status?: 'aberta' | 'fechada'; categories?: Record<number, string> }): void {
  const doc = p.doc;
  if (doc.kind === 'fatura') {
    let card = d.cards[0];
    if (!card) {
      card = { id: uid(), name: 'Cartão Itaú', closingDay: doc.closingDay ?? 28, dueDay: +(doc.dueDate?.slice(8, 10) ?? 5) };
      d.cards.push(card);
    } else {
      if (doc.closingDay) card.closingDay = doc.closingDay;
      if (doc.dueDate) card.dueDay = +doc.dueDate.slice(8, 10);
    }
    const dueMonth = doc.dueDate?.slice(0, 7) ?? addMonths(monthOf(new Date()), 1);
    // reimportar a mesma fatura mantém o que você marcou como "pontual"
    const old = d.bills.find((b) => b.cardId === card.id && b.dueMonth === dueMonth);
    const kept = new Set((old?.items ?? []).filter((i) => i.oneOff).map((i) => `${i.date}|${i.amount}|${i.description}`));
    const items: BillItem[] = doc.lines.map((l, i) => ({
      ...l, category: opts.categories?.[i] ?? categorize(l.description),
      ...(kept.has(`${l.date}|${l.amount}|${l.description}`) ? { oneOff: true } : {}),
    }));
    const bill: CardBill = {
      id: p.replacesBill?.id ?? uid(), cardId: card.id, dueMonth,
      status: opts.status ?? 'fechada', total: doc.total ?? items.reduce((a, i) => a + i.amount, 0),
      items, upcoming: doc.upcoming, importedAt: new Date().toISOString(),
    };
    d.bills = d.bills.filter((b) => !(b.cardId === card.id && b.dueMonth === dueMonth));
    d.bills.push(bill);
    reconcilePending(d, 'cartao', items.map((i) => ({ date: i.date, amount: i.amount })));
    return;
  }
  if (doc.owner && !d.settings.ownerName) d.settings.ownerName = doc.owner;
  d.txns.push(...p.newTxns.map((t, i) => (opts.categories?.[i] ? { ...t, category: opts.categories[i] } : t)));
  reconcilePending(d, opts.accountId, p.newTxns.map((t) => ({ date: t.date, amount: -t.amount })));
  // saldo da conta: usa o saldo informado no extrato se ele for o mais recente
  const acc = d.accounts.find((a) => a.id === opts.accountId);
  if (acc && doc.bank === 'caixa' && acc.ignoreSpending == null) acc.ignoreSpending = true;
  const bal = doc.accountBalance ?? doc.finalBalance;
  const lastDate = doc.lines.length ? doc.lines.reduce((m, l) => (l.date > m ? l.date : m), '') : '';
  if (acc && bal != null && lastDate && (!acc.balanceDate || lastDate >= acc.balanceDate)) {
    acc.balance = bal;
    acc.balanceDate = lastDate;
    acc.updatedAt = new Date().toISOString();
  }
}

export interface RecurringSuggestion { name: string; type: 'entrada' | 'saida'; amount: Cents; day: number; months: number; key: string; match?: string }

/**
 * Procura entradas e saídas que se repetem no extrato (salário, dízimo, boletos).
 * Entradas usam o MENOR valor dos últimos meses (não superestima o que sobra);
 * saídas usam o valor mais recente.
 */
export function suggestRecurring(data: Data, today = new Date()): RecurringSuggestion[] {
  const cur = monthOf(today);
  const months = [addMonths(cur, -3), addMonths(cur, -2), addMonths(cur, -1)];
  const groups = new Map<string, { type: 'entrada' | 'saida'; byMonth: Map<Month, { total: Cents; day: number; desc: string }> }>();
  for (const t of data.txns) {
    const m = t.date.slice(0, 7);
    if (!months.includes(m) || isTransfer(data, t) || Math.abs(t.amount) < 3000) continue;
    if (/rend(imento)?s?|rend pago/i.test(`${t.memo} ${t.description}`)) continue;
    const type = t.amount > 0 ? 'entrada' : 'saida';
    const k = `${type}|${merchantKey(t.description)}`;
    const g = groups.get(k) ?? { type, byMonth: new Map() };
    const e = g.byMonth.get(m) ?? { total: 0, day: +t.date.slice(8, 10), desc: t.description };
    e.total += Math.abs(t.amount);
    e.day = Math.min(e.day, +t.date.slice(8, 10));
    g.byMonth.set(m, e);
    groups.set(k, g);
  }
  const out: RecurringSuggestion[] = [];
  for (const [key, g] of groups) {
    if (g.byMonth.size < 2) continue;
    const entries = months.map((m) => g.byMonth.get(m)).filter((x): x is NonNullable<typeof x> => !!x);
    const vals = entries.map((e) => e.total);
    const min = Math.min(...vals), max = Math.max(...vals);
    if (g.type === 'saida' && max > min * 1.25) continue; // valor muito diferente: provavelmente não é conta fixa
    const latest = entries[entries.length - 1];
    const amount = g.type === 'entrada' ? min : latest.total;
    const days = entries.map((e) => e.day).sort((a, b) => a - b);
    const name = /salario/i.test(latest.desc) ? 'Salário' : prettyName(latest.desc);
    if (data.recurring.some((r) => merchantKey(r.name) === merchantKey(name) || r.name === name)) continue;
    if (data.debts.some((d) => sameThing(d.name, name))) continue;
    out.push({ name, type: g.type, amount, day: days[Math.floor(days.length / 2)], months: g.byMonth.size, key, match: merchantKey(latest.desc) });
  }
  return out.sort((a, b) => (a.type === b.type ? b.amount - a.amount : a.type === 'entrada' ? -1 : 1));
}

export function suggestionToRecurring(s: RecurringSuggestion, today = new Date()): Recurring {
  return { id: uid(), name: s.name, type: s.type, amount: s.amount, day: s.day, from: monthOf(today), overrides: {}, match: s.match };
}

/** Nomes que se referem à mesma coisa (ex.: "Construtora" e "Construtora Exemplo Empreendimentos") */
export function sameThing(a: string, b: string): boolean {
  const w = (s: string) => normalizeDesc(s).split(' ').filter((x) => x.length >= 4 && !['financiamento', 'pagamento', 'parcela'].includes(x));
  const A = w(a), B = w(b);
  return A.some((x) => B.includes(x));
}

/**
 * Remove lançamentos provisórios (feitos à mão) que agora apareceram no extrato/fatura:
 * mesmo valor e data até 2 dias antes ou 5 dias depois.
 */
export function reconcilePending(d: Data, target: string, real: { date: string; amount: Cents }[]): number {
  const used = new Set<number>();
  const before = d.pending.length;
  d.pending = d.pending.filter((p) => {
    if (p.target !== target) return true;
    const i = real.findIndex((r, k) => !used.has(k) && r.amount === p.amount && dayDiff(p.date, r.date) >= -2 && dayDiff(p.date, r.date) <= 5);
    if (i < 0) return true;
    used.add(i);
    return false;
  });
  return before - d.pending.length;
}

function dayDiff(a: string, b: string) {
  return Math.round((+new Date(b) - +new Date(a)) / 864e5);
}
