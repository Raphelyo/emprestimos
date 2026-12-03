/**
 * Simulação de empréstimo: cálculo das parcelas por taxa de juros ou por
 * valor total a receber, taxas equivalentes e datas de vencimento.
 *
 * Módulo puro (sem React / Supabase). Valores monetários são arredondados
 * em centavos inteiros; a última parcela absorve a diferença de arredondamento
 * para que a soma das parcelas seja exatamente o total.
 */

export type Periodicity = 'monthly' | 'biweekly' | 'weekly' | 'daily';
export type CalcMode = 'rate' | 'total';
/** simple = juros simples (parcelas iguais); compound = Tabela Price (juros compostos). */
export type RateType = 'simple' | 'compound';

export const PERIODICITY_LABEL: Record<Periodicity, string> = {
  monthly: 'Mensal',
  biweekly: 'Quinzenal',
  weekly: 'Semanal',
  daily: 'Diária',
};

/** Sufixo da taxa por período: "a.m.", "a.q.", "a.s.", "a.d." */
export const PERIOD_RATE_SUFFIX: Record<Periodicity, string> = {
  monthly: 'a.m.',
  biweekly: 'por quinzena',
  weekly: 'por semana',
  daily: 'ao dia',
};

/**
 * Quantos períodos cabem em um mês (mês comercial de 30 dias):
 * quinzena = 15 dias, semana = 7 dias, dia = 1 dia.
 */
export const PERIODS_PER_MONTH: Record<Periodicity, number> = {
  monthly: 1,
  biweekly: 2,
  weekly: 30 / 7,
  daily: 30,
};

/** Limite de juros entre particulares (Lei da Usura, Decreto 22.626/33): 1% ao mês. */
export const USURY_LIMIT_MONTHLY_PERCENT = 1;

/** Teto de sanidade para a taxa mensal equivalente gravada no banco. */
export const MAX_MONTHLY_RATE_PERCENT = 1000;

interface BaseInput {
  /** Valor emprestado, em reais. */
  principal: number;
  /** Número de parcelas (1 a 600). */
  installments: number;
  /** 1º vencimento, aaaa-mm-dd. */
  firstDueDate: string;
  periodicity: Periodicity;
}

export interface RateModeInput extends BaseInput {
  mode: 'rate';
  rateType: RateType;
  /** Taxa de juros por período, em % (ex.: 5 = 5% por período). */
  ratePercent: number;
}

export interface TotalModeInput extends BaseInput {
  mode: 'total';
  /** Valor total que se deseja receber, em reais. */
  totalToReceive: number;
}

export type SimulationInput = RateModeInput | TotalModeInput;

export interface SimulationRow {
  number: number;
  dueDate: string;
  amount: number;
  principalPart: number;
  interestPart: number;
}

export interface EquivalentRates {
  /** Taxa por período (%). */
  perPeriod: number;
  /** Taxa mensal equivalente (%). */
  monthly: number;
}

