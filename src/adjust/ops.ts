import { brl, type Cents } from '../lib/money';
import { addMonths, monthDiff, monthShort, type Month } from '../lib/month';
import { uid, type Data, type Debt, type Recurring } from '../model/types';
import { recurringAmount } from '../model/recurring';

/**
 * "Ajustes sugeridos": um arquivo JSON (feito por você ou por um assistente) com mudanças
 * nos seus dados. O app trata o arquivo como NÃO confiável: valida tudo, nunca executa nada,
 * mostra antes/depois e só muda algo quando você toca em Aplicar. Formato em docs/AJUSTES.md.
 */

export type Target = { id: string } | { name: string };
type MonthMap = Record<Month, Cents | null>;

export type Op =
  | { op: 'recurring.add'; name: string; type: 'entrada' | 'saida'; amount: Cents; day: number; from: Month; until?: Month; match?: string; note?: string }
  | { op: 'recurring.update'; target: Target; set?: { name?: string; amount?: Cents; day?: number; from?: Month; until?: Month | null; match?: string | null }; overrides?: MonthMap; note?: string }
  | { op: 'recurring.remove'; target: Target; note?: string }
  | { op: 'debt.add'; name: string; group: 'casa' | 'outra'; day: number; payments: Record<Month, Cents>; note?: string }
  | { op: 'debt.update'; target: Target; set?: { name?: string; day?: number }; payments?: MonthMap; fill?: { from: Month; to: Month; amount: Cents }; note?: string }
  | { op: 'account.setBalance'; target: Target; balance: Cents; date?: string; note?: string }
  | { op: 'entry.mark'; match: { description: string; date?: string; from?: string; to?: string; amount?: Cents }; oneOff?: boolean; category?: string; note?: string };

export interface AdjustFile { id: string; createdAt?: string; note?: string; ops: Op[] }

export const LIMITS = { bytes: 256 * 1024, ops: 100, str: 80, months: 600, matches: 200 };

// ---------- validação ----------

class Bad extends Error {}
const fail = (m: string): never => { throw new Bad(m); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function keys(o: Record<string, unknown>, allowed: string[], where: string) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`${where}: campo desconhecido "${k}"`);
}
function str(v: unknown, where: string, max = LIMITS.str): string {
  if (typeof v !== 'string') return fail(`${where}: precisa ser texto`);
  // tira caracteres de controle e espaços extras
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '').trim();
  if (!s) fail(`${where}: vazio`);
  if (s.length > max) fail(`${where}: texto longo demais`);
  return s;
}
function cents(v: unknown, where: string, allowNeg = false): Cents {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) return fail(`${where}: valor em centavos (número inteiro)`);
  if (Math.abs(v) > 1e10 || (!allowNeg && v < 0)) fail(`${where}: valor fora do limite`);
  return v;
}
function month(v: unknown, where: string): Month {
  if (typeof v !== 'string' || !/^(20\d\d)-(0[1-9]|1[0-2])$/.test(v)) return fail(`${where}: mês no formato AAAA-MM`);
  return v;
}
function date(v: unknown, where: string): string {
  if (typeof v !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) return fail(`${where}: data no formato AAAA-MM-DD`);
  return v;
}
function day(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 31) return fail(`${where}: dia de 1 a 31`);
  return v;
}
function target(v: unknown, where: string): Target {
  if (!isObj(v)) return fail(`${where}: precisa de {"id"} ou {"name"}`);
  keys(v, ['id', 'name'], where);
  if (v.id != null) return { id: str(v.id, `${where}.id`, 64) };
  if (v.name != null) return { name: str(v.name, `${where}.name`) };
  return fail(`${where}: precisa de {"id"} ou {"name"}`);
}
function monthMap(v: unknown, where: string, allowNull: boolean): MonthMap {
  if (!isObj(v)) return fail(`${where}: precisa ser {"AAAA-MM": centavos}`);
  const out: MonthMap = {};
  const ks = Object.keys(v);
  if (ks.length > LIMITS.months) fail(`${where}: meses demais`);
  for (const k of ks) {
    month(k, `${where} (${k})`);
    out[k] = v[k] === null && allowNull ? null : cents(v[k], `${where}.${k}`);
  }
  return out;
}
const optNote = (o: Record<string, unknown>, w: string) => (o.note != null ? { note: str(o.note, `${w}.note`, 140) } : {});

