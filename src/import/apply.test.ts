import { describe, expect, it } from 'vitest';
import { emptyData } from '../model/types';
import { commit, prepare, type Prepared } from './apply';

const bill = (): Prepared['doc'] => ({
  kind: 'fatura', bank: 'itau', dueDate: '2026-11-05', total: 30000,
  lines: [
    { date: '2026-10-02', description: 'MERCADO X', amount: 10000 },
    { date: '2026-10-09', description: 'LOJA Y', amount: 20000 },
  ],
} as Prepared['doc']);

describe('importar a mesma fatura duas vezes', () => {
  it('substitui, não soma, e mantém o "pontual"', () => {
    const d = emptyData();
    commit(d, prepare(d, bill(), 'a.pdf', ''), { accountId: '' });
    d.bills[0].items[1].oneOff = true;
    commit(d, prepare(d, bill(), 'a.pdf', ''), { accountId: '' });
    expect(d.bills).toHaveLength(1);
    expect(d.bills[0].items).toHaveLength(2);
    expect(d.bills[0].total).toBe(30000);
    expect(d.bills[0].items[1].oneOff).toBe(true);
  });
  it('extrato repetido não duplica lançamentos', () => {
    const d = emptyData();
    const doc = { kind: 'extrato', bank: 'itau', lines: [{ date: '2026-10-02', description: 'PIX A', amount: -5000 }] } as Prepared['doc'];
    commit(d, prepare(d, doc, 'e.pdf', 'acc'), { accountId: 'acc' });
    const p = prepare(d, doc, 'e.pdf', 'acc');
    expect(p.newTxns).toHaveLength(0);
    commit(d, p, { accountId: 'acc' });
    expect(d.txns).toHaveLength(1);
  });
});
