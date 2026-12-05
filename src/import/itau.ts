import { parseBRL, type Cents } from '../lib/money';
import { compact, rowText, type Row } from './rows';
import type { ParsedDoc, ParsedLine } from './parse';

const AMT = /^-?\d{1,3}(\.\d{3})*,\d{2}$/;
const amountOf = (s: string): Cents | null => {
  const c = s.replace(/\s/g, '').replace(/^R\$/, '').replace('−', '-');
  return AMT.test(c) ? parseBRL(c) : null;
};
const dateOf = (s: string) => {
  const m = s.replace(/\s/g, '').match(/^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/);
  return m ? { d: +m[1], m: +m[2], y: m[3] ? +m[3] : undefined } : null;
};
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Acha o primeiro valor em R$ numa linha que contém o marcador */
function valueAfter(rows: Row[], marker: string): Cents | undefined {
  for (const r of rows) {
    const items = r.items;
    for (let i = 0; i < items.length; i++) {
      if (!compact(items.slice(0, i + 1).map((x) => x.s).join('')).includes(marker)) continue;
      for (let j = i + 1; j < items.length; j++) {
        const v = amountOf(items[j].s);
        if (v != null) return v;
      }
      // valor pode estar no mesmo item (ex.: "R$ 1.779,40")
      const m = items[i].s.replace(/\s/g, '').match(/-?\d{1,3}(\.\d{3})*,\d{2}$/);
      if (m) return parseBRL(m[0]) ?? undefined;
    }
  }
  return undefined;
}

function dateAfter(rows: Row[], marker: string): { d: number; m: number; y: number } | undefined {
  for (const r of rows) {
    const t = compact(rowText(r));
    const i = t.indexOf(marker);
    if (i < 0) continue;
    const m = t.slice(i + marker.length).match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return { d: +m[1], m: +m[2], y: +m[3] };
  }
  return undefined;
}

export function isItauBill(rows: Row[]): boolean {
  const t = compact(rows.slice(0, 80).map(rowText).join(' '));
  return t.includes('totaldestafatura') && (t.includes('itau') || t.includes('platinum') || t.includes('itaucartoes') || t.includes('lancamentosatuais'));
}

export function isItauStatement(rows: Row[]): boolean {
  const t = compact(rows.slice(0, 40).map(rowText).join(' '));
  return t.includes('extratocontacorrente') && t.includes('periododevisualizacao');
}

/**
 * Fatura do cartão Itaú em PDF.
 * A página de lançamentos tem duas colunas; cada coluna é lida separadamente e dividida em seções:
 * pagamentos (ignorados), compras, internacionais, parcelas das próximas faturas (só para conferência).
 */