export interface Simulation {
  input: SimulationInput;
  rows: SimulationRow[];
  principal: number;
  total: number;
  /** total − principal (pode ser negativo se o total for menor que o emprestado). */
  profit: number;
  /** Valor da parcela "cheia" (a última pode diferir por centavos). */
  installmentAmount: number;
  /** Taxa equivalente em juros simples: (T/P − 1)/n por período. */
  simpleRate: EquivalentRates;
  /** Taxa equivalente na Tabela Price (taxa interna de retorno das parcelas). */
  compoundRate: EquivalentRates;
  /**
   * Taxa mensal de referência (%): a taxa informada convertida para mês
   * (modo taxa) ou a taxa simples equivalente (modo total).
   */
  referenceMonthlyRate: number;
  /** Aviso não bloqueante: taxa mensal de referência acima de 1% a.m. */
  usuryWarning: boolean;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

export const toCents = (value: number): number => Math.round(value * 100);
export const fromCents = (cents: number): number => cents / 100;

/** Divide um valor em centavos em n partes iguais; a última absorve a diferença. */
export function splitCents(totalCents: number, n: number): number[] {
  if (!Number.isInteger(n) || n < 1) throw new Error('Número de parcelas inválido');
  let base = Math.round(totalCents / n);
  // Com muitas parcelas, arredondar para cima poderia deixar a última negativa.
  if (totalCents - base * (n - 1) < 1) base = Math.floor(totalCents / n);
  const parts = Array<number>(n).fill(base);
  parts[n - 1] = totalCents - base * (n - 1);
  return parts;
}

function parseISO(iso: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error('Data inválida');
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function toISO(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Soma meses mantendo o dia quando possível (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = parseISO(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12;
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return toISO(ny, nm, Math.min(d, lastDay));
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = parseISO(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

/**
 * Vencimentos a partir do 1º. Mensal: sempre a partir da data original
 * (31/01 → 28/02 → 31/03). Quinzenal: a cada 15 dias. Semanal: 7 dias. Diária: 1 dia.
 */
export function generateDueDates(firstDueDate: string, count: number, periodicity: Periodicity): string[] {
  parseISO(firstDueDate);
  return Array.from({ length: count }, (_, i) => {
    switch (periodicity) {
      case 'monthly':
        return addMonths(firstDueDate, i);
      case 'biweekly':
        return addDays(firstDueDate, 15 * i);
      case 'weekly':
        return addDays(firstDueDate, 7 * i);
      case 'daily':
        return addDays(firstDueDate, i);
    }
  });
}

// ---------------------------------------------------------------------------
// Fórmulas
// ---------------------------------------------------------------------------

/** Parcela da Tabela Price: PMT = P·i / (1 − (1+i)^−n). Com i = 0, P/n. */
export function pricePayment(principal: number, rate: number, n: number): number {
  if (!(n >= 1)) throw new Error('Número de parcelas inválido');
  if (rate === 0) return principal / n;
  return (principal * rate) / (1 - Math.pow(1 + rate, -n));
}

/** Total em juros simples: P·(1 + i·n). */
export function simpleTotal(principal: number, rate: number, n: number): number {
  return principal * (1 + rate * n);
}

/** Taxa simples por período equivalente: (T/P − 1)/n. */
export function simpleRateFromTotal(principal: number, total: number, n: number): number {
  return (total / principal - 1) / n;
}

/** Fator de valor presente de uma série de n parcelas: (1 − (1+i)^−n)/i. */
function annuityFactor(rate: number, n: number): number {
  if (Math.abs(rate) < 1e-12) return n;
  return (1 - Math.pow(1 + rate, -n)) / rate;
}

/**
 * Taxa por período da Tabela Price tal que n parcelas de `payment` pagam `principal`.
 * Resolve por bisseção (o fator é estritamente decrescente em i > −1), funcionando
 * também quando o total é menor ou igual ao emprestado (taxa ≤ 0).
 */
export function solvePriceRate(principal: number, payment: number, n: number): number {
  if (!(principal > 0) || !(payment > 0) || !(n >= 1)) throw new Error('Valores inválidos');
  const target = principal / payment; // fator desejado
  if (Math.abs(target - n) < 1e-12) return 0;
  let lo: number;
  let hi: number;
  if (target < n) {
    // taxa positiva
    lo = 0;
    hi = 1;
    while (annuityFactor(hi, n) > target) {
      hi *= 2;
      if (hi > 1e9) return hi;
    }
  } else {
    // taxa negativa (total menor que o emprestado)
    lo = -0.999999999;
    hi = 0;
    if (annuityFactor(lo, n) < target) return lo;
  }
  for (let k = 0; k < 300; k++) {
    const mid = (lo + hi) / 2;
    if (annuityFactor(mid, n) > target) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-15) break;
  }
  return (lo + hi) / 2;
}

/** Taxa simples por período → mensal: i·k. */
export function simpleToMonthly(rate: number, periodicity: Periodicity): number {
  return rate * PERIODS_PER_MONTH[periodicity];
}

/** Taxa composta por período → mensal: (1+i)^k − 1. */
export function compoundToMonthly(rate: number, periodicity: Periodicity): number {
  return Math.pow(1 + rate, PERIODS_PER_MONTH[periodicity]) - 1;
}

// ---------------------------------------------------------------------------
// Validação e simulação
// ---------------------------------------------------------------------------

export function validateSimulationInput(input: SimulationInput): string | null {
  if (!(input.principal > 0)) return 'Informe um valor emprestado maior que zero.';
  if (input.principal > 1e11) return 'Valor emprestado muito alto.';
  if (!Number.isInteger(input.installments) || input.installments < 1 || input.installments > 600)
    return 'Número de parcelas deve ser entre 1 e 600.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate)) return 'Data do 1º vencimento inválida.';
  if (!(input.periodicity in PERIODS_PER_MONTH)) return 'Periodicidade inválida.';
  if (input.mode === 'rate') {
    if (!(input.ratePercent >= 0)) return 'Informe a taxa de juros.';
    if (input.ratePercent > 100) return 'Taxa de juros muito alta (máximo 100% por período).';
  } else {
    if (!(input.totalToReceive > 0)) return 'Informe o valor total a receber.';
    if (input.totalToReceive > 1e11) return 'Valor total muito alto.';
    if (toCents(input.totalToReceive) < input.installments)
      return 'O total é pequeno demais para esse número de parcelas.';
  }
  return null;
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

function rates(ratePerPeriod: number, periodicity: Periodicity, kind: RateType): EquivalentRates {
  const monthly = kind === 'simple' ? simpleToMonthly(ratePerPeriod, periodicity) : compoundToMonthly(ratePerPeriod, periodicity);
  return { perPeriod: ratePerPeriod * 100, monthly: monthly * 100 };
}

/** Parcelas iguais (juros simples / total informado): principal dividido igualmente, juros = resto. */
function flatRows(principalCents: number, totalCents: number, dueDates: string[]): SimulationRow[] {
  const n = dueDates.length;
  const amounts = splitCents(totalCents, n);
  const principalParts = totalCents >= principalCents ? splitCents(principalCents, n) : amounts;
  return amounts.map((a, i) => ({
    number: i + 1,
    dueDate: dueDates[i],
    amount: fromCents(a),
    principalPart: fromCents(principalParts[i]),
    interestPart: fromCents(a - principalParts[i]),
  }));
}

/** Tabela Price: parcelas iguais; a última quita exatamente o saldo. */
function priceRows(principalCents: number, rate: number, dueDates: string[]): SimulationRow[] {
  const n = dueDates.length;
  const pmtCents = Math.round(pricePayment(principalCents, rate, n));
  let balance = principalCents;
  return dueDates.map((dueDate, i) => {
    const interest = Math.round(balance * rate);
    const principalPart = i === n - 1 ? balance : Math.min(pmtCents - interest, balance);
    balance -= principalPart;
    return {
      number: i + 1,
      dueDate,
      amount: fromCents(principalPart + interest),
      principalPart: fromCents(principalPart),
      interestPart: fromCents(interest),
    };
  });
}

export function simulateLoan(input: SimulationInput): Simulation {
  const error = validateSimulationInput(input);
  if (error) throw new Error(error);

  const n = input.installments;
  const principalCents = toCents(input.principal);
  const principal = fromCents(principalCents);
  const dueDates = generateDueDates(input.firstDueDate, n, input.periodicity);

  let rows: SimulationRow[];
  let referenceMonthlyRate: number;

  if (input.mode === 'rate') {
    const i = input.ratePercent / 100;
    if (input.rateType === 'compound' && i > 0) {
      rows = priceRows(principalCents, i, dueDates);
      referenceMonthlyRate = compoundToMonthly(i, input.periodicity) * 100;
    } else {
      rows = flatRows(principalCents, Math.round(simpleTotal(principalCents, i, n)), dueDates);
      referenceMonthlyRate = simpleToMonthly(i, input.periodicity) * 100;
    }
  } else {
    rows = flatRows(principalCents, toCents(input.totalToReceive), dueDates);
    referenceMonthlyRate = 0; // definido abaixo (taxa simples equivalente)
  }

  const totalCents = rows.reduce((s, r) => s + toCents(r.amount), 0);
  const total = fromCents(totalCents);
  const installmentAmount = rows[0].amount;

  const simpleRate = rates(simpleRateFromTotal(principal, total, n), input.periodicity, 'simple');
  // A Price equivalente usa a parcela média (total/n), que é o fluxo real exceto pelos centavos.
  const compoundRate = rates(solvePriceRate(principal, total / n, n), input.periodicity, 'compound');

  if (input.mode === 'total') referenceMonthlyRate = simpleRate.monthly;
  if (input.mode === 'rate' && input.rateType === 'simple') {
    // Exibe a taxa informada exatamente (sem ruído de arredondamento do total).
    simpleRate.perPeriod = input.ratePercent;
    simpleRate.monthly = simpleToMonthly(input.ratePercent / 100, input.periodicity) * 100;
  }
  if (input.mode === 'rate' && input.rateType === 'compound') {
    compoundRate.perPeriod = input.ratePercent;
    compoundRate.monthly = compoundToMonthly(input.ratePercent / 100, input.periodicity) * 100;
  }

  return {
    input,
    rows,
    principal,
    total,
    profit: fromCents(totalCents - principalCents),
    installmentAmount,
    simpleRate,
    compoundRate,
    referenceMonthlyRate: round(referenceMonthlyRate, 6),
    usuryWarning: round(referenceMonthlyRate, 6) > USURY_LIMIT_MONTHLY_PERCENT,
  };
}

/** Campos gravados no empréstimo (tabela `loans`) a partir da simulação. */
export function loanFieldsFromSimulation(sim: Simulation) {
  const { input } = sim;
  const isRate = input.mode === 'rate';
  const interestType: 'none' | 'simple' | 'compound' = isRate
    ? input.ratePercent === 0
      ? 'none'
      : input.rateType
    : sim.profit > 0
      ? 'simple'
      : 'none';
  return {
    principal: sim.principal,
    interest_type: interestType,
    monthly_rate: Math.min(MAX_MONTHLY_RATE_PERCENT, Math.max(0, round(sim.referenceMonthlyRate, 4))),
    installments_count: sim.rows.length,
    first_due_date: input.firstDueDate,
    total_amount: sim.total,
    calc_mode: input.mode,
    periodicity: input.periodicity,
    rate_type: isRate ? input.rateType : null,
    period_rate: isRate ? input.ratePercent : null,
    desired_total: isRate ? null : input.totalToReceive,
  };
}
