import { describe, expect, it } from 'vitest';
import { emptyData, type Data } from './types';
import { cardByMonth, project, simulate, statusFixos } from './projection';
import { parseBRL, splitInstallments } from '../lib/money';

function base(): Data {
  const d = emptyData();
  d.accounts = [
    { id: 'a', name: 'Itaú', group: 'corrente', balance: 100000, updatedAt: '' },
    { id: 'r', name: 'Cofrinho', group: 'reserva', balance: 5000000, updatedAt: '' },
  ];
  d.cards = [{ id: 'c', name: 'Itaú cartão', closingDay: 3, dueDay: 10 }];
  d.recurring = [
    { id: 's', name: 'Salário', type: 'entrada', amount: 800000, day: 5, from: '2026-01', overrides: {} },
    { id: 'l', name: 'Luz', type: 'saida', amount: 20000, day: 15, from: '2026-01', overrides: { '2027-01': 30000 } },
  ];
  d.debts = [{ id: 'f', name: 'Financiamento', group: 'casa', day: 20, payments: { '2026-12': 150000, '2027-01': 160000 } }];
  return d;
}

describe('money', () => {
  it('parses brazilian values', () => {
    expect(parseBRL('1.234,56')).toBe(123456);
    expect(parseBRL('-12,30')).toBe(-1230);
    expect(parseBRL('R$ 50')).toBe(5000);
    expect(parseBRL('12,30-')).toBe(-1230);
    expect(parseBRL('1234.5')).toBe(123450);
    expect(parseBRL('abc')).toBeNull();
  });
  it('splits installments without losing cents', () => {
    const p = splitInstallments(100000, 3);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100000);
    expect(p).toEqual([33334, 33333, 33333]);
  });
});

describe('cardByMonth', () => {
  it('uses bill totals and projects future installments from latest bill', () => {
    const bills = [{
      id: 'b', cardId: 'c', dueMonth: '2026-12', status: 'fechada' as const, total: 300000, importedAt: '',
      items: [
        { date: '2026-11-01', description: 'Loja 03/05', amount: 10000, installment: { n: 3, of: 5 } },
        { date: '2026-11-02', description: 'Mercado', amount: 50000 },
      ],
    }];
    const m = cardByMonth(bills, ['2026-12', '2027-01', '2027-02', '2027-03']);
    expect(m.get('2026-12')).toBe(300000);
    expect(m.get('2027-01')).toBe(10000);
    expect(m.get('2027-02')).toBe(10000);
    expect(m.get('2027-03')).toBe(0);
  });
});

describe('project', () => {
  it('full month numbers and running balance', () => {
    const d = base();
    const rows = project(d, { today: new Date(2026, 11, 1), months: 2 });
    // dezembro: 8000 - 200 - 1500 = 6300
    expect(rows[0].sobraFixos).toBe(630000);
    expect(rows[0].saldoFixos).toBe(100000 + 630000);
    // janeiro: luz 300 (override), financiamento 1600
    expect(rows[1].sobraFixos).toBe(800000 - 30000 - 160000);
    expect(rows[1].saldoFixos).toBe(730000 + 610000);
  });
  it('current month only counts what is still pending', () => {
    const d = base();
    // dia 16: salário (5) e luz (15) já passaram; só financiamento (20) falta
    const rows = project(d, { today: new Date(2026, 11, 16), months: 1 });
    expect(rows[0].saldoFixos).toBe(100000 - 150000);
    expect(rows[0].sobraFixos).toBe(630000);
  });
  it('money set aside for bills counts, reserve does not', () => {
    const d = base();
    d.accounts.push({ id: 'k', name: 'Cofrinho fatura', group: 'contas', balance: 50000, updatedAt: '' });
    const rows = project(d, { today: new Date(2026, 11, 1), months: 1 });
    expect(rows[0].saldoFixos).toBe(780000);
  });
  it('reserve never enters the projection', () => {
    const d = base();
    d.accounts[1].balance = 999999999;
    const rows = project(d, { today: new Date(2026, 11, 1), months: 1 });
    expect(rows[0].saldoFixos).toBe(730000);
  });
  it('status only alarms when fixed bills do not close', () => {
    const d = base();
    d.txns = [{ id: 't', accountId: 'a', date: '2026-11-10', description: 'IFOOD', amount: -9000000, key: 't' }];
    const rows = project(d, { today: new Date(2026, 11, 1), months: 2 });
    expect(statusFixos(rows[0])).toBe('ok');
    expect(rows[0].saldoComDiaADia).toBeLessThan(0);
  });
});

describe('simulate', () => {
  it('fits a purchase when balance stays positive', () => {
    const d = base();
    const r = simulate(d, new Date(2026, 11, 1), 200000, 10, '2027-01');
    expect(r.parcela).toBe(20000);
    expect(r.cabeFixos).toBe(true);
  });
  it('does not fit when it breaks fixed bills', () => {
    const d = base();
    d.recurring[0].amount = 0;
    const r = simulate(d, new Date(2026, 11, 1), 200000, 2, '2027-01');
    expect(r.cabeFixos).toBe(false);
  });
});

