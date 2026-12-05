import { parseBRL, type Cents } from '../lib/money';
import { isoDate } from '../lib/month';

export interface QuickEntry { date: string; description: string; amount: Cents; hint: 'cartao' | 'conta' | null }

/**
 * Lê texto livre, uma compra por linha: "250 mercado", "R$ 45,90 iFood ontem",
 * ou resumos de notificação ("Compra aprovada no cartão final 1234 de R$ 45,90 em IFOOD").
 */
export function parseQuick(text: string, today = new Date()): QuickEntry[] {
  const out: QuickEntry[] = [];
  for (const raw of text.split(/\r?\n|;/)) {
    const line = raw.trim();
    if (!line) continue;
    const am = line.match(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/i) ?? line.match(/(?:^|\s)(\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:,\d{1,2})?)(?=\s|$)/);
    if (!am) continue;
    const amount = parseBRL(am[1]);
    if (!amount || amount <= 0) continue;
    let date = isoDate(today);
    const dm = line.match(/\b(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\b/);
    if (dm) {
      const y = dm[3] ? (dm[3].length === 2 ? 2000 + +dm[3] : +dm[3]) : today.getFullYear();
      date = `${y}-${dm[2]}-${dm[1]}`;
    } else if (/\bontem\b/i.test(line)) {
      date = isoDate(new Date(today.getTime() - 864e5));
    }
    const lower = line.toLowerCase();
    const hint = /cart[aã]o|cr[eé]dito|fatura/.test(lower) ? 'cartao' : /\bpix\b|d[eé]bito|boleto|conta corrente/.test(lower) ? 'conta' : null;
    let desc = line.replace(am[0], ' ');
    if (/compra|pix|pagamento|aprovad/i.test(desc)) {
      const all = [...desc.matchAll(/\b(?:em|para|p\/)\s+/gi)];
      const last = all[all.length - 1];
      if (last) desc = desc.slice(last.index! + last[0].length);
    }
    desc = desc
      .replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, ' ')
      .replace(/\b(ontem|hoje|compra aprovada|compra|aprovada|no cart[aã]o|cart[aã]o|cr[eé]dito|d[eé]bito|final \d+|ita[uú]|de|valor|r\$)\b/gi, ' ')
      .replace(/[-–:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    out.push({ date, description: desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : 'Gasto', amount, hint });
  }
  return out;
}
