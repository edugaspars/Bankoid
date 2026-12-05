import type { Cents } from '../lib/money';
import { addMonths, monthDiff, monthOf, type Month } from '../lib/month';
import { categorize, ESSENTIAL, merchantKey, NO_CUT, normalizeDesc } from './categorize';
import type { Data } from './types';
import { niceName } from './names';

/**
 * Um gasto variável (saída) vindo de fatura de cartão ou extrato.
 * Já exclui tudo que é contado em outro lugar, para nunca duplicar:
 * - pagamento da fatura no extrato (os itens já vêm da fatura)
 * - transferências para cofrinho/investimento/conta própria
 * - contas fixas e dívidas cadastradas (mesmo nome ou mesmo valor no mês)
 * - parcelas no cartão (já projetadas mês a mês)
 */
export interface Spend { month: Month; description: string; amount: Cents; category: string; source: 'cartao' | 'conta'; oneOff?: boolean; ref: { kind: 'txn'; id: string } | { kind: 'bill'; id: string; index: number } }

export const NOT_SPEND = /itau unibanco holding|fatura paga|pagamento de fatura|resgate|pagamento.*fatura|pag(to)? fatura|fatura cart|pagto cart|itau ?card|cart[aã]o de cr[eé]dito|transf.*mesma titularidade|aplica[cç][aã]o|aplic\b|resgate|rende ?f[aá]cil|cofrinho|poupan[cç]a|invest|cdb|tesouro|pr[oó]pria|mesma titularidade|entre contas/i;

const near = (v: Cents, amount: Cents) => v > 0 && Math.abs(v - amount) <= Math.max(100, v * 0.04);

/** Bate com uma conta fixa/dívida cadastrada? (nome, chave do extrato ou valor parecido) */
export function isFixedMatch(data: Data, month: Month, description: string, amount: Cents, byAmount = true): boolean {
  const nd = normalizeDesc(description);
  const mk = merchantKey(description);
  for (const r of data.recurring) {
    if (r.type !== 'saida') continue;
    // valor do mês (sem olhar a data de início: a conta já existia antes de ser cadastrada)
    const v = r.overrides[month] ?? r.amount;
    const name = normalizeDesc(r.name);
    if ((name.length >= 3 && nd.includes(name)) || (r.match && r.match === mk) || (byAmount && near(v, amount))) return true;
  }
  for (const d of data.debts) {
    const name = normalizeDesc(d.name);
    if ((name.length >= 3 && nd.includes(name)) || (byAmount && near(d.payments[month] ?? 0, amount))) return true;
  }
  return false;
}

/** Movimentação que não é gasto: fatura, cofrinho, investimento, transferência para si mesmo */
export function isTransfer(data: Data, t: { description: string; memo?: string }): boolean {
  const text = `${t.memo ?? ''} ${t.description}`;
  if (NOT_SPEND.test(text)) return true;
  const owner = data.settings.ownerName ? normalizeDesc(data.settings.ownerName).split(' ').slice(0, 2).join(' ') : '';
  return !!owner && owner.length > 4 && normalizeDesc(t.description).startsWith(owner);
}

export function collectSpends(data: Data): Spend[] {
  const out: Spend[] = [];
  for (const b of data.bills) {
    b.items.forEach((it, index) => {
      if (!it.amount || it.installment) return;
      // conta fixa cobrada no cartão (ex.: TotalPass): só pelo nome, nunca por valor parecido
      if (isFixedMatch(data, b.dueMonth, it.description, it.amount, false)) return;
      out.push({ month: b.dueMonth, description: it.description, amount: it.amount, category: it.category ?? categorize(it.description), source: 'cartao', oneOff: it.oneOff, ref: { kind: 'bill', id: b.id, index } });
    });
  }
  const ignored = new Set(data.accounts.filter((a) => a.ignoreSpending).map((a) => a.id));
  const refunded = refundedIds(data);
  const cands = data.txns.filter((t) => t.amount < 0 && !ignored.has(t.accountId) && !isTransfer(data, t) && !refunded.has(t.id));
  // estabelecimento que bateu com conta fixa em 2+ meses: todas as cobranças dele são da conta fixa
  const fixedMonths = new Map<string, Set<Month>>();
  for (const t of cands) {
    const m = t.date.slice(0, 7);
    if (isFixedMatch(data, m, t.description, -t.amount)) {
      const k = merchantKey(t.description);
      fixedMonths.set(k, (fixedMonths.get(k) ?? new Set()).add(m));
    }
  }
  for (const t of cands) {
    const month = t.date.slice(0, 7);
    const k = merchantKey(t.description);
    if ((fixedMonths.get(k)?.size ?? 0) >= 2 || isFixedMatch(data, month, t.description, -t.amount)) continue;
    out.push({ month, description: t.description, amount: -t.amount, category: t.category ?? categorize(t.description, t.memo), source: 'conta', oneOff: t.oneOff, ref: { kind: 'txn', id: t.id } });
  }
  return out;
}