function parseOp(o: unknown, i: number): Op {
  const w = `item ${i + 1}`;
  if (!isObj(o)) return fail(`${w}: precisa ser um objeto`);
  switch (o.op) {
    case 'recurring.add': {
      keys(o, ['op', 'name', 'type', 'amount', 'day', 'from', 'until', 'match', 'note'], w);
      if (o.type !== 'entrada' && o.type !== 'saida') fail(`${w}.type: "entrada" ou "saida"`);
      const r: Op = { op: 'recurring.add', name: str(o.name, `${w}.name`), type: o.type as 'entrada' | 'saida', amount: cents(o.amount, `${w}.amount`), day: day(o.day, `${w}.day`), from: month(o.from, `${w}.from`), ...optNote(o, w) };
      if (o.until != null) { r.until = month(o.until, `${w}.until`); if (monthDiff(r.from, r.until) < 0) fail(`${w}: "until" antes de "from"`); }
      if (o.match != null) r.match = str(o.match, `${w}.match`);
      return r;
    }
    case 'recurring.update': {
      keys(o, ['op', 'target', 'set', 'overrides', 'note'], w);
      const r: Op = { op: 'recurring.update', target: target(o.target, `${w}.target`), ...optNote(o, w) };
      if (o.set != null) {
        if (!isObj(o.set)) fail(`${w}.set: precisa ser objeto`);
        const s = o.set as Record<string, unknown>;
        keys(s, ['name', 'amount', 'day', 'from', 'until', 'match'], `${w}.set`);
        r.set = {};
        if (s.name != null) r.set.name = str(s.name, `${w}.set.name`);
        if (s.amount != null) r.set.amount = cents(s.amount, `${w}.set.amount`);
        if (s.day != null) r.set.day = day(s.day, `${w}.set.day`);
        if (s.from != null) r.set.from = month(s.from, `${w}.set.from`);
        if ('until' in s) r.set.until = s.until === null ? null : month(s.until, `${w}.set.until`);
        if ('match' in s) r.set.match = s.match === null ? null : str(s.match, `${w}.set.match`);
      }
      if (o.overrides != null) r.overrides = monthMap(o.overrides, `${w}.overrides`, true);
      if (!r.set && !r.overrides) fail(`${w}: nada para mudar`);
      return r;
    }
    case 'recurring.remove':
      keys(o, ['op', 'target', 'note'], w);
      return { op: 'recurring.remove', target: target(o.target, `${w}.target`), ...optNote(o, w) };
    case 'debt.add': {
      keys(o, ['op', 'name', 'group', 'day', 'payments', 'note'], w);
      if (o.group !== 'casa' && o.group !== 'outra') fail(`${w}.group: "casa" ou "outra"`);
      const p = monthMap(o.payments, `${w}.payments`, false) as Record<Month, Cents>;
      return { op: 'debt.add', name: str(o.name, `${w}.name`), group: o.group as 'casa' | 'outra', day: day(o.day, `${w}.day`), payments: p, ...optNote(o, w) };
    }
    case 'debt.update': {
      keys(o, ['op', 'target', 'set', 'payments', 'fill', 'note'], w);
      const r: Op = { op: 'debt.update', target: target(o.target, `${w}.target`), ...optNote(o, w) };
      if (o.set != null) {
        if (!isObj(o.set)) fail(`${w}.set: precisa ser objeto`);
        const s = o.set as Record<string, unknown>;
        keys(s, ['name', 'day'], `${w}.set`);
        r.set = {};
        if (s.name != null) r.set.name = str(s.name, `${w}.set.name`);
        if (s.day != null) r.set.day = day(s.day, `${w}.set.day`);
      }
      if (o.payments != null) r.payments = monthMap(o.payments, `${w}.payments`, true);
      if (o.fill != null) {
        if (!isObj(o.fill)) fail(`${w}.fill: precisa ser objeto`);
        const f = o.fill as Record<string, unknown>;
        keys(f, ['from', 'to', 'amount'], `${w}.fill`);
        const from = month(f.from, `${w}.fill.from`), to = month(f.to, `${w}.fill.to`);
        const n = monthDiff(from, to);
        if (n < 0 || n >= LIMITS.months) fail(`${w}.fill: período inválido`);
        r.fill = { from, to, amount: cents(f.amount, `${w}.fill.amount`) };
      }
      if (!r.set && !r.payments && !r.fill) fail(`${w}: nada para mudar`);
      return r;
    }
    case 'account.setBalance': {
      keys(o, ['op', 'target', 'balance', 'date', 'note'], w);
      const r: Op = { op: 'account.setBalance', target: target(o.target, `${w}.target`), balance: cents(o.balance, `${w}.balance`, true), ...optNote(o, w) };
      if (o.date != null) r.date = date(o.date, `${w}.date`);
      return r;
    }
    case 'entry.mark': {
      keys(o, ['op', 'match', 'oneOff', 'category', 'note'], w);
      if (!isObj(o.match)) fail(`${w}.match: precisa ser objeto`);
      const m = o.match as Record<string, unknown>;
      keys(m, ['description', 'date', 'from', 'to', 'amount'], `${w}.match`);
      const match: Extract<Op, { op: 'entry.mark' }>['match'] = { description: str(m.description, `${w}.match.description`) };
      if (m.date != null) match.date = date(m.date, `${w}.match.date`);
      if (m.from != null) match.from = date(m.from, `${w}.match.from`);
      if (m.to != null) match.to = date(m.to, `${w}.match.to`);
      if (m.amount != null) match.amount = cents(m.amount, `${w}.match.amount`);
      const r: Op = { op: 'entry.mark', match, ...optNote(o, w) };
      if (o.oneOff != null) { if (typeof o.oneOff !== 'boolean') fail(`${w}.oneOff: true ou false`); r.oneOff = o.oneOff as boolean; }
      if (o.category != null) r.category = str(o.category, `${w}.category`, 40);
      if (r.oneOff == null && r.category == null) fail(`${w}: nada para mudar`);
      return r;
    }
    default:
      return fail(`${w}: tipo "${String(o.op).slice(0, 30)}" não existe`);
  }
}

