/**
 * Simulação de empréstimo (mesmas regras do protótipo aprovado).
 *
 *   meses = nº de parcelas × dias do período / 30
 *
 * Como cobrar os juros:
 *   - % ao mês, juros simples:  total = P · (1 + r · meses)
 *   - % ao mês, juros compostos (Tabela Price), taxa por período
 *       i = (1 + r)^(dias/30) − 1,  parcela = P·i / (1 − (1+i)^−n)
 *   - R$ por mês:               total = P + J · meses
 *   - Total a receber:          total = T (informado)
 *
 * Parcelas iguais arredondadas PARA BAIXO em centavos; a última absorve a
 * diferença, de modo que a soma das parcelas é exatamente o total.
 *
 * Módulo puro (sem React / Supabase).
 */

export type Periodicity = 'monthly' | 'biweekly' | 'weekly' | 'daily';
/** percent = % ao mês · fixed = R$ por mês · total = total a receber */
export type InterestMode = 'percent' | 'fixed' | 'total';
/** simple = juros simples; compound = juros compostos (Tabela Price). */
export type RateType = 'simple' | 'compound';

export const PERIOD_DAYS: Record<Periodicity, number> = {
  monthly: 30,
  biweekly: 15,
  weekly: 7,
  daily: 1,
};

export const PERIODICITY_LABEL: Record<Periodicity, string> = {
  monthly: 'mensal',
  biweekly: 'quinzenal',
  weekly: 'semanal',
  daily: 'diário',
};

export const MIN_INSTALLMENTS = 1;
export const MAX_INSTALLMENTS = 360;

/** Limite de juros entre particulares (Lei da Usura, Decreto 22.626/33): 1% ao mês. */
export const USURY_LIMIT_MONTHLY_PERCENT = 1;

/** Teto de sanidade para a taxa mensal gravada no banco. */
export const MAX_MONTHLY_RATE_PERCENT = 1000;

export interface SimulationInput {
  /** Valor emprestado (R$). */
  principal: number;
  /** Nº de parcelas (1 a 360). */
  installments: number;
  periodicity: Periodicity;
  /** 1º vencimento, aaaa-mm-dd. */
  firstDueDate: string;
  mode: InterestMode;
  /** Modo percent: taxa em % ao mês (ex.: 5 = 5% a.m.). */
  monthlyRatePercent?: number;
  /** Modo percent: simples ou compostos. */
  rateType?: RateType;
  /** Modo fixed: juros em R$ por mês. */
  monthlyInterest?: number;
  /** Modo total: total a receber (R$). */
  total?: number;
}

export interface ScheduleRow {
  number: number;
  dueDate: string;
  amount: number;
  principalPart: number;
  interestPart: number;
  /** Quanto ainda falta receber depois desta parcela. */
  balance: number;
}

