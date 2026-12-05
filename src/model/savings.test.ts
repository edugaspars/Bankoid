import { describe, expect, it } from 'vitest';
import { emptyData } from './types';
import { savingsReport } from './savings';
import { categorize } from './categorize';

describe('categorize', () => {
  it('maps common merchants', () => {
    expect(categorize('IFOOD *RESTAURANTE')).toBe('Delivery');
    expect(categorize('99FOOD')).toBe('Delivery');
    expect(categorize('NETFLIX.COM')).toBe('Assinaturas');
    expect(categorize('MERCADOLIVRE*LOJA')).toBe('Compras online');
    expect(categorize('SUPERMERCADO BOM')).toBe('Mercado');
    expect(categorize('UBER *TRIP')).toBe('Transporte');
  });
});

describe('savingsReport', () => {
  it('detects subscriptions and averages categories', () => {
    const d = emptyData();
    const mk = (m: string, items: [string, number][]) => ({
      id: m, cardId: 'c', dueMonth: m, status: 'fechada' as const, total: 0, importedAt: '',
      items: items.map(([description, amount]) => ({ date: m + '-05', description, amount })),
    });
    d.bills = [
      mk('2026-09', [['NETFLIX.COM', 5990], ['IFOOD *A', 10000], ['ACADEMIA XYZ', 9900]]),
      mk('2026-10', [['NETFLIX.COM', 5990], ['IFOOD *B', 20000], ['ACADEMIA XYZ', 9900]]),
      mk('2026-11', [['NETFLIX.COM', 5990], ['99FOOD', 30000], ['ACADEMIA XYZ', 9900]]),
    ];
    const r = savingsReport(d);
    expect(r.subscriptions.map((s) => s.name).sort()).toEqual(['Academia Xyz', 'Netflix']);
    expect(r.subscriptionsMonthly).toBe(5990 + 9900);
    const delivery = r.categories.find((c) => c.category === 'Delivery')!;
    expect(delivery.monthly).toBe(20000);
  });
});
import { niceName } from './names';
describe('niceName', () => {
  it('cleans common descriptions', () => {
    expect(niceName('NETFLIX.COMSAO PAULOBR')).toBe('Netflix');
    expect(niceName('MER CA DOLIVRE*M 07/1 0')).toBe('Mercado Livre');
    expect(niceName('DL *GOOGLE YouTubePremS')).toBe('YouTube Premium');
    expect(niceName('MP*LOJAEXEMPLO')).toBe('Lojaexemplo');
    expect(niceName('PADARIA BOASAO PAULOBR')).toBe('Padaria Boa');
    expect(niceName('KEETA DELIVERY BRAZIL LTDA')).toBe('Keeta');
  });
});

describe('PIX devolvido', () => {
  it('anula a saída do mesmo valor', async () => {
    const { emptyData } = await import('./types');
    const { collectSpends } = await import('./savings');
    const d = emptyData();
    d.accounts.push({ id: 'a', name: 'Conta', group: 'corrente', balance: 0, updatedAt: '' });
    d.txns.push(
      { id: '1', accountId: 'a', date: '2026-10-08', description: 'LOJA PAGAMENTOS LTDA', amount: -50000, key: '1' },
      { id: '2', accountId: 'a', date: '2026-10-09', description: 'LOJA PAGAMENTOS LTDA', memo: 'PIX DEVOLVIDO', amount: 50000, key: '2' },
      { id: '3', accountId: 'a', date: '2026-10-09', description: 'OUTRA LOJA', amount: -50000, key: '3' },
    );
    const s = collectSpends(d).filter((x) => x.source === 'conta');
    expect(s.map((x) => x.ref.kind === 'txn' && x.ref.id)).toEqual(['3']);
  });
});
