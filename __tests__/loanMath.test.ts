import {
  addDays,
  addMonths,
  compoundToMonthly,
  generateDueDates,
  loanFieldsFromSimulation,
  pricePayment,
  simulateLoan,
  solvePriceRate,
  splitCents,
  validateSimulationInput,
  type SimulationInput,
} from '../src/lib/loanMath';

const sumCents = (xs: number[]) => xs.reduce((a, b) => a + Math.round(b * 100), 0);
const base = { principal: 1000, installments: 10, firstDueDate: '2026-01-10', periodicity: 'monthly' as const };

describe('valor total a receber', () => {
  it('R$ 1.000 → R$ 1.500 em 10x mensais', () => {
    const s = simulateLoan({ ...base, mode: 'total', totalToReceive: 1500 });
    expect(s.rows.map((r) => r.amount)).toEqual(Array(10).fill(150));
    expect(s.total).toBe(1500);
    expect(s.profit).toBe(500);
    expect(s.installmentAmount).toBe(150);
    expect(s.simpleRate.perPeriod).toBeCloseTo(5, 10);
    expect(s.simpleRate.monthly).toBeCloseTo(5, 10);
    expect(s.compoundRate.perPeriod).toBeGreaterThan(8.1);
    expect(s.compoundRate.perPeriod).toBeLessThan(8.2);
    expect(s.compoundRate.perPeriod).toBeCloseTo(8.1442, 3);
    expect(s.usuryWarning).toBe(true);
    expect(sumCents(s.rows.map((r) => r.principalPart))).toBe(100000);
  });

  it('total igual ao emprestado: taxa zero, sem aviso', () => {
    const s = simulateLoan({ ...base, mode: 'total', totalToReceive: 1000 });
    expect(s.profit).toBe(0);
    expect(s.simpleRate.perPeriod).toBe(0);
    expect(Math.abs(s.compoundRate.perPeriod)).toBeLessThan(1e-9);
    expect(s.usuryWarning).toBe(false);
    expect(loanFieldsFromSimulation(s).interest_type).toBe('none');
  });

  it('total menor que o emprestado: taxa negativa, sem erro', () => {
    const s = simulateLoan({ ...base, mode: 'total', totalToReceive: 900 });
    expect(s.profit).toBe(-100);
    expect(s.simpleRate.perPeriod).toBeCloseTo(-1, 10);
    expect(s.compoundRate.perPeriod).toBeLessThan(0);
    expect(s.compoundRate.perPeriod).toBeGreaterThan(-100);
    expect(s.total).toBe(900);
    const fields = loanFieldsFromSimulation(s);
    expect(fields.monthly_rate).toBe(0);
    expect(fields.interest_type).toBe('none');
    expect(s.rows.every((r) => r.interestPart === 0)).toBe(true);
  });

  it('arredondamento: a soma das parcelas é exatamente o total', () => {
    for (const [total, n] of [
      [1000, 3],
      [2000, 3],
      [1234.57, 7],
      [999.99, 12],
      [100, 600],
    ] as const) {
      const s = simulateLoan({ ...base, installments: n, mode: 'total', totalToReceive: total });
      expect(sumCents(s.rows.map((r) => r.amount))).toBe(Math.round(total * 100));
      expect(s.total).toBe(total);
      // só a última pode diferir
      const first = s.rows[0].amount;
      s.rows.slice(0, -1).forEach((r) => expect(r.amount).toBe(first));
    }
    const s = simulateLoan({ ...base, installments: 3, mode: 'total', totalToReceive: 1000 });
    expect(s.rows.map((r) => r.amount)).toEqual([333.33, 333.33, 333.34]);
  });

  it('total pequeno demais para as parcelas', () => {
    expect(validateSimulationInput({ ...base, installments: 10, mode: 'total', totalToReceive: 0.05 })).toMatch(/pequeno/);
  });
});