export function parseItauBill(rows: Row[]): ParsedDoc & { closingDay?: number; nextBill?: Cents; itemsTotal?: Cents; upcoming: ParsedLine[] } {
  const due = dateAfter(rows, 'vencimento:');
  const nextClose = dateAfter(rows, 'previsaoprox.fechamento:') ?? dateAfter(rows, 'proximofechamento:');
  const total = valueAfter(rows.filter((r) => r.page === 1), 'totaldestafatura');
  const itemsTotal = valueAfter(rows, 'totaldoslancamentosatuais') ?? valueAfter(rows.filter((r) => r.page === 1), 'lancamentosatuais');
  const nextBill = valueAfter(rows, 'proximafatura');
  const dueY = due?.y ?? new Date().getFullYear();
  const dueM = due?.m ?? new Date().getMonth() + 1;

  const lines: ParsedLine[] = [];
  const upcoming: ParsedLine[] = [];
  const skipped: string[] = [];
  const pages = [...new Set(rows.map((r) => r.page))].filter((p) => p > 1);

  for (const p of pages) {
    const pr = rows.filter((r) => r.page === p);
    const mid = splitX(pr);
    for (const side of [0, 1]) {
      let section: 'none' | 'pay' | 'buy' | 'intl' | 'future' | 'stop' = 'none';
      for (const r of pr) {
        const items = r.items
          .filter((i) => !/^[A-Za-z.]$/.test(i.s)) // letras soltas do layout
          .filter((i) => (side === 0 ? i.x < mid : i.x >= mid))
          .flatMap((i) => {
            // data grudada na descrição: "02/08 LOJA X"
            const m = i.s.match(/^(\d{2}\s?\/\s?\d{2})\s+(\D.*)$/);
            return m ? [{ x: i.x, s: m[1] }, { x: i.x + 20, s: m[2] }] : [i];
          });
        if (!items.length) continue;
        const t = compact(items.map((i) => i.s).join(' '));
        if (t.startsWith('pagamentosefetuados')) { section = 'pay'; continue; }
        if (t.startsWith('lancamentos:comprasesaques') || t.startsWith('lancamentosprodutoseservicos')) { section = 'buy'; continue; }
        if (t.startsWith('lancamentosinternacionais')) { section = 'intl'; continue; }
        if (t.startsWith('comprasparceladas')) { section = 'future'; continue; }
        if (t.startsWith('limitesdecredito') || t.startsWith('encargoscobrados')) { section = 'stop'; continue; }
        if (section === 'intl' && t.startsWith('repassedeiof')) {
          const v = amountOf(items[items.length - 1].s);
          if (v != null) lines.push({ date: iso(dueY, dueM, 1), description: 'IOF de compras internacionais', amount: v });
          continue;
        }
        if (t.startsWith('proximafatura') || t.startsWith('demaisfaturas') || t.startsWith('totalpara')) { if (section === 'future') section = 'stop'; continue; }
        if (section !== 'buy' && section !== 'intl' && section !== 'future') continue;
        const d = dateOf(items[0].s);
        if (!d) continue;
        const v = amountOf(items[items.length - 1].s);
        if (v == null) { skipped.push(items.map((i) => i.s).join(' ')); continue; }
        // descrição: tudo entre a data e o valor; nas internacionais, o valor em R$ é o último da linha
        const descItems = items.slice(1, -1).filter((i) => amountOf(i.s) == null);
        let description = descItems.map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
        let installment: ParsedLine['installment'];
        const instRe = /\s(\d\s?\d)\s?\/\s?(\d\s?\d)\s*$/;
        const inst = description.match(instRe);
        if (inst) {
          const n = +inst[1].replace(/\s/g, ''), of = +inst[2].replace(/\s/g, '');
          if (n >= 1 && n <= of && of > 1) {
            installment = { n, of };
            description = description.replace(instRe, '').trim();
          }
        }
        const year = d.m > dueM ? dueY - 1 : dueY;
        (section === 'future' ? upcoming : lines).push({ date: iso(year, d.m, d.d), description: description || 'Compra', amount: v, installment });
      }
    }
  }

  return {
    kind: 'fatura', bank: 'itau', lines, skipped, upcoming,
    total,
    itemsTotal,
    nextBill,
    dueDate: due ? iso(due.y, due.m, due.d) : undefined,
    closingDay: nextClose?.d,
  };
}

/** Divisão entre as duas colunas: logo antes da coluna de datas da direita */
function splitX(rows: Row[]): number {
  const xs = rows.flatMap((r) => r.items.filter((i) => /^\d{2}\/\d{2}$/.test(i.s.replace(/\s/g, ''))).map((i) => i.x)).filter((x) => x > 250);
  return xs.length ? Math.min(...xs) - 6 : 345;
}

/**
 * Extrato de conta corrente Itaú em PDF.
 * Colunas: Data | Lançamentos (tipo) | Descrição | Valor | Saldo.
 * Um lançamento começa numa linha com data e pode continuar nas linhas seguintes.
 * Linhas só com data + saldo são o saldo do dia (usado para conferir).
 */
