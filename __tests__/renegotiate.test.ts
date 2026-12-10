import { keptCount, openBalance, paidTotal, payoffSummary, planRenegotiation, renegotiationSummary } from '../src/lib/renegotiate';

const list = [
  { amount: 250, paid_amount: 250, status: 'paid' as const },
  { amount: 250, paid_amount: 150, status: 'partial' as const },
  { amount: 250, paid_amount: 0, status: 'pending' as const },
  { amount: 250, paid_amount: 0, status: 'pending' as const },
];

const base = { installments: 3, periodicity: 'monthly' as const, firstDueDate: '2027-01-10' };

describe('renegociação', () => {
  it('saldo em aberto, recebido e parcelas mantidas', () => {
    expect(openBalance(list)).toBe(600);
    expect(paidTotal(list)).toBe(400);
    expect(keptCount(list)).toBe(2);
  });

  it('refinancia o saldo sem juros em parcelas iguais', () => {
    const p = planRenegotiation(600, 0, { ...base, mode: 'percent', monthlyRatePercent: 0 });
    expect(p.error).toBeNull();
    expect(p.sim!.rows.map((r) => r.amount)).toEqual([200, 200, 200]);
    expect(p.sim!.total).toBe(600);
  });

  it('aumento soma o valor novo ao saldo antes dos juros', () => {
    const p = planRenegotiation(600, 400, { ...base, installments: 2, mode: 'fixed', monthlyInterest: 50 });
    expect(p.base).toBe(1000);
    expect(p.sim!.total).toBe(1100);
    expect(p.sim!.principal).toBe(1000);
  });

  it('total combinado livre (inclusive com desconto)', () => {
    const p = planRenegotiation(600, 0, { ...base, mode: 'total', total: 500 });
    expect(p.sim!.total).toBe(500);
    expect(p.sim!.rows.reduce((s, r) => s + Math.round(r.amount * 100), 0)).toBe(50000);
  });

  it('sem saldo e sem valor a mais não renegocia', () => {
    expect(planRenegotiation(0, 0, { ...base, mode: 'percent', monthlyRatePercent: 5 }).error).toMatch(/valor a mais/);
    expect(planRenegotiation(100, -1, { ...base, mode: 'percent', monthlyRatePercent: 5 }).error).toMatch(/negativo/);
  });

  it('resumos para o histórico', () => {
    const p = planRenegotiation(600, 0, { ...base, mode: 'percent', monthlyRatePercent: 0 });
    expect(renegotiationSummary(600, 0, p.sim!)).toMatch(/renegociado: 3x mensal/);
    expect(payoffSummary(600, 550)).toMatch(/desconto de R\$\s50,00/);
    expect(payoffSummary(600, 600)).not.toMatch(/desconto/);
  });
});
