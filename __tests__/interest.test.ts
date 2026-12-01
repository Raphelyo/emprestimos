import {
  addMonthsISO,
  allocatePayments,
  buildSchedule,
  pmt,
  validateScheduleInput,
} from '../src/lib/interest';

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe('addMonthsISO', () => {
  it('soma meses simples', () => {
    expect(addMonthsISO('2026-01-15', 1)).toBe('2026-02-15');
    expect(addMonthsISO('2026-11-10', 3)).toBe('2027-02-10');
  });
  it('ajusta o fim do mês', () => {
    expect(addMonthsISO('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsISO('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsISO('2026-01-31', 2)).toBe('2026-03-31');
  });
});

describe('pmt (Tabela Price)', () => {
  it('calcula parcela conhecida', () => {
    // R$ 1.000 a 2% a.m. em 12x -> R$ 94,56
    expect(pmt(1000, 0.02, 12)).toBeCloseTo(94.5596, 3);
  });
  it('taxa zero divide igualmente', () => {
    expect(pmt(1200, 0, 12)).toBe(100);
  });
});

describe('buildSchedule', () => {
  const base = { principal: 1000, installments: 12, firstDueDate: '2026-01-10' };

  it('sem juros: soma igual ao principal', () => {
    const s = buildSchedule({ ...base, interestType: 'none', monthlyRatePercent: 5 });
    expect(s.total).toBe(1000);
    expect(s.totalInterest).toBe(0);
    expect(s.usuryWarning).toBe(false);
    expect(s.rows).toHaveLength(12);
    expect(sum(s.rows.map((r) => r.amount))).toBe(1000);
  });

  it('sem juros: arredondamento vai para a última parcela', () => {
    const s = buildSchedule({ ...base, principal: 100, installments: 3, interestType: 'none', monthlyRatePercent: 0 });
    expect(s.rows.map((r) => r.amount)).toEqual([33.33, 33.33, 33.34]);
  });

  it('juros simples: 1.000 a 1% em 12x = 1.120', () => {
    const s = buildSchedule({ ...base, interestType: 'simple', monthlyRatePercent: 1 });
    expect(s.total).toBe(1120);
    expect(s.totalInterest).toBe(120);
    expect(s.rows[0].amount).toBeCloseTo(93.33, 2);
    expect(s.rows[0].interestPart).toBe(10);
    expect(s.rows[11].balanceAfter).toBe(0);
    expect(s.usuryWarning).toBe(false);
  });

  it('juros compostos (Price): parcelas iguais e saldo zerado', () => {
    const s = buildSchedule({ ...base, interestType: 'compound', monthlyRatePercent: 2 });
    const amounts = s.rows.map((r) => r.amount);
    expect(amounts[0]).toBe(94.56);
    // todas iguais exceto possivelmente a última (ajuste de centavos)
    amounts.slice(0, 11).forEach((a) => expect(a).toBe(94.56));
    expect(Math.abs(amounts[11] - 94.56)).toBeLessThanOrEqual(0.05);
    expect(s.rows[11].balanceAfter).toBe(0);
    expect(sum(s.rows.map((r) => r.principalPart))).toBe(1000);
    expect(s.total).toBeCloseTo(1134.72, 1);
    // primeira parcela: juros de 2% sobre 1000
    expect(s.rows[0].interestPart).toBe(20);
    expect(s.usuryWarning).toBe(true);
  });

  it('juros compostos com taxa zero equivale a sem juros', () => {
    const s = buildSchedule({ ...base, interestType: 'compound', monthlyRatePercent: 0 });
    expect(s.total).toBe(1000);
  });

  it('parcela única com juros compostos', () => {
    const s = buildSchedule({ ...base, installments: 1, interestType: 'compound', monthlyRatePercent: 1 });
    expect(s.rows[0].amount).toBe(1010);
  });

  it('gera vencimentos mensais', () => {
    const s = buildSchedule({ ...base, installments: 3, interestType: 'none', monthlyRatePercent: 0 });
    expect(s.rows.map((r) => r.dueDate)).toEqual(['2026-01-10', '2026-02-10', '2026-03-10']);
  });

  it('alerta de usura acima de 1% a.m.', () => {
    expect(buildSchedule({ ...base, interestType: 'simple', monthlyRatePercent: 1.01 }).usuryWarning).toBe(true);
    expect(buildSchedule({ ...base, interestType: 'simple', monthlyRatePercent: 1 }).usuryWarning).toBe(false);
  });

  it('valida entradas', () => {
    expect(validateScheduleInput({ ...base, principal: 0, interestType: 'none', monthlyRatePercent: 0 })).toMatch(/valor/);
    expect(validateScheduleInput({ ...base, installments: 0, interestType: 'none', monthlyRatePercent: 0 })).toMatch(/parcelas/);
    expect(() => buildSchedule({ ...base, firstDueDate: '10/01/2026', interestType: 'none', monthlyRatePercent: 0 })).toThrow();
  });
});

describe('allocatePayments', () => {
  const insts = [
    { id: 'a', number: 1, amount: 100 },
    { id: 'b', number: 2, amount: 100 },
    { id: 'c', number: 3, amount: 100 },
  ];
  it('pagamento parcial', () => {
    expect(allocatePayments(insts, 150)).toEqual([
      { id: 'a', paid: 100, status: 'paid' },
      { id: 'b', paid: 50, status: 'partial' },
      { id: 'c', paid: 0, status: 'pending' },
    ]);
  });
  it('quitação total', () => {
    expect(allocatePayments(insts, 300).every((i) => i.status === 'paid')).toBe(true);
  });
});
