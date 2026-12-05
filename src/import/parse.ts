import { parseBRL, type Cents } from '../lib/money';
import { normalizeDesc } from '../model/categorize';

export type DocKind = 'fatura' | 'extrato';
export type Bank = 'itau' | 'caixa' | 'rico' | 'outro';

export interface ParsedLine { date: string; description: string; amount: Cents; installment?: { n: number; of: number }; memo?: string }

export interface ParsedDoc {
  kind: DocKind;
  bank: Bank;
  lines: ParsedLine[];
  /** fatura: total informado no documento */
  total?: Cents;
  /** fatura: vencimento AAAA-MM-DD */
  dueDate?: string;
  /** extrato: saldo final informado */
  finalBalance?: Cents;
  /** extrato: saldo inicial informado */
  initialBalance?: Cents;
  /** linhas que pareciam lançamento mas não deu para ler */
  skipped: string[];
}

const MONTHS: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const AMOUNT = String.raw`(?:R\$\s*)?[-−]?\s?(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?:\s?[-DC](?![a-zA-Z]))?`;
const DATE_NUM = String.raw`(\d{2})[\/.](\d{2})(?:[\/.](\d{2,4}))?`;
const DATE_TXT = String.raw`(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?(?:\s*(?:de\s+)?(\d{4}))?`;

export function detect(text: string): { kind: DocKind; bank: Bank } {
  const t = normalizeDesc(text);
  const bank: Bank = /\bitau\b|itaucard|itau unibanco/.test(t) ? 'itau' : /\bcaixa\b|cef\b|caixa economica/.test(t) ? 'caixa' : /\brico\b/.test(t) ? 'rico' : 'outro';
  const isBill = /total (desta|da) fatura|fatura (atual|aberta|fechada)|limite (de credito|disponivel)|vencimento da fatura|pagamento minimo|lancamentos (atuais|nacionais|futuros)/.test(t);
  return { kind: isBill ? 'fatura' : 'extrato', bank };
}

function toCents(s: string): Cents | null {
  let t = s.replace(/\s/g, '').replace('−', '-');
  let neg = false;
  if (/[-D]$/.test(t)) { neg = true; t = t.slice(0, -1); }
  if (/C$/.test(t)) t = t.slice(0, -1);
  const v = parseBRL(t);
  if (v == null) return null;
  return neg ? -Math.abs(v) : v;
}

/** Resolve o ano de uma data sem ano: usa o ano de referência, voltando um ano se cair no futuro. */
function resolveDate(d: number, m: number, y: number | undefined, ref: Date): string {
  let year = y;
  if (year != null && year < 100) year += 2000;
  if (year == null) {
    year = ref.getFullYear();
    if (m > ref.getMonth() + 1 + 1) year -= 1; // tolera 1 mês à frente (fatura vence no mês seguinte)
  }
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function findAmount(text: string, re: RegExp): Cents | undefined {
  const m = text.match(re);
  if (!m) return undefined;
  const v = toCents(m[1]);
  return v ?? undefined;
}

/**
 * Leitor genérico de linhas "data  descrição  valor".
 * Funciona para extratos e faturas em PDF (texto) e prints (OCR).
 */
export function parseText(text: string, ref = new Date()): ParsedDoc {
  const { kind, bank } = detect(text);
  const lines: ParsedLine[] = [];
  const skipped: string[] = [];
  const reNum = new RegExp(String.raw`^\s*${DATE_NUM}\s+(.+?)\s+(${AMOUNT})\s*$`, 'i');
  const reTxt = new RegExp(String.raw`^\s*${DATE_TXT}\s+(.+?)\s+(${AMOUNT})\s*$`, 'i');

  const dueM = text.match(/vencimento[^\d\n]{0,30}(\d{2})[\/.](\d{2})[\/.](\d{2,4})/i);
  const dueDate = dueM ? resolveDate(+dueM[1], +dueM[2], +dueM[3], ref) : undefined;
  const refDate = dueDate ? new Date(+dueDate.slice(0, 4), +dueDate.slice(5, 7) - 1, 28) : ref;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    let date: string | null = null, desc = '', amt: string | null = null;
    let m = line.match(reNum);
    if (m) { date = resolveDate(+m[1], +m[2], m[3] ? +m[3] : undefined, refDate); desc = m[4]; amt = m[5]; }
    else if ((m = line.match(reTxt))) { date = resolveDate(+m[1], MONTHS[m[2].toLowerCase()], m[3] ? +m[3] : undefined, refDate); desc = m[4]; amt = m[5]; }
    if (!date || !amt) continue;
    const value = toCents(amt);
    if (value == null) { skipped.push(line); continue; }
    if (/^saldo|saldo (anterior|do dia|final|total|em c\/c)|^s a l d o/i.test(normalizeDesc(desc))) continue;
    if (/^(total|subtotal)\b/i.test(desc)) continue;

    let description = desc.trim();
    let installment: ParsedLine['installment'];
    const inst = description.match(/\b(\d{1,2})\s?\/\s?(\d{1,2})\b\s*$/) ?? description.match(/\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\b/i);
    if (kind === 'fatura' && inst && +inst[1] >= 1 && +inst[1] <= +inst[2] && +inst[2] > 1) {
      installment = { n: +inst[1], of: +inst[2] };
    }
    // fatura: compra é positiva (vem sem sinal); estorno/pagamento vem com "-"
    // extrato: saída é negativa
    let amount = value;
    if (kind === 'fatura') {
      if (/pagamento (efetuado|recebido)|pagto|pagamento fatura/i.test(description)) continue;
    } else if (value > 0 && /\b(d|debito)\b$/i.test(amt)) amount = -value;

    lines.push({ date, description, amount, installment });
  }

  const doc: ParsedDoc = { kind, bank, lines, skipped, dueDate };
  if (kind === 'fatura') {
    doc.total = findAmount(text, /total (?:desta|da) fatura[^\d\n-]{0,20}(-?\s?(?:R\$\s*)?[\d.]+,\d{2})/i)
      ?? findAmount(text, /valor (?:total|da fatura)[^\d\n-]{0,20}(-?\s?(?:R\$\s*)?[\d.]+,\d{2})/i);
  } else {
    const saldos = [...text.matchAll(/saldo[^\n\d-]{0,40}(-?\s?(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}\s?-?)/gi)].map((x) => toCents(x[1])).filter((x): x is number => x != null);
    if (saldos.length) {
      doc.initialBalance = saldos[0];
      doc.finalBalance = saldos[saldos.length - 1];
    }
  }
  return doc;
}

/** Soma dos itens confere com o total do documento? */
export function checkTotals(doc: ParsedDoc): { ok: boolean; expected?: Cents; got: Cents; diff?: Cents } {
  const got = doc.lines.reduce((a, l) => a + l.amount, 0);
  if (doc.kind === 'fatura') {
    if (doc.total == null) return { ok: false, got };
    return { ok: Math.abs(doc.total - got) <= 1, expected: doc.total, got, diff: doc.total - got };
  }
  if (doc.initialBalance == null || doc.finalBalance == null) return { ok: false, got };
  const expected = doc.finalBalance - doc.initialBalance;
  return { ok: Math.abs(expected - got) <= 1, expected, got, diff: expected - got };
}

/** Chaves para não duplicar: data + valor + descrição normalizada + ordem de repetição no mesmo dia. */
export function dedupKeys(lines: { date: string; amount: Cents; description: string }[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = `${l.date}|${l.amount}|${normalizeDesc(l.description).replace(/\s/g, '')}`;
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    return `${base}#${k}`;
  });
}
