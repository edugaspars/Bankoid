/** Valores sempre em centavos (inteiro) para evitar erro de arredondamento. */
export type Cents = number;

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function brl(c: Cents): string {
  return fmt.format(c / 100);
}

/** Igual a brl, mas sempre com sinal (+/−) */
export function brlSigned(c: Cents): string {
  const s = fmt.format(Math.abs(c) / 100);
  return c < 0 ? `− ${s}` : `+ ${s}`;
}

/**
 * Lê um valor escrito em formato brasileiro ("1.234,56", "-12,30", "R$ 50", "1234.5").
 * Retorna centavos ou null se não der para entender.
 */
export function parseBRL(input: string): Cents | null {
  let s = input.trim().replace(/\s/g, '').replace(/^R\$/i, '').replace(/R\$/i, '');
  if (!s) return null;
  let neg = false;
  if (s.startsWith('-') || s.startsWith('−')) { neg = true; s = s.slice(1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/^R\$/i, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string, decPart = '';
  if (lastComma > -1 && lastComma > lastDot) {
    intPart = s.slice(0, lastComma).replace(/\./g, '');
    decPart = s.slice(lastComma + 1);
  } else if (lastDot > -1 && lastComma === -1 && s.length - lastDot - 1 <= 2 && (s.match(/\./g) || []).length === 1) {
    intPart = s.slice(0, lastDot);
    decPart = s.slice(lastDot + 1);
  } else {
    intPart = s.replace(/[.,]/g, '');
  }
  if (decPart.length > 2) return null;
  decPart = (decPart + '00').slice(0, 2);
  if (!/^\d*$/.test(intPart) || !/^\d{2}$/.test(decPart)) return null;
  const v = Number(intPart || '0') * 100 + Number(decPart);
  return neg ? -v : v;
}

/** Divide um total em N parcelas inteiras em centavos (sobra de centavos vai na primeira, como os bancos fazem). */
export function splitInstallments(total: Cents, n: number): Cents[] {
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + rest : base));
}
