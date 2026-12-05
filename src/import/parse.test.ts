import { describe, expect, it } from 'vitest';
import { checkTotals, dedupKeys, parseText } from './parse';

// Textos SINTÉTICOS (inventados) — nunca usar dados reais em testes.
const BILL = `Itaú Cartões
Fatura do cartão
Vencimento 12/12/2026
Lançamentos atuais
02/11 LOJA EXEMPLO 03/10 150,00
05/11 IFOOD *RESTAURANTE 45,90
07/11 NETFLIX.COM 55,90
08/11 ESTORNO LOJA -20,00
09/11 PAGAMENTO EFETUADO -900,00
Total desta fatura R$ 231,80`;

const STATEMENT = `Itaú Unibanco extrato conta corrente
data lançamento valor
01/11/2026 SALDO ANTERIOR 1.000,00
03/11/2026 PIX RECEBIDO FULANO 500,00
04/11/2026 PIX ENVIADO PADARIA -32,50
04/11/2026 PIX ENVIADO PADARIA -32,50
10/11/2026 PAGAMENTO FATURA CARTAO -900,00
30/11/2026 SALDO DO DIA 535,00`;

describe('parseText', () => {
  it('reads a card bill', () => {
    const d = parseText(BILL, new Date(2026, 11, 5));
    expect(d.kind).toBe('fatura');
    expect(d.bank).toBe('itau');
    expect(d.dueDate).toBe('2026-12-12');
    expect(d.lines).toHaveLength(4);
    expect(d.lines[0]).toMatchObject({ date: '2026-11-02', amount: 15000, installment: { n: 3, of: 10 } });
    expect(d.lines[3].amount).toBe(-2000);
    expect(checkTotals(d).ok).toBe(true);
  });
  it('reads a statement and checks balance', () => {
    const d = parseText(STATEMENT, new Date(2026, 11, 5));
    expect(d.kind).toBe('extrato');
    expect(d.lines).toHaveLength(4);
    expect(d.initialBalance).toBe(100000);
    expect(d.finalBalance).toBe(53500);
    expect(checkTotals(d).ok).toBe(true);
  });
  it('reads OCR-like dates with month names', () => {
    const d = parseText('Fatura aberta itau\n12 nov UBER TRIP R$ 23,40\n13 de nov 99FOOD R$ 31,00', new Date(2026, 11, 5));
    expect(d.lines.map((l) => l.date)).toEqual(['2026-11-12', '2026-11-13']);
    expect(d.lines[1].amount).toBe(3100);
  });
  it('year rollover: december purchase on a january bill', () => {
    const d = parseText('Fatura itau\nVencimento 12/01/2027\n20/12 LOJA 10,00\nTotal desta fatura 10,00', new Date(2027, 0, 5));
    expect(d.lines[0].date).toBe('2026-12-20');
  });
});

describe('dedupKeys', () => {
  it('keeps two identical purchases on the same day distinct but stable', () => {
    const d = parseText(STATEMENT, new Date(2026, 11, 5));
    const k = dedupKeys(d.lines);
    expect(new Set(k).size).toBe(4);
    expect(dedupKeys(d.lines)).toEqual(k);
  });
});