export interface Simulation {
  input: SimulationInput;
  rows: ScheduleRow[];
  principal: number;
  total: number;
  /** total − emprestado. */
  profit: number;
  /** Parcela "cheia" (a última pode ter alguns centavos a mais). */
  installmentAmount: number;
  /** Duração em meses (n · dias / 30). */
  months: number;
  /** Lucro dividido pelos meses (R$ por mês). */
  interestPerMonth: number;
  /** Taxa simples equivalente, % ao mês: (T/P − 1) / meses. */
  simpleMonthlyRate: number;
  /** Taxa composta equivalente (Tabela Price), % ao mês. */
  compoundMonthlyRate: number;
  firstDueDate: string;
  lastDueDate: string;
  /** Aviso não bloqueante: taxa simples equivalente acima de 1% a.m. */
  usuryWarning: boolean;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

export const toCents = (value: number): number => Math.round(value * 100);
export const fromCents = (cents: number): number => cents / 100;

/** Divide um valor (centavos) em n partes iguais arredondadas para baixo; a última absorve a diferença. */
export function splitCents(totalCents: number, n: number): number[] {
  if (!Number.isInteger(n) || n < 1) throw new Error('Número de parcelas inválido');
  const base = Math.floor(totalCents / n);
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

/** Vencimentos. Mensal: sempre a partir da data original (31/01 → 28/02 → 31/03). */
export function generateDueDates(firstDueDate: string, count: number, periodicity: Periodicity): string[] {
  parseISO(firstDueDate);
  return Array.from({ length: count }, (_, i) =>
    periodicity === 'monthly' ? addMonths(firstDueDate, i) : addDays(firstDueDate, PERIOD_DAYS[periodicity] * i),
  );
}

// ---------------------------------------------------------------------------
// Fórmulas
// ---------------------------------------------------------------------------

/** Duração em meses: n · dias / 30. */
export function monthsOf(n: number, periodicity: Periodicity): number {
  return (n * PERIOD_DAYS[periodicity]) / 30;
}

/** Taxa mensal → taxa do período (compostos): (1+r)^(dias/30) − 1. */
export function monthlyToPeriodRate(monthly: number, periodicity: Periodicity): number {
  return Math.pow(1 + monthly, PERIOD_DAYS[periodicity] / 30) - 1;
}

/** Taxa do período → taxa mensal (compostos): (1+i)^(30/dias) − 1. */
export function periodToMonthlyRate(rate: number, periodicity: Periodicity): number {
  return Math.pow(1 + rate, 30 / PERIOD_DAYS[periodicity]) - 1;
}

/** Parcela da Tabela Price: PMT = P·i / (1 − (1+i)^−n). Com i = 0, P/n. */
export function pricePayment(principal: number, rate: number, n: number): number {
  if (!(n >= 1)) throw new Error('Número de parcelas inválido');
  if (rate === 0) return principal / n;
  return (principal * rate) / (1 - Math.pow(1 + rate, -n));
}

function annuityFactor(rate: number, n: number): number {
  if (Math.abs(rate) < 1e-12) return n;
  return (1 - Math.pow(1 + rate, -n)) / rate;
}

/**
 * Taxa por período da Tabela Price tal que n parcelas de `payment` pagam `principal`,
 * resolvida por bisseção. Funciona também com total ≤ emprestado (taxa ≤ 0).
 */
export function solvePriceRate(principal: number, payment: number, n: number): number {
  if (!(principal > 0) || !(payment > 0) || !(n >= 1)) throw new Error('Valores inválidos');
  const target = principal / payment;
  if (Math.abs(target - n) < 1e-12) return 0;
  let lo: number;
  let hi: number;
  if (target < n) {
    lo = 0;
    hi = 1;
    while (annuityFactor(hi, n) > target) {
      hi *= 2;
      if (hi > 1e9) return hi;
    }
  } else {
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

// ---------------------------------------------------------------------------
// Validação e simulação
// ---------------------------------------------------------------------------

export function validateSimulationInput(input: SimulationInput): string | null {
  if (!(input.principal > 0)) return 'Informe o valor emprestado.';
  if (input.principal > 1e10) return 'Valor emprestado muito alto.';
  if (!Number.isInteger(input.installments) || input.installments < MIN_INSTALLMENTS || input.installments > MAX_INSTALLMENTS)
    return `Nº de parcelas deve ser de ${MIN_INSTALLMENTS} a ${MAX_INSTALLMENTS}.`;
  if (!(input.periodicity in PERIOD_DAYS)) return 'Forma de pagamento inválida.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate)) return 'Informe a data do 1º vencimento.';
  switch (input.mode) {
    case 'percent': {
      const r = input.monthlyRatePercent;
      if (r === undefined || !(r >= 0)) return 'Informe a taxa de juros (% ao mês).';
      if (r > 100) return 'Taxa muito alta (máximo 100% ao mês).';
      break;
    }
    case 'fixed': {
      const j = input.monthlyInterest;
      if (j === undefined || !(j >= 0)) return 'Informe os juros em R$ por mês.';
      if (j > 1e10) return 'Juros por mês muito altos.';
      break;
    }
    case 'total': {
      const t = input.total;
      if (t === undefined || !(t > 0)) return 'Informe o total a receber.';
      if (t > 1e11) return 'Total muito alto.';
      if (toCents(t) < input.installments) return 'Total pequeno demais para esse nº de parcelas.';
      break;
    }
    default:
      return 'Escolha como cobrar os juros.';
  }
  return null;
}

/** Total a receber (R$, sem arredondar) conforme o modo de juros. */
export function computeTotal(input: SimulationInput): number {
  const P = input.principal;
  const n = input.installments;
  const months = monthsOf(n, input.periodicity);
  switch (input.mode) {
    case 'percent': {
      const r = (input.monthlyRatePercent ?? 0) / 100;
      if (input.rateType === 'compound' && r > 0) {
        const i = monthlyToPeriodRate(r, input.periodicity);
        return pricePayment(P, i, n) * n;
      }
      return P * (1 + r * months);
    }
    case 'fixed':
      return P + (input.monthlyInterest ?? 0) * months;
    case 'total':
      return input.total ?? 0;
  }
}

export function simulateLoan(input: SimulationInput): Simulation {
  const error = validateSimulationInput(input);
  if (error) throw new Error(error);

  const n = input.installments;
  const principalCents = toCents(input.principal);
  const principal = fromCents(principalCents);
  // Arredonda antes de dividir (evita 1499,9999999 virar 1499,99).
  const totalCents = Math.round(Math.round(computeTotal(input) * 1e6) / 1e4);
  const total = fromCents(totalCents);
  const months = monthsOf(n, input.periodicity);

  const amounts = splitCents(totalCents, n);
  const principalParts = totalCents >= principalCents ? splitCents(principalCents, n) : amounts;
  const dueDates = generateDueDates(input.firstDueDate, n, input.periodicity);
  let balance = totalCents;
  const rows: ScheduleRow[] = amounts.map((a, idx) => {
    balance -= a;
    return {
      number: idx + 1,
      dueDate: dueDates[idx],
      amount: fromCents(a),
      principalPart: fromCents(principalParts[idx]),
      interestPart: fromCents(a - principalParts[idx]),
      balance: fromCents(balance),
    };
  });

  const profitCents = totalCents - principalCents;
  const simpleMonthlyRate = ((total / principal - 1) / months) * 100;
  const periodRate = solvePriceRate(principal, total / n, n);
  const compoundMonthlyRate = periodToMonthlyRate(periodRate, input.periodicity) * 100;

  return {
    input,
    rows,
    principal,
    total,
    profit: fromCents(profitCents),
    installmentAmount: fromCents(amounts[0]),
    months,
    interestPerMonth: fromCents(profitCents) / months,
    simpleMonthlyRate,
    compoundMonthlyRate,
    firstDueDate: dueDates[0],
    lastDueDate: dueDates[n - 1],
    usuryWarning: Math.round(simpleMonthlyRate * 1e6) / 1e6 > USURY_LIMIT_MONTHLY_PERCENT,
  };
}

/** Versão que não lança erro: devolve a simulação ou a mensagem do que falta. */
export function trySimulate(input: SimulationInput): { sim: Simulation | null; error: string | null } {
  const error = validateSimulationInput(input);
  if (error) return { sim: null, error };
  try {
    return { sim: simulateLoan(input), error: null };
  } catch (e) {
    return { sim: null, error: (e as Error).message };
  }
}

const round4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Campos gravados na tabela `loans` a partir da simulação. */
export function loanFieldsFromSimulation(sim: Simulation) {
  const { input } = sim;
  const interestType: 'none' | 'simple' | 'compound' =
    sim.profit <= 0 ? 'none' : input.mode === 'percent' && input.rateType === 'compound' ? 'compound' : 'simple';
  return {
    principal: sim.principal,
    interest_type: interestType,
    // Taxa mensal de referência: a simples equivalente.
    monthly_rate: Math.min(MAX_MONTHLY_RATE_PERCENT, Math.max(0, round4(sim.simpleMonthlyRate))),
    installments_count: sim.rows.length,
    first_due_date: input.firstDueDate,
    total_amount: sim.total,
    calc_mode: input.mode === 'percent' ? 'rate' : input.mode,
    periodicity: input.periodicity,
    rate_type: input.mode === 'percent' ? (input.rateType ?? 'simple') : null,
    period_rate: input.mode === 'percent' ? (input.monthlyRatePercent ?? 0) : null,
    monthly_interest_amount: input.mode === 'fixed' ? (input.monthlyInterest ?? 0) : null,
    desired_total: input.mode === 'total' ? (input.total ?? null) : null,
  };
}

export function installmentRowsForDb(sim: Simulation) {
  return sim.rows.map((r) => ({
    number: r.number,
    due_date: r.dueDate,
    amount: r.amount,
    principal_part: r.principalPart,
    interest_part: r.interestPart,
  }));
}