/** Lê o texto do arquivo. Nunca lança erro: devolve o arquivo válido ou a mensagem do problema. */
export function parseAdjustFile(text: string): { ok: true; file: AdjustFile } | { ok: false; error: string } {
  try {
    if (text.length > LIMITS.bytes) fail('arquivo grande demais');
    let j: unknown;
    try { j = JSON.parse(text.replace(/^﻿/, '')); } catch { return fail('não é um JSON válido'); }
    if (!isObj(j)) fail('formato inválido');
    const o = j as Record<string, unknown>;
    keys(o, ['bankoid', 'version', 'id', 'createdAt', 'note', 'ops'], 'arquivo');
    if (o.bankoid !== 'ajustes' || o.version !== 1) fail('não é um arquivo de ajustes do Bankoid (versão 1)');
    if (!Array.isArray(o.ops) || !o.ops.length) fail('sem itens em "ops"');
    if ((o.ops as unknown[]).length > LIMITS.ops) fail('itens demais');
    const file: AdjustFile = { id: str(o.id, 'id', 64), ops: (o.ops as unknown[]).map(parseOp) };
    if (o.createdAt != null) file.createdAt = str(o.createdAt, 'createdAt', 40);
    if (o.note != null) file.note = str(o.note, 'note', 200);
    return { ok: true, file };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    return { ok: false, error: 'formato inválido' };
  }
}

// ---------- encontrar alvos ----------

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function find<T extends { id: string; name: string }>(list: T[], t: Target): T | string {
  if ('id' in t) return list.find((x) => x.id === t.id) ?? `não achei "${t.id}"`;
  const hits = list.filter((x) => norm(x.name) === norm(t.name));
  if (hits.length === 1) return hits[0];
  return hits.length ? `mais de um "${t.name}"` : `não achei "${t.name}"`;
}

type Hit = { kind: 'txn'; id: string } | { kind: 'bill'; id: string; index: number };
function matchEntries(d: Data, m: Extract<Op, { op: 'entry.mark' }>['match']): Hit[] {
  const q = norm(m.description);
  const ok = (desc: string, dt: string, spend: Cents) =>
    norm(desc).includes(q) && (!m.date || dt === m.date) && (!m.from || dt >= m.from) && (!m.to || dt <= m.to) && (m.amount == null || spend === m.amount);
  const out: Hit[] = [];
  for (const t of d.txns) if (ok(t.description, t.date, -t.amount)) out.push({ kind: 'txn', id: t.id });
  for (const b of d.bills) b.items.forEach((it, index) => { if (ok(it.description, it.date, it.amount)) out.push({ kind: 'bill', id: b.id, index }); });
  return out;
}

