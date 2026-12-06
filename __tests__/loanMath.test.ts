import {
  addMonths,
  computeTotal,
  generateDueDates,
  loanFieldsFromSimulation,
  monthlyToPeriodRate,
  monthsOf,
  periodToMonthlyRate,
  pricePayment,
  simulateLoan,
  solvePriceRate,
  splitCents,
  trySimulate,
  validateSimulationInput,
  type SimulationInput,
} from '../src/lib/loanMath';

const base: SimulationInput = {
  principal: 1000,
  installments: 10,
  periodicity: 'monthly',
  firstDueDate: '2027-01-10',
  mode: 'percent',
  monthlyRatePercent: 5,
  rateType: 'simple',
};

const sum = (xs: { amount: number }[]) => Math.round(xs.reduce((s, r) => s + r.amount * 100, 0)) / 100;

describe('% ao mês — juros simples', () => {
  it('R$ 1.000 em 10x a 5% a.m. = 10x de R$ 150,00', () => {
    const sim = simulateLoan(base);
    expect(sim.total).toBe(1500);
    expect(sim.profit).toBe(500);
    expect(sim.installmentAmount).toBe(150);
    expect(sim.rows).toHaveLength(10);
    expect(sim.rows.every((r) => r.amount === 150)).toBe(true);
    expect(sim.interestPerMonth).toBe(50);
    expect(sim.simpleMonthlyRate).toBeCloseTo(5, 10);
    expect(sim.rows[9].balance).toBe(0);
    expect(sim.rows[0].balance).toBe(1350);
    expect(sim.usuryWarning).toBe(true);
  });

  it('taxa composta equivalente de 10x R$ 150 sobre R$ 1.000 ≈ 8,14% a.m.', () => {
    const sim = simulateLoan(base);
    expect(sim.compoundMonthlyRate).toBeCloseTo(8.14, 2);
    expect(solvePriceRate(1000, 150, 10) * 100).toBeCloseTo(8.144, 3);
  });

  it('usa meses = n · dias / 30 nas outras periodicidades', () => {
    expect(monthsOf(10, 'monthly')).toBe(10);
    expect(monthsOf(10, 'biweekly')).toBe(5);
    expect(monthsOf(30, 'daily')).toBe(1);
    expect(monthsOf(30, 'weekly')).toBe(7);
    // quinzenal: 10 parcelas = 5 meses → 1000 · (1 + 0,05·5) = 1250
    const q = simulateLoan({ ...base, periodicity: 'biweekly' });
    expect(q.total).toBe(1250);
    expect(q.installmentAmount).toBe(125);
    expect(q.simpleMonthlyRate).toBeCloseTo(5, 10);
    // diário: 30 parcelas = 1 mês → 1050
    const d = simulateLoan({ ...base, periodicity: 'daily', installments: 30 });
    expect(d.total).toBe(1050);
    expect(d.installmentAmount).toBe(35);
  });

  it('sem juros: total = emprestado, sem aviso', () => {
    const sim = simulateLoan({ ...base, monthlyRatePercent: 0 });
    expect(sim.total).toBe(1000);
    expect(sim.profit).toBe(0);
    expect(sim.usuryWarning).toBe(false);
    expect(sim.compoundMonthlyRate).toBeCloseTo(0, 8);
  });

  it('não avisa com 1% a.m. exatos, avisa acima', () => {
    expect(simulateLoan({ ...base, monthlyRatePercent: 1 }).usuryWarning).toBe(false);
    expect(simulateLoan({ ...base, monthlyRatePercent: 1.01 }).usuryWarning).toBe(true);
  });
});

describe('% ao mês — compostos (Tabela Price)', () => {
  it('mensal: parcela Price de R$ 1.000 em 10x a 5% a.m.', () => {
    const sim = simulateLoan({ ...base, rateType: 'compound' });
    const pmt = pricePayment(1000, 0.05, 10); // 129,5045...
    expect(sim.installmentAmount).toBe(Math.floor(pmt * 100) / 100); // 129,50
    expect(sim.total).toBe(Math.round(pmt * 10 * 100) / 100); // 1295,05
    expect(sum(sim.rows)).toBe(sim.total);
    expect(sim.rows[9].amount).toBe(129.55);
    expect(sim.compoundMonthlyRate).toBeCloseTo(5, 2);
    expect(sim.simpleMonthlyRate).toBeCloseTo(2.9505, 4);
  });

  it('semanal: taxa por período (1+r)^(7/30) − 1', () => {
    const i = monthlyToPeriodRate(0.05, 'weekly');
    expect(i).toBeCloseTo(Math.pow(1.05, 7 / 30) - 1, 12);
    expect(periodToMonthlyRate(i, 'weekly')).toBeCloseTo(0.05, 12);
    const sim = simulateLoan({ ...base, rateType: 'compound', periodicity: 'weekly', installments: 8 });
    expect(sim.total).toBeCloseTo(pricePayment(1000, i, 8) * 8, 2);
    expect(sim.compoundMonthlyRate).toBeCloseTo(5, 1);
  });
});