const REFUND = /devolvid|devolu[cç]|estorn|reembols/i;
const DAY = 864e5;

/**
 * PIX devolvido / estorno que entrou na conta anula a saída correspondente (mesmo valor, até 30 dias antes).
 * Prefere a saída do mesmo estabelecimento; senão, a mais próxima no tempo com o mesmo valor.
 */
export function refundedIds(data: Data): Set<string> {
  const used = new Set<string>();
  const refunds = data.txns.filter((t) => t.amount > 0 && REFUND.test(`${t.description} ${t.memo ?? ''}`)).sort((a, b) => a.date.localeCompare(b.date));
  for (const r of refunds) {
    const rd = +new Date(r.date);
    const opts = data.txns.filter((t) => t.accountId === r.accountId && t.amount === -r.amount && !used.has(t.id)
      && rd - +new Date(t.date) >= -DAY && rd - +new Date(t.date) <= 30 * DAY);
    if (!opts.length) continue;
    const k = merchantKey(r.description);
    const best = opts.find((t) => merchantKey(t.description) === k)
      ?? opts.sort((a, b) => Math.abs(rd - +new Date(a.date)) - Math.abs(rd - +new Date(b.date)))[0];
    used.add(best.id);
  }
  return used;
}

/** Meses completos com dados de cada fonte (ignora fatura aberta e o mês corrente do extrato) */
export function completeMonths(data: Data, source: 'cartao' | 'conta', today: Date): Month[] {
  const cur = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const ignored = new Set(data.accounts.filter((a) => a.ignoreSpending).map((a) => a.id));
  const ms = source === 'cartao'
    ? data.bills.filter((b) => b.status === 'fechada').map((b) => b.dueMonth)
    : data.txns.filter((t) => !ignored.has(t.accountId)).map((t) => t.date.slice(0, 7)).filter((m) => monthDiff(m, cur) > 0);
  return [...new Set(ms)].sort().slice(-3);
}

export interface DayToDay { cartao: Cents; conta: Cents; total: Cents; months: { cartao: Month[]; conta: Month[] } }

/** Média do gasto do dia a dia nos últimos 3 meses completos, separada por cartão e conta. */
/** Assinaturas no cartão contam como conta fixa (projeção), então saem do dia a dia. */
export function cardSubscriptions(data: Data, today: Date): { keys: Set<string>; monthly: Cents; names: string[] } {
  const keys = new Set(savingsReport(data, 3, today).subKeys);
  const latest = [...data.bills].filter((b) => b.status === 'fechada').sort((a, b) => b.dueMonth.localeCompare(a.dueMonth))[0];
  const items = (latest?.items ?? []).filter((i) => !i.installment && i.amount > 0 && keys.has(subKey(i.description))
    && !isFixedMatch(data, latest.dueMonth, i.description, i.amount, false));
  return { keys, monthly: items.reduce((a, i) => a + i.amount, 0), names: items.map((i) => prettyName(i.description)) };
}

function dayToDaySpends(data: Data, today: Date): Spend[] {
  const { keys } = cardSubscriptions(data, today);
  return collectSpends(data).filter((s) => !(s.source === 'cartao' && keys.has(subKey(s.description))));
}

export function dayToDayAverage(data: Data, today: Date): DayToDay {
  const spends = dayToDaySpends(data, today);
  const mc = completeMonths(data, 'cartao', today);
  const mt = completeMonths(data, 'conta', today);
  const avg = (src: 'cartao' | 'conta', ms: Month[]) =>
    ms.length ? Math.round(spends.filter((s) => s.source === src && !s.oneOff && ms.includes(s.month)).reduce((a, s) => a + s.amount, 0) / ms.length) : 0;
  const cartao = avg('cartao', mc);
  const conta = avg('conta', mt);
  return { cartao, conta, total: cartao + conta, months: { cartao: mc, conta: mt } };
}

export interface Subscription { name: string; monthly: Cents; yearly: Cents; months: number; /** não veio na última fatura/extrato: parou ou pulou o mês */ stopped?: boolean }
export interface CategorySpend { category: string; monthly: Cents; essential: boolean; noCut: boolean; top: { name: string; monthly: Cents }[] }

export interface SavingsReport {
  months: Month[];
  subscriptions: Subscription[];
  subscriptionsMonthly: Cents;
  /** chaves (subKey) das assinaturas detectadas */
  subKeys: string[];
  categories: CategorySpend[];
}

/**
 * Média mensal dos últimos `window` meses que têm dados.
 * Assinatura = categoria "Assinaturas" ou mesma cobrança (mesmo estabelecimento, valor parecido) em 2+ meses.
 */
