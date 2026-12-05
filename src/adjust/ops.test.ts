import { describe, expect, it } from 'vitest';
import { applyOps, parseAdjustFile, preview } from './ops';
import { emptyData, type Data } from '../model/types';

function data(): Data {
  const d = emptyData();
  d.recurring.push({ id: 'r1', name: 'Internet Teste', type: 'saida', amount: 10000, day: 10, from: '2026-01', overrides: {} });
  d.debts.push({ id: 'd1', name: 'Entrada Construtora', group: 'casa', day: 30, payments: { '2026-12': 100000, '2027-01': 100000 } });
  d.accounts.push({ id: 'a1', name: 'Conta Teste', group: 'corrente', balance: 5000, updatedAt: '2026-01-01T00:00:00Z' });
  d.txns.push({ id: 't1', accountId: 'a1', date: '2026-11-03', description: 'PET SHOP FICTICIO', amount: -19990, key: 'k1' });
  d.bills.push({ id: 'b1', cardId: 'c', dueMonth: '2026-12', status: 'fechada', total: 5000, importedAt: '', items: [{ date: '2026-11-10', description: 'Pet Shop Ficticio', amount: 5000 }] });
  return d;
}
const file = (ops: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ bankoid: 'ajustes', version: 1, id: 'teste-1', ops, ...extra });

describe('ajustes sugeridos', () => {
  it('aceita um arquivo válido e aplica tudo', () => {
    const r = parseAdjustFile(file([
      { op: 'recurring.add', name: 'Pessoa Teste', type: 'saida', amount: 25000, day: 4, from: '2026-12', until: '2027-01', note: 'PIX mensal' },
      { op: 'recurring.add', name: 'Ração', type: 'saida', amount: 10000, day: 15, from: '2026-12' },
      { op: 'debt.update', target: { name: 'entrada construtora' }, fill: { from: '2026-12', to: '2028-04', amount: 134035 } },
      { op: 'recurring.update', target: { id: 'r1' }, set: { amount: 12000 }, overrides: { '2027-02': 0 } },
      { op: 'account.setBalance', target: { name: 'Conta Teste' }, balance: -1234, date: '2026-12-05' },
      { op: 'entry.mark', match: { description: 'pet shop' }, oneOff: true },
    ]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = data();
    for (const op of r.file.ops) expect(preview(d, op).error).toBeUndefined();
    const debtPrev = preview(d, r.file.ops[2]);
    expect(debtPrev.lines.map((l) => l.label)).toEqual(['dez/26–jan/27 · 2x', 'fev/27–abr/28 · 15x']);
    expect(applyOps(d, r.file.ops)).toBe(6);
    const p = d.recurring.find((x) => x.name === 'Pessoa Teste')!;
    expect([p.amount, p.day, p.from, p.until]).toEqual([25000, 4, '2026-12', '2027-01']);
    expect(d.recurring.find((x) => x.name === 'Ração')!.until).toBeUndefined();
    expect(Object.keys(d.debts[0].payments).length).toBe(17);
    expect(d.debts[0].payments['2028-04']).toBe(134035);
    expect(d.recurring[0].amount).toBe(12000);
    expect(d.recurring[0].overrides['2027-02']).toBe(0);
    expect(d.accounts[0].balance).toBe(-1234);
    expect(d.txns[0].oneOff).toBe(true);
    expect(d.bills[0].items[0].oneOff).toBe(true);
  });

  it('recusa arquivos fora do formato', () => {
    expect(parseAdjustFile('isso não é json').ok).toBe(false);
    expect(parseAdjustFile(JSON.stringify({ bankoid: 'outro', version: 1, id: 'x', ops: [{}] })).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'recurring.add', name: 'X', type: 'saida', amount: 1340.35, day: 4, from: '2026-12' }])).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'recurring.add', name: 'X', type: 'saida', amount: 100, day: 4, from: '2026-13' }])).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'recurring.add', name: 'X', type: 'saida', amount: 100, day: 4, from: '2026-12', script: 'x' }])).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'eval', code: 'alert(1)' }])).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'recurring.add', name: 'X', type: 'saida', amount: 100, day: 4, from: '2027-02', until: '2027-01' }])).ok).toBe(false);
    expect(parseAdjustFile(file([], {})).ok).toBe(false);
    expect(parseAdjustFile(file([{ op: 'recurring.update', target: { id: 'r1' } }])).ok).toBe(false);
  });

  it('não aplica item cujo alvo não existe ou é ambíguo', () => {
    const d = data();
    d.recurring.push({ ...d.recurring[0], id: 'r2' });
    const r = parseAdjustFile(file([
      { op: 'recurring.update', target: { name: 'Internet Teste' }, set: { amount: 1 } },
      { op: 'debt.update', target: { name: 'Nao Existe' }, payments: { '2027-01': 1 } },
      { op: 'entry.mark', match: { description: 'nada parecido' }, oneOff: true },
    ]));
    if (!r.ok) throw new Error(r.error);
    expect(preview(d, r.file.ops[0]).error).toMatch(/mais de um/);
    expect(preview(d, r.file.ops[1]).error).toMatch(/não achei/);
    expect(preview(d, r.file.ops[2]).error).toMatch(/nenhum/);
    expect(applyOps(d, r.file.ops)).toBe(0);
    expect(d.recurring[0].amount).toBe(10000);
  });

  it('limpa caracteres de controle dos textos', () => {
    const r = parseAdjustFile(file([{ op: 'recurring.add', name: 'A‮B\u0007C', type: 'entrada', amount: 1, day: 1, from: '2026-12' }]));
    expect(r.ok && r.file.ops[0].op === 'recurring.add' && r.file.ops[0].name).toBe('ABC');
  });
});
