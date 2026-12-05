import { describe, expect, it } from 'vitest';
import { parseQuick } from './quick';

describe('parseQuick', () => {
  const t = new Date(2026, 11, 5);
  it('reads simple lines', () => {
    const r = parseQuick('250 mercado\nR$ 45,90 ifood ontem', t);
    expect(r).toMatchObject([
      { amount: 25000, description: 'Mercado', date: '2026-12-05' },
      { amount: 4590, description: 'Ifood', date: '2026-12-04' },
    ]);
  });
  it('reads notification summaries', () => {
    const r = parseQuick('Compra aprovada no cartão final 1234 de R$ 1.045,90 em LOJA EXEMPLO', t);
    expect(r[0]).toMatchObject({ amount: 104590, description: 'LOJA EXEMPLO', hint: 'cartao' });
  });
});