export function savingsReport(data: Data, window = 3, today = new Date()): SavingsReport {
  const spends = collectSpends(data);
  // só meses completos (sem fatura aberta e sem o mês corrente do extrato), para a média não enganar
  const mc = completeMonths(data, 'cartao', today);
  const mt = completeMonths(data, 'conta', today);
  const months = [...new Set([...mc, ...mt])].sort().slice(-window);
  const inWin = spends.filter((s) => (s.source === 'cartao' ? mc : mt).includes(s.month) && months.includes(s.month));
  const nM = Math.max(months.length, 1);

  const byMerchant = new Map<string, Spend[]>();
  for (const s of inWin) {
    const k = subKey(s.description);
    const l = byMerchant.get(k) ?? [];
    l.push(s);
    byMerchant.set(k, l);
  }
  const subs: Subscription[] = [];
  const subKeys = new Set<string>();
  for (const [k, l] of byMerchant) {
    const ms = new Set(l.map((s) => s.month));
    const amounts = l.map((s) => s.amount);
    const min = Math.min(...amounts), max = Math.max(...amounts);
    const similar = max <= min * 1.15 + 100;
    const isSubCat = l.some((s) => s.category === 'Assinaturas');
    // repetição só conta como assinatura no cartão (PIX para pessoas não é assinatura)
    const recurring = ms.size >= 2 && similar && l.length === ms.size && l.every((s) => s.source === 'cartao');
    if (isSubCat || recurring) {
      const latest = [...l].sort((a, b) => b.month.localeCompare(a.month))[0]; // mais recente
      const lastOfSource = (latest.source === 'cartao' ? mc : mt).slice(-1)[0];
      subs.push({ name: prettyName(latest.description), monthly: latest.amount, yearly: latest.amount * 12, months: ms.size, stopped: !!lastOfSource && latest.month < lastOfSource });
      subKeys.add(k);
    }
  }
  // assinaturas cadastradas como conta fixa (ex.: TotalPass no PIX) também aparecem aqui, uma vez só
  for (const r of data.recurring) {
    if (r.type !== 'saida' || categorize(r.name) !== 'Assinaturas') continue;
    const k = subKey(r.name);
    if (subKeys.has(k) || subs.some((x) => subKey(x.name) === k)) continue;
    const v = r.overrides[addMonths(monthOf(today), 0)] ?? r.amount;
    subs.push({ name: r.name, monthly: v, yearly: v * 12, months: 0 });
  }
  subs.sort((a, b) => b.monthly - a.monthly);

  const byCat = new Map<string, Spend[]>();
  for (const s of inWin) {
    if (subKeys.has(subKey(s.description))) continue;
    const l = byCat.get(s.category) ?? [];
    l.push(s);
    byCat.set(s.category, l);
  }
  const categories: CategorySpend[] = [...byCat].map(([category, l]) => {
    const tops = new Map<string, Cents>();
    for (const s of l) {
      const name = prettyName(s.description);
      tops.set(name, (tops.get(name) ?? 0) + s.amount);
    }
    return {
      category,
      essential: ESSENTIAL.has(category),
      noCut: NO_CUT.has(category),
      monthly: Math.round(l.reduce((a, s) => a + s.amount, 0) / nM),
      top: [...tops].map(([name, v]) => ({ name, monthly: Math.round(v / nM) })).sort((a, b) => b.monthly - a.monthly).slice(0, 3),
    };
  });
  categories.sort((a, b) => Number(a.essential || a.noCut) - Number(b.essential || b.noCut) || b.monthly - a.monthly);

  return { months, subscriptions: subs, subscriptionsMonthly: subs.filter((x) => !x.stopped).reduce((a, s) => a + s.monthly, 0), categories, subKeys: [...subKeys] };
}

/** chave de agrupamento: o nome legível (junta "ANTHR OPIC* CLAU DE" e "ANTHROPIC* CLAUDE") */
function subKey(desc: string) {
  return prettyName(desc).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function prettyName(desc: string): string {
  return niceName(desc.replace(/\b\d{1,2}\s?\/\s?\d{1,2}\b/g, '').replace(/\s+/g, ' ').trim());
}

/** Itens que formam a média do dia a dia (para mostrar e deixar tirar o que é pontual) */
export function dayToDayItems(data: Data, today: Date): { items: Spend[]; months: { cartao: Month[]; conta: Month[] } } {
  const mc = completeMonths(data, 'cartao', today);
  const mt = completeMonths(data, 'conta', today);
  const items = dayToDaySpends(data, today).filter((s) => (s.source === 'cartao' ? mc : mt).includes(s.month));
  return { items: items.sort((a, b) => b.amount - a.amount), months: { cartao: mc, conta: mt } };
}