describe('dia a dia sem duplicar', () => {
  it('ignores bill payment, transfers and fixed bills in the statement', () => {
    const d = base();
    d.txns = [
      { id: '1', accountId: 'a', date: '2026-11-10', description: 'PAGAMENTO FATURA CARTAO', amount: -300000, key: '1' },
      { id: '2', accountId: 'a', date: '2026-11-11', description: 'APLICACAO COFRINHO', amount: -100000, key: '2' },
      { id: '3', accountId: 'a', date: '2026-11-20', description: 'PIX FINANCIAMENTO', amount: -150000, key: '3' },
      { id: '4', accountId: 'a', date: '2026-11-15', description: 'CONTA LUZ', amount: -20000, key: '4' },
      { id: '5', accountId: 'a', date: '2026-11-12', description: 'PADARIA', amount: -5000, key: '5' },
    ];
    const rows = project(d, { today: new Date(2026, 11, 1), months: 2 });
    expect(rows[1].diaADia).toBe(5000);
  });
  it('does not add card average on a month whose closed bill is imported', () => {
    const d = base();
    d.bills = [
      { id: 'b1', cardId: 'c', dueMonth: '2026-11', status: 'fechada', total: 40000, importedAt: '', items: [{ date: '2026-10-10', description: 'LOJA', amount: 40000 }] },
      { id: 'b2', cardId: 'c', dueMonth: '2026-12', status: 'fechada', total: 60000, importedAt: '', items: [{ date: '2026-11-10', description: 'LOJA', amount: 60000 }] },
    ];
    const rows = project(d, { today: new Date(2026, 11, 1), months: 2 });
    expect(rows[0].diaADia).toBe(0); // dezembro já tem fatura
    expect(rows[1].diaADia).toBe(50000); // janeiro: média 400+600
    expect(rows[0].cartao).toBe(60000);
  });
});

import { commit, prepare } from '../import/apply';
describe('saldo pelo extrato mais recente', () => {
  it('older statement imported later does not overwrite balance', () => {
    const d = base();
    const mk = (date: string, fin: number) => ({ kind: 'extrato' as const, bank: 'caixa' as const, skipped: [], lines: [{ date, description: 'X', amount: 100 }], initialBalance: fin - 100, finalBalance: fin, accountBalance: fin });
    const newer = mk('2026-12-01', 5000);
    const older = mk('2026-11-16', 3000);
    commit(d, prepare(d, newer, 'a', 'a'), { accountId: 'a' });
    commit(d, prepare(d, older, 'b', 'a'), { accountId: 'a' });
    expect(d.accounts[0].balance).toBe(5000);
    const d2 = base();
    commit(d2, prepare(d2, older, 'b', 'a'), { accountId: 'a' });
    commit(d2, prepare(d2, newer, 'a', 'a'), { accountId: 'a' });
    expect(d2.accounts[0].balance).toBe(5000);
  });
});

describe('conta fixa renomeada não volta como dia a dia', () => {
  it('matches by amount even before the bill was registered, and by merchant', () => {
    const d = base();
    d.recurring.push({ id: 'z', name: 'Igreja', type: 'saida', amount: 47666, day: 1, from: '2026-12', overrides: {} });
    d.txns = [
      { id: '1', accountId: 'a', date: '2026-09-01', description: 'XYZ', amount: -47613, key: '1' },
      { id: '2', accountId: 'a', date: '2026-10-01', description: 'XYZ', amount: -49186, key: '2' },
      { id: '3', accountId: 'a', date: '2026-11-01', description: 'XYZ', amount: -47666, key: '3' },
      { id: '4', accountId: 'a', date: '2026-11-12', description: 'PADARIA', amount: -3000, key: '4' },
    ];
    const rows = project(d, { today: new Date(2026, 11, 5), months: 2 });
    expect(rows[1].diaADia).toBe(1000);
  });
});

describe('parcelas futuras do cartão', () => {
  it('usa a lista da fatura MAIS RECENTE, não da mais antiga', () => {
    const bill = (dueMonth: string, upcoming: { amount: number; n: number; of: number }[]) => ({
      id: dueMonth, cardId: 'c', dueMonth, status: 'fechada' as const, total: 100000, items: [], importedAt: '',
      upcoming: upcoming.map((u) => ({ date: '2026-01-01', description: 'X', amount: u.amount, installment: { n: u.n, of: u.of } })),
    });
    const old = bill('2026-09', [{ amount: 10000, n: 6, of: 10 }]);
    const recent = bill('2026-12', [{ amount: 10000, n: 9, of: 10 }, { amount: 20000, n: 2, of: 10 }]);
    const m = cardByMonth([recent, old], ['2027-01', '2027-02', '2027-03']);
    expect(m.get('2027-01')).toBe(30000);
    expect(m.get('2027-02')).toBe(30000);
    expect(m.get('2027-03')).toBe(20000);
  });
});

describe('entrada do mês atual já recebida', () => {
  it('usa o salário real perto do dia e não soma o 13º de outra entrada', () => {
    const d: Data = emptyData();
    d.accounts.push({ id: 'a', name: 'Conta', group: 'corrente', balance: 0, updatedAt: '' });
    d.recurring.push(
      { id: 's', name: 'Salário', type: 'entrada', amount: 500000, day: 1, from: '2026-01', overrides: {} },
      { id: 't', name: '13º', type: 'entrada', amount: 300000, day: 18, from: '2026-12', until: '2026-12', overrides: {} },
    );
    d.txns.push(
      { id: '1', accountId: 'a', date: '2026-12-01', description: 'EMPRESA X', memo: 'SALÁRIO', amount: 360000, key: '1' },
      { id: '2', accountId: 'a', date: '2026-12-18', description: 'EMPRESA X', memo: 'SALÁRIO', amount: 250000, key: '2' },
    );
    const [dez] = project(d, { today: new Date('2026-12-20T12:00:00'), months: 1 });
    expect(dez.entradas).toBe(360000 + 300000);
  });
});