export function parseItauStatement(rows: Row[]): ParsedDoc & { accountBalance?: Cents; owner?: string } {
  const header = rows.findIndex((r) => compact(rowText(r)) === 'lancamentos');
  const endIdx = rows.findIndex((r) => compact(rowText(r)).startsWith('posicaoconsolidada'));
  const body = rows.slice(header >= 0 ? header + 1 : 0, endIdx >= 0 ? endIdx : rows.length);
  const accountBalance = (() => {
    const i = rows.findIndex((r) => compact(rowText(r)) === 'saldoemconta');
    return i >= 0 ? amountOf(rowText(rows[i + 1]).replace(/^R\$\s*/, '')) ?? undefined : undefined;
  })();
  const owner = rows[0]?.items.map((i) => i.s).join(' ');

  // posições x das colunas a partir do cabeçalho
  const hdr = rows.find((r) => compact(rowText(r)).startsWith('datalancamentosdescricaovalor'));
  const col = (name: string, def: number) => hdr?.items.find((i) => compact(i.s).startsWith(name))?.x ?? def;
  const xType = col('lancamentos', 100), xDesc = col('descricao', 256), xVal = col('valor', 416), xBal = col('saldo', 500);
  const zone = (x: number) => (x < xType - 10 ? 'date' : x < xDesc - 10 ? 'type' : x < xVal - 10 ? 'desc' : x < xBal - 15 ? 'val' : 'bal');

  type Rec = { date: string; type: string[]; desc: string[]; val: Cents | null; bal: Cents | null };
  const recs: Rec[] = [];
  let cur: Rec | null = null;
  for (const r of body) {
    const t = compact(rowText(r));
    if (t.startsWith('datalancamentosdescricao')) continue;
    for (const it of r.items) {
      const z = zone(it.x);
      if (z === 'date') {
        const d = dateOf(it.s);
        if (d && d.y) { cur = { date: iso(d.y, d.m, d.d), type: [], desc: [], val: null, bal: null }; recs.push(cur); }
        continue;
      }
      if (!cur) continue;
      if (z === 'type') cur.type.push(it.s);
      else if (z === 'desc') cur.desc.push(it.s);
      else if (z === 'val') cur.val = amountOf(it.s);
      else cur.bal = amountOf(it.s);
    }
  }

  const lines: ParsedLine[] = [];
  const balances: { date: string; v: Cents }[] = [];
  for (const r of recs) {
    if (r.val == null && r.bal != null) { balances.push({ date: r.date, v: r.bal }); continue; }
    if (r.val == null) continue;
    const type = r.type.join(' ').replace(/\s+/g, ' ').trim();
    const desc = r.desc.join(' ').replace(/\s+/g, ' ').trim();
    lines.push({ date: r.date, description: desc || type, amount: r.val, memo: type });
  }
  // o extrato vem do mais novo para o mais antigo
  lines.reverse();
  balances.sort((a, b) => a.date.localeCompare(b.date));

  return {
    kind: 'extrato', bank: 'itau', lines, skipped: [],
    initialBalance: balances[0]?.v,
    finalBalance: balances[balances.length - 1]?.v,
    accountBalance,
    owner,
  };
}

const MONTHS: Record<string, number> = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const SHORT: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

/**
 * Print da fatura aberta no app do Itaú (texto vindo do OCR).
 * Formato: cabeçalho de data ("13 de novembro"), descrição (pode quebrar linha),
 * "Cartão virtual/físico", valor "R$ 123,45" e às vezes "Parcela 3 de 12".
 */