// ---------- antes/depois em português ----------

export interface Preview { title: string; lines: { label: string; before?: string; after: string }[]; note?: string; error?: string }

const mm = (m: Month) => monthShort(m);
const period = (from: Month, until?: Month | null) => (until ? (from === until ? `só ${mm(from)}` : `${mm(from)} até ${mm(until)}`) : `desde ${mm(from)}, sem fim`);
const recLine = (r: { amount: Cents; day: number; from: Month; until?: Month | null }) => `${brl(r.amount)} · dia ${r.day} · ${period(r.from, r.until)}`;

/** Junta meses seguidos com o mesmo antes/depois: "dez/26 a abr/28 (17 meses)". */
function monthRuns(changes: { m: Month; before: Cents | null; after: Cents | null }[]) {
  const s = [...changes].sort((a, b) => (a.m < b.m ? -1 : 1));
  const runs: { from: Month; to: Month; n: number; before: Cents | null; after: Cents | null }[] = [];
  for (const c of s) {
    const last = runs[runs.length - 1];
    if (last && last.before === c.before && last.after === c.after && addMonths(last.to, 1) === c.m) { last.to = c.m; last.n++; }
    else runs.push({ from: c.m, to: c.m, n: 1, before: c.before, after: c.after });
  }
  return runs.slice(0, 12).map((r) => ({
    label: r.n === 1 ? mm(r.from) : `${mm(r.from)}–${mm(r.to)} · ${r.n}x`,
    before: r.before == null ? 'nada' : brl(r.before),
    after: r.after == null ? 'nada' : brl(r.after),
  }));
}

function debtMonths(op: Extract<Op, { op: 'debt.update' }>): MonthMap {
  const p: MonthMap = {};
  if (op.fill) for (let m = op.fill.from; monthDiff(m, op.fill.to) >= 0; m = addMonths(m, 1)) p[m] = op.fill.amount;
  Object.assign(p, op.payments ?? {});
  return p;
}

export function preview(d: Data, op: Op): Preview {
  const note = op.note;
  switch (op.op) {
    case 'recurring.add':
      return { title: `${op.type === 'entrada' ? 'Nova entrada' : 'Nova conta fixa'}: ${op.name}`, lines: [{ label: '', after: recLine(op) }], note };
    case 'recurring.update': {
      const r = find(d.recurring, op.target);
      if (typeof r === 'string') return { title: 'Mudar conta fixa', lines: [], note, error: r };
      const next = { ...r, ...stripNull(op.set ?? {}) } as Recurring;
      if (op.set && 'until' in op.set && op.set.until === null) next.until = undefined;
      const lines: Preview['lines'] = [];
      if (op.set?.name) lines.push({ label: 'Nome', before: r.name, after: op.set.name });
      if (op.set && ['amount', 'day', 'from', 'until'].some((k) => k in op.set!)) lines.push({ label: 'Padrão', before: recLine(r), after: recLine(next) });
      if (op.overrides) lines.push(...monthRuns(Object.entries(op.overrides).map(([m, v]) => ({ m, before: recurringAmount(r, m) || null, after: v ?? (monthDiff(next.from, m) >= 0 && (!next.until || monthDiff(m, next.until) >= 0) ? next.amount : null) }))));
      if (op.set && 'match' in op.set) lines.push({ label: 'No extrato', before: r.match ?? '—', after: op.set.match ?? '—' });
      return { title: `Mudar: ${r.name}`, lines, note };
    }
    case 'recurring.remove': {
      const r = find(d.recurring, op.target);
      if (typeof r === 'string') return { title: 'Apagar conta fixa', lines: [], note, error: r };
      return { title: `Apagar: ${r.name}`, lines: [{ label: 'Hoje', before: recLine(r), after: 'apagada' }], note };
    }
    case 'debt.add': {
      const ms = Object.keys(op.payments).sort();
      const tot = ms.reduce((a, m) => a + op.payments[m], 0);
      return { title: `Nova dívida: ${op.name}`, lines: [{ label: `${ms.length} meses`, after: ms.length ? `${mm(ms[0])} a ${mm(ms[ms.length - 1])} · total ${brl(tot)}` : 'sem parcelas' }], note };
    }
    case 'debt.update': {
      const t = find(d.debts, op.target);
      if (typeof t === 'string') return { title: 'Mudar dívida', lines: [], note, error: t };
      const lines: Preview['lines'] = [];
      if (op.set?.name) lines.push({ label: 'Nome', before: t.name, after: op.set.name });
      if (op.set?.day) lines.push({ label: 'Dia', before: String(t.day), after: String(op.set.day) });
      lines.push(...monthRuns(Object.entries(debtMonths(op)).map(([m, v]) => ({ m, before: t.payments[m] ?? null, after: v })).filter((c) => c.before !== c.after)));
      if (!lines.length) lines.push({ label: 'Valores', after: 'já estão assim' });
      return { title: `Mudar: ${t.name}`, lines, note };
    }
    case 'account.setBalance': {
      const a = find(d.accounts, op.target);
      if (typeof a === 'string') return { title: 'Saldo', lines: [], note, error: a };
      return { title: `Saldo: ${a.name}`, lines: [{ label: op.date ? `em ${op.date.split('-').reverse().join('/')}` : 'Saldo', before: brl(a.balance), after: brl(op.balance) }], note };
    }
    case 'entry.mark': {
      const hits = matchEntries(d, op.match);
      const what = [op.oneOff === true ? 'pontual (fora da média)' : op.oneOff === false ? 'volta para a média' : '', op.category ? `categoria ${op.category}` : ''].filter(Boolean).join(' · ');
      const title = `Lançamentos com “${op.match.description}”`;
      if (!hits.length) return { title, lines: [], note, error: 'nenhum lançamento encontrado' };
      if (hits.length > LIMITS.matches) return { title, lines: [], note, error: 'pega lançamentos demais' };
      return { title, lines: [{ label: `${hits.length} lançamento${hits.length > 1 ? 's' : ''}`, after: what }], note };
    }
  }
}