describe('informar taxa de juros', () => {
  it('juros simples 5% a.m. em 10x = R$ 1.500', () => {
    const s = simulateLoan({ ...base, mode: 'rate', rateType: 'simple', ratePercent: 5 });
    expect(s.total).toBe(1500);
    expect(s.installmentAmount).toBe(150);
    expect(s.rows[0].interestPart).toBe(50);
    expect(s.rows[0].principalPart).toBe(100);
    expect(s.simpleRate.monthly).toBe(5);
  });

  it('Price com taxa equivalente reproduz parcelas de ≈ R$ 150', () => {
    const i = solvePriceRate(1000, 150, 10);
    expect(pricePayment(1000, i, 10)).toBeCloseTo(150, 8);
    const s = simulateLoan({ ...base, mode: 'rate', rateType: 'compound', ratePercent: 8.1442 });
    expect(Math.abs(s.total - 1500)).toBeLessThan(0.1);
    s.rows.slice(0, -1).forEach((r) => expect(r.amount).toBe(150));
  });

  it('Price 2% a.m. em 12x: parcela R$ 94,56, saldo zerado', () => {
    const s = simulateLoan({ ...base, installments: 12, mode: 'rate', rateType: 'compound', ratePercent: 2 });
    expect(s.rows[0].amount).toBe(94.56);
    expect(s.rows[0].interestPart).toBe(20);
    expect(sumCents(s.rows.map((r) => r.principalPart))).toBe(100000);
    expect(sumCents(s.rows.map((r) => r.amount))).toBe(Math.round(s.total * 100));
    expect(s.compoundRate.perPeriod).toBe(2);
  });

  it('taxa zero: parcela = P/n (simples e Price)', () => {
    for (const rateType of ['simple', 'compound'] as const) {
      const s = simulateLoan({ ...base, installments: 3, mode: 'rate', rateType, ratePercent: 0 });
      expect(s.rows.map((r) => r.amount)).toEqual([333.33, 333.33, 333.34]);
      expect(s.total).toBe(1000);
      expect(s.profit).toBe(0);
      expect(s.usuryWarning).toBe(false);
      expect(loanFieldsFromSimulation(s).interest_type).toBe('none');
    }
    expect(pricePayment(1200, 0, 12)).toBe(100);
  });

  it('aviso de usura acima de 1% a.m. (não bloqueante)', () => {
    expect(simulateLoan({ ...base, mode: 'rate', rateType: 'simple', ratePercent: 1 }).usuryWarning).toBe(false);
    expect(simulateLoan({ ...base, mode: 'rate', rateType: 'simple', ratePercent: 1.01 }).usuryWarning).toBe(true);
    // 0,5% por semana ≈ 2,14% a.m.
    const w = simulateLoan({ ...base, periodicity: 'weekly', mode: 'rate', rateType: 'simple', ratePercent: 0.5 });
    expect(w.referenceMonthlyRate).toBeCloseTo((0.5 * 30) / 7, 6);
    expect(w.usuryWarning).toBe(true);
  });

  it('taxa mensal equivalente para outras periodicidades', () => {
    const q = simulateLoan({ ...base, periodicity: 'biweekly', mode: 'rate', rateType: 'compound', ratePercent: 1 });
    expect(q.compoundRate.monthly).toBeCloseTo(2.01, 10);
    const d = simulateLoan({ ...base, periodicity: 'daily', mode: 'rate', rateType: 'simple', ratePercent: 0.1 });
    expect(d.simpleRate.monthly).toBeCloseTo(3, 10);
    expect(compoundToMonthly(0, 'daily')).toBe(0);
  });

  it('grava os parâmetros da simulação', () => {
    const s = simulateLoan({ ...base, mode: 'rate', rateType: 'compound', ratePercent: 3 });
    expect(loanFieldsFromSimulation(s)).toMatchObject({
      calc_mode: 'rate',
      rate_type: 'compound',
      period_rate: 3,
      desired_total: null,
      periodicity: 'monthly',
      interest_type: 'compound',
      monthly_rate: 3,
      installments_count: 10,
      total_amount: s.total,
    });
    const t = simulateLoan({ ...base, mode: 'total', totalToReceive: 1500 });
    expect(loanFieldsFromSimulation(t)).toMatchObject({ calc_mode: 'total', rate_type: null, period_rate: null, desired_total: 1500, monthly_rate: 5 });
  });

  it('valida entradas', () => {
    const ok: SimulationInput = { ...base, mode: 'rate', rateType: 'simple', ratePercent: 1 };
    expect(validateSimulationInput(ok)).toBeNull();
    expect(validateSimulationInput({ ...ok, principal: 0 })).toMatch(/valor/);
    expect(validateSimulationInput({ ...ok, installments: 0 })).toMatch(/parcelas/);
    expect(validateSimulationInput({ ...ok, ratePercent: NaN })).toMatch(/taxa/i);
    expect(validateSimulationInput({ ...ok, firstDueDate: '10/01/2026' })).toMatch(/Data/);
    expect(() => simulateLoan({ ...ok, installments: 1.5 })).toThrow();
  });
});

describe('solvePriceRate', () => {
  it('parcela única: i = T/P − 1', () => {
    expect(solvePriceRate(1000, 1100, 1)).toBeCloseTo(0.1, 10);
    expect(solvePriceRate(1000, 900, 1)).toBeCloseTo(-0.1, 10);
  });
  it('taxas altas convergem', () => {
    const i = solvePriceRate(100, 90, 12);
    expect(pricePayment(100, i, 12)).toBeCloseTo(90, 6);
  });
});

describe('datas de vencimento', () => {
  it('mensal: fim de mês seguro e ano bissexto', () => {
    expect(generateDueDates('2026-01-31', 4, 'monthly')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(generateDueDates('2028-01-31', 2, 'monthly')).toEqual(['2028-01-31', '2028-02-29']);
    expect(generateDueDates('2026-11-30', 3, 'monthly')).toEqual(['2026-11-30', '2026-12-30', '2027-01-30']);
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('quinzenal, semanal e diária', () => {
    expect(generateDueDates('2026-02-20', 3, 'biweekly')).toEqual(['2026-02-20', '2026-03-07', '2026-03-22']);
    expect(generateDueDates('2026-12-28', 2, 'weekly')).toEqual(['2026-12-28', '2027-01-04']);
    expect(generateDueDates('2028-02-28', 3, 'daily')).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('parcelas recebem as datas', () => {
    const s = simulateLoan({ ...base, installments: 3, periodicity: 'weekly', mode: 'total', totalToReceive: 300 });
    expect(s.rows.map((r) => r.dueDate)).toEqual(['2026-01-10', '2026-01-17', '2026-01-24']);
  });
});

describe('splitCents', () => {
  it('última parcela absorve a diferença', () => {
    expect(splitCents(20000, 3)).toEqual([6667, 6667, 6666]);
    expect(splitCents(5, 1)).toEqual([5]);
  });
});

describe('splitCents com muitas parcelas', () => {
  it('nunca gera parcela final negativa', () => {
    const parts = splitCents(900, 600); // R$ 9,00 em 600x
    expect(parts.reduce((a, b) => a + b, 0)).toBe(900);
    expect(Math.min(...parts)).toBeGreaterThan(0);
  });
});