export function parseItauScreenshot(text: string, today = new Date()): ParsedDoc {
  const raw = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const all = norm(text);

  const totalM = all.match(/fatura (aberta|atual|fechada)[^\d\n]{0,10}r\$\s?([\d.]+,\d{2})/);
  const dueM = all.match(/vencimento\s+(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/);
  let dueDate: string | undefined;
  let dueY = today.getFullYear(), dueMo = today.getMonth() + 1;
  if (dueM) {
    dueMo = SHORT[dueM[2]];
    if (dueMo < today.getMonth() + 1 - 1) dueY += 1;
    dueDate = iso(dueY, dueMo, +dueM[1]);
  }

  const start = raw.findIndex((l) => /^lan[cç]amentos/i.test(l));
  const body = raw.slice(start >= 0 ? start + 1 : 0);
  const lines: ParsedLine[] = [];
  const skipped: string[] = [];
  let date: string | null = null;
  let desc: string[] = [];
  let last: ParsedLine | null = null;
  let skipNext = false;

  for (const l of body) {
    const n = norm(l);
    const dm = n.match(/^(\d{1,2})\s*de\s*(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
    if (dm) {
      const mo = MONTHS[dm[2]];
      const y = mo > dueMo ? dueY - 1 : dueY;
      date = iso(y, mo, +dm[1]);
      desc = []; last = null; skipNext = false;
      continue;
    }
    const pm = n.match(/parcela\s+(\d{1,2})\s+de\s+(\d{1,2})/);
    if (pm && last) last.installment = { n: +pm[1], of: +pm[2] };
    const vm = l.match(/(-?)\s?R\$\s?(-?)\s?([\d.]+,\d{2})/);
    const textPart = l.replace(/(-?)\s?R\$\s?-?\s?[\d.]+,\d{2}.*/, '').replace(/parcela\s+\d+\s+de\s+\d+/i, '').replace(/^[^a-z0-9*]+/i, '').trim();
    const isCardLine = /^cart[aã]o (virtual|f[ií]sico|adicional)/i.test(textPart);
    if (vm && date) {
      const v = parseBRL(vm[3])!;
      const neg = vm[1] === '-' || vm[2] === '-';
      const d = [...desc, isCardLine ? '' : textPart].join(' ').replace(/\s+/g, ' ').replace(/[>?]+$/g, '').trim();
      if (/pagamento/i.test(d) || neg && /pagamento/i.test(d + l)) { desc = []; skipNext = true; last = null; continue; }
      last = { date, description: cleanOcr(d) || 'Compra', amount: neg ? -v : v };
      lines.push(last);
      desc = [];
      continue;
    }
    if (isCardLine || pm || skipNext) { if (pm) continue; if (isCardLine) continue; continue; }
    if (textPart.length > 1) {
      if (last && desc.length === 0 && /^[a-z]/.test(textPart) && !/\s/.test(textPart)) {
        // continuação da descrição depois do valor (ex.: "paulobr")
        last.description = cleanOcr(`${last.description}${textPart}`);
        continue;
      }
      desc.push(textPart);
    }
  }

  const total = totalM ? parseBRL(totalM[2]) ?? undefined : undefined;
  return { kind: 'fatura', bank: 'itau', lines, skipped, total, dueDate };
}

function cleanOcr(s: string): string {
  return s.replace(/^(mo|o|a)\s+/i, '').replace(/\s+[>?y]$/i, '').replace(/\s+/g, ' ').trim();
}

export function isItauScreenshot(text: string): boolean {
  const t = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /fatura (aberta|atual|fechada)/.test(t) && /lancamentos/.test(t);
}

export function isCaixaStatement(rows: Row[]): boolean {
  const t = compact(rows.slice(0, 30).map(rowText).join(' '));
  return t.includes('extratoporperiodo') && t.includes('datamov') && t.includes('historico');
}

/** Extrato da Caixa (PDF "Extrato por período"): Data Mov. | Nr. Doc. | Histórico | Valor (C/D) | Saldo (C/D) */
export function parseCaixaStatement(rows: Row[]): ParsedDoc & { accountBalance?: Cents } {
  const cd = (s: string): Cents | null => {
    const m = s.replace(/\s/g, '').match(/^(-?[\d.]+,\d{2})([CD])?$/);
    if (!m) return null;
    const v = parseBRL(m[1]);
    return v == null ? null : m[2] === 'D' ? -Math.abs(v) : v;
  };
  const lines: ParsedLine[] = [];
  let initial: Cents | undefined, final: Cents | undefined;
  for (const r of rows) {
    const t = compact(rowText(r));
    const amounts = r.items.map((i) => cd(i.s)).filter((v): v is number => v != null);
    if (t.includes('saldoanterior')) { if (amounts.length) initial = amounts[0]; continue; }
    const d = dateOf(r.items[0]?.s ?? '');
    if (!d || !d.y || amounts.length < 2) continue;
    final = amounts[amounts.length - 1];
    if (t.includes('saldodia')) continue;
    const hist = r.items.slice(1).filter((i) => cd(i.s) == null && !/^\d{6}$/.test(i.s)).map((i) => i.s).join(' ').trim();
    lines.push({ date: iso(d.y, d.m, d.d), description: hist, amount: amounts[0] });
  }
  return { kind: 'extrato', bank: 'caixa', lines, skipped: [], initialBalance: initial, finalBalance: final, accountBalance: final };
}