describe('R$ por mês', () => {
  it('total = P + J · meses', () => {
    const sim = simulateLoan({ ...base, mode: 'fixed', monthlyInterest: 50 });
    expect(sim.total).toBe(1500);
    expect(sim.installmentAmount).toBe(150);
    expect(sim.interestPerMonth).toBe(50);
    expect(sim.simpleMonthlyRate).toBeCloseTo(5, 10);
  });

  it('semanal: 8 semanas = 56/30 meses', () => {
    const sim = simulateLoan({ ...base, mode: 'fixed', monthlyInterest: 30, periodicity: 'weekly', installments: 8 });
    expect(computeTotal(sim.input)).toBeCloseTo(1000 + 30 * (56 / 30), 10);
    expect(sim.total).toBe(1056);
    expect(sim.installmentAmount).toBe(132);
  });

  it('grava os campos do modo fixo', () => {
    const f = loanFieldsFromSimulation(simulateLoan({ ...base, mode: 'fixed', monthlyInterest: 50 }));
    expect(f.calc_mode).toBe('fixed');
    expect(f.monthly_interest_amount).toBe(50);
    expect(f.period_rate).toBeNull();
    expect(f.interest_type).toBe('simple');
    expect(f.monthly_rate).toBe(5);
  });
});

describe('Total a receber', () => {
  it('usa o total informado e calcula as taxas equivalentes', () => {
    const sim = simulateLoan({ ...base, mode: 'total', total: 1500 });
    expect(sim.total).toBe(1500);
    expect(sim.simpleMonthlyRate).toBeCloseTo(5, 10);
    expect(sim.compoundMonthlyRate).toBeCloseTo(8.14, 2);
  });

  it('total menor que o emprestado: taxa negativa, sem aviso', () => {
    const sim = simulateLoan({ ...base, mode: 'total', total: 900 });
    expect(sim.profit).toBe(-100);
    expect(sim.simpleMonthlyRate).toBeLessThan(0);
    expect(sim.compoundMonthlyRate).toBeLessThan(0);
    expect(sim.usuryWarning).toBe(false);
    expect(loanFieldsFromSimulation(sim).interest_type).toBe('none');
  });
});

describe('arredondamento', () => {
  it('parcelas iguais arredondadas para baixo; a última absorve a diferença', () => {
    expect(splitCents(100000, 3)).toEqual([33333, 33333, 33334]);
    expect(splitCents(1000, 7)).toEqual([142, 142, 142, 142, 142, 142, 148]);
    const sim = simulateLoan({ ...base, mode: 'total', total: 1000, installments: 3 });
    expect(sim.rows.map((r) => r.amount)).toEqual([333.33, 333.33, 333.34]);
    expect(sum(sim.rows)).toBe(1000);
  });

  it('soma das parcelas é sempre o total (vários casos)', () => {
    for (const n of [1, 2, 3, 7, 12, 59, 360]) {
      for (const mode of ['percent', 'fixed', 'total'] as const) {
        const sim = simulateLoan({ ...base, installments: n, mode, monthlyInterest: 37.77, total: 1234.56, rateType: n % 2 ? 'compound' : 'simple' });
        expect(sum(sim.rows)).toBe(sim.total);
        expect(sim.rows.slice(0, -1).every((r) => r.amount === sim.installmentAmount)).toBe(true);
        expect(sim.rows[n - 1].amount).toBeGreaterThanOrEqual(sim.installmentAmount);
        expect(sim.rows[n - 1].balance).toBe(0);
      }
    }
  });

  it('evita erro de ponto flutuante (1,1 · 3 = 3,30)', () => {
    const sim = simulateLoan({ ...base, principal: 3, installments: 1, monthlyRatePercent: 10 });
    expect(sim.total).toBe(3.3);
  });
});

describe('vencimentos', () => {
  it('mensal respeita o fim do mês', () => {
    expect(generateDueDates('2027-01-31', 4, 'monthly')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('quinzenal, semanal e diário', () => {
    expect(generateDueDates('2027-01-01', 3, 'biweekly')).toEqual(['2027-01-01', '2027-01-16', '2027-01-31']);
    expect(generateDueDates('2027-12-28', 2, 'weekly')).toEqual(['2027-12-28', '2028-01-04']);
    expect(generateDueDates('2027-02-28', 2, 'daily')).toEqual(['2027-02-28', '2027-03-01']);
  });
  it('período exibido', () => {
    const sim = simulateLoan(base);
    expect(sim.firstDueDate).toBe('2027-01-10');
    expect(sim.lastDueDate).toBe('2027-10-10');
  });
});

describe('validação', () => {
  it('parcelas de 1 a 360', () => {
    expect(validateSimulationInput({ ...base, installments: 0 })).toMatch(/parcelas/);
    expect(validateSimulationInput({ ...base, installments: 361 })).toMatch(/360/);
    expect(validateSimulationInput({ ...base, installments: 360 })).toBeNull();
  });
  it('mensagens amigáveis em vez de erro', () => {
    expect(trySimulate({ ...base, principal: NaN }).error).toMatch(/valor emprestado/);
    expect(trySimulate({ ...base, firstDueDate: '' }).error).toMatch(/vencimento/);
    expect(trySimulate({ ...base, mode: 'total', total: NaN }).error).toMatch(/total/);
    expect(trySimulate({ ...base, mode: 'fixed', monthlyInterest: NaN }).error).toMatch(/R\$ por mês/);
    expect(trySimulate(base).sim?.total).toBe(1500);
  });
});