function stripNull<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
}

// ---------- aplicar ----------

/** Aplica os itens escolhidos no rascunho dos dados. Itens que não dão para aplicar são pulados. Devolve quantos entraram. */
export function applyOps(d: Data, ops: Op[]): number {
  let n = 0;
  for (const op of ops) {
    if (preview(d, op).error) continue;
    switch (op.op) {
      case 'recurring.add':
        d.recurring.push({ id: uid(), name: op.name, type: op.type, amount: op.amount, day: op.day, from: op.from, ...(op.until ? { until: op.until } : {}), overrides: {}, ...(op.match ? { match: op.match } : {}) });
        break;
      case 'recurring.update': {
        const r = find(d.recurring, op.target) as Recurring;
        const s = op.set ?? {};
        if (s.name) r.name = s.name;
        if (s.amount != null) r.amount = s.amount;
        if (s.day) r.day = s.day;
        if (s.from) r.from = s.from;
        if ('until' in s) { if (s.until) r.until = s.until; else delete r.until; }
        if ('match' in s) { if (s.match) r.match = s.match; else delete r.match; }
        for (const [m, v] of Object.entries(op.overrides ?? {})) { if (v == null) delete r.overrides[m]; else r.overrides[m] = v; }
        break;
      }
      case 'recurring.remove': {
        const r = find(d.recurring, op.target) as Recurring;
        d.recurring = d.recurring.filter((x) => x !== r);
        break;
      }
      case 'debt.add':
        d.debts.push({ id: uid(), name: op.name, group: op.group, day: op.day, payments: { ...op.payments } });
        break;
      case 'debt.update': {
        const t = find(d.debts, op.target) as Debt;
        if (op.set?.name) t.name = op.set.name;
        if (op.set?.day) t.day = op.set.day;
        for (const [m, v] of Object.entries(debtMonths(op))) { if (v == null) delete t.payments[m]; else t.payments[m] = v; }
        break;
      }
      case 'account.setBalance': {
        const a = find(d.accounts, op.target) as Data['accounts'][number];
        a.balance = op.balance;
        a.updatedAt = new Date().toISOString();
        if (op.date) a.balanceDate = op.date;
        break;
      }
      case 'entry.mark':
        for (const h of matchEntries(d, op.match)) {
          const e = h.kind === 'txn' ? d.txns.find((t) => t.id === h.id) : d.bills.find((b) => b.id === h.id)?.items[h.index];
          if (!e) continue;
          if (op.oneOff === true) e.oneOff = true; else if (op.oneOff === false) delete e.oneOff;
          if (op.category) e.category = op.category;
        }
        break;
    }
    n++;
  }
  return n;
}
