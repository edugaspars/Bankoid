import type { Cents } from '../lib/money';
import type { Month } from '../lib/month';
import { excelDate, type Cell, type Sheet } from './xlsx';

export interface ScheduleGroup { name: string; day: number; payments: Record<Month, Cents>; count: number; days?: number[] }
export interface ParsedSchedule { groups: ScheduleGroup[]; skipped: { name: string; count: number }[]; valueColumn: string }

const norm = (s: Cell) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Planilha de pagamentos (ex.: financiamento): procura uma aba com colunas Data, Para quem e Valor.
 * Agrupa por "Para quem" e cria um valor por mês. Linhas de cartão de crédito são ignoradas
 * porque já entram pela fatura (não duplicar).
 */
export function parseSchedule(sheets: Sheet[], prefer: 'estimado' | 'documentos' = 'estimado'): ParsedSchedule | null {
  // primeiro as abas que têm a coluna "Para quem"; depois qualquer uma
  const hasWho = (sh: Sheet) => sh.rows.some((r) => r.some((c) => /para quem|credor/.test(norm(c))));
  for (const sh of [...sheets.filter(hasWho), ...sheets.filter((x) => !hasWho(x))]) {
    const h = sh.rows.findIndex((r) => r.some((c) => norm(c) === 'data') && r.some((c) => /valor/.test(norm(c))));
    if (h < 0) continue;
    const hdr = sh.rows[h].map(norm);
    const cDate = hdr.findIndex((c) => c === 'data' || c === 'vencimento');
    const cWho = hdr.findIndex((c) => /para quem|credor|banco|empresa/.test(c));
    const cEst = hdr.findIndex((c) => /valor.*estimad/.test(c));
    const cDoc = hdr.findIndex((c) => /valor.*document/.test(c));
    const cAny = hdr.findIndex((c) => /^valor/.test(c));
    const cVal = prefer === 'estimado' ? (cEst >= 0 ? cEst : cDoc >= 0 ? cDoc : cAny) : (cDoc >= 0 ? cDoc : cEst >= 0 ? cEst : cAny);
    if (cDate < 0 || cVal < 0) continue;
    const groups = new Map<string, ScheduleGroup>();
    const skipped = new Map<string, number>();
    for (const r of sh.rows.slice(h + 1)) {
      const dv = r[cDate];
      const v = r[cVal];
      if (typeof dv !== 'number' || typeof v !== 'number' || v <= 0) continue;
      const date = excelDate(dv);
      const who = cWho >= 0 ? String(r[cWho] ?? 'Pagamento').trim() : 'Pagamento';
      if (/cart[aã]o/i.test(who)) { skipped.set(who, (skipped.get(who) ?? 0) + 1); continue; }
      const g = groups.get(who) ?? { name: who, day: +date.slice(8, 10), payments: {}, count: 0 };
      const m = date.slice(0, 7);
      g.payments[m] = (g.payments[m] ?? 0) + Math.round(v * 100);
      g.count++;
      (g.days ??= []).push(+date.slice(8, 10));
      groups.set(who, g);
    }
    for (const g of groups.values()) {
      const freq = new Map<number, number>();
      for (const d of g.days ?? []) freq.set(d, (freq.get(d) ?? 0) + 1);
      g.day = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0] ?? g.day;
      delete g.days;
    }
    if (groups.size) return { groups: [...groups.values()], skipped: [...skipped].map(([name, count]) => ({ name, count })), valueColumn: String(sh.rows[h][cVal]) };
  }
  return null;
}
