/**
 * Cálculo de juros e cronograma de parcelas.
 *
 * Todos os valores monetários são calculados internamente em centavos
 * (inteiros) para evitar erros de arredondamento de ponto flutuante.
 */

export type InterestType = 'none' | 'simple' | 'compound';

export interface ScheduleInput {
  /** Valor emprestado, em reais (ex.: 1000.5). */
  principal: number;
  /** Tipo de juros. */
  interestType: InterestType;
  /** Taxa mensal em porcentagem (ex.: 2 = 2% a.m.). */
  monthlyRatePercent: number;
  /** Quantidade de parcelas (>= 1). */
  installments: number;
  /** Data do primeiro vencimento, formato ISO aaaa-mm-dd. */
  firstDueDate: string;
}

export interface ScheduleRow {
  number: number;
  dueDate: string; // aaaa-mm-dd
  amount: number; // valor da parcela em reais
  principalPart: number;
  interestPart: number;
  balanceAfter: number; // saldo devedor (principal) após a parcela
}

export interface Schedule {
  rows: ScheduleRow[];
  total: number;
  totalInterest: number;
  /** true quando a taxa mensal ultrapassa 1% a.m. (Lei da Usura, Decreto 22.626/33). */
  usuryWarning: boolean;
}

/** Limite de juros entre particulares (Lei da Usura): 1% ao mês. */
export const USURY_LIMIT_PERCENT = 1;

export function toCents(value: number): number {
  return Math.round(value * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Adiciona meses a uma data ISO, preservando o dia quando possível (31/01 + 1 mês = 28 ou 29/02). */
export function addMonthsISO(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) + months;
  const ny = Math.floor(totalMonths / 12);
  const nm = totalMonths % 12; // 0-based
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(d, lastDay);
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/** Parcela fixa da Tabela Price (PMT), em reais, sem arredondar. */
export function pmt(principal: number, monthlyRate: number, n: number): number {
  if (n <= 0) throw new Error('Número de parcelas inválido');
  if (monthlyRate === 0) return principal / n;
  return (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -n));
}

export function validateScheduleInput(input: ScheduleInput): string | null {
  if (!(input.principal > 0)) return 'Informe um valor maior que zero.';
  if (!Number.isInteger(input.installments) || input.installments < 1 || input.installments > 600)
    return 'Número de parcelas deve ser entre 1 e 600.';
  if (input.interestType !== 'none' && !(input.monthlyRatePercent >= 0))
    return 'Taxa de juros inválida.';
  if (input.monthlyRatePercent > 100) return 'Taxa de juros muito alta (máximo 100% a.m.).';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate)) return 'Data do primeiro vencimento inválida.';
  return null;
}

/** Divide um valor em centavos em n partes; a diferença de arredondamento vai para a última. */
function splitEven(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n);
  const parts = Array(n).fill(base);
  parts[n - 1] = totalCents - base * (n - 1);
  return parts;
}

export function buildSchedule(input: ScheduleInput): Schedule {
  const error = validateScheduleInput(input);
  if (error) throw new Error(error);

  const n = input.installments;
  const principalCents = toCents(input.principal);
  const rate = input.interestType === 'none' ? 0 : input.monthlyRatePercent / 100;
  const dueDates = Array.from({ length: n }, (_, i) => addMonthsISO(input.firstDueDate, i));

  const rows: ScheduleRow[] = [];

  if (input.interestType === 'compound' && rate > 0) {
    // Tabela Price: parcelas iguais, juros sobre o saldo devedor.
    const installmentCents = Math.round(pmt(principalCents, rate, n));
    let balance = principalCents;
    for (let i = 0; i < n; i++) {
      const interest = Math.round(balance * rate);
      let principalPart = installmentCents - interest;
      let amount = installmentCents;
      if (i === n - 1) {
        // Última parcela quita exatamente o saldo restante.
        principalPart = balance;
        amount = principalPart + interest;
      }
      balance -= principalPart;
      rows.push({
        number: i + 1,
        dueDate: dueDates[i],
        amount: fromCents(amount),
        principalPart: fromCents(principalPart),
        interestPart: fromCents(interest),
        balanceAfter: fromCents(balance),
      });
    }
  } else {
    // Sem juros ou juros simples: juros = principal × taxa × meses, distribuído igualmente.
    const totalInterestCents = Math.round(principalCents * rate * n);
    const principalParts = splitEven(principalCents, n);
    const interestParts = splitEven(totalInterestCents, n);
    let balance = principalCents;
    for (let i = 0; i < n; i++) {
      balance -= principalParts[i];
      rows.push({
        number: i + 1,
        dueDate: dueDates[i],
        amount: fromCents(principalParts[i] + interestParts[i]),
        principalPart: fromCents(principalParts[i]),
        interestPart: fromCents(interestParts[i]),
        balanceAfter: fromCents(balance),
      });
    }
  }

  const totalCents = rows.reduce((s, r) => s + toCents(r.amount), 0);
  return {
    rows,
    total: fromCents(totalCents),
    totalInterest: fromCents(totalCents - principalCents),
    usuryWarning: input.interestType !== 'none' && input.monthlyRatePercent > USURY_LIMIT_PERCENT,
  };
}

export interface InstallmentState {
  id: string;
  number: number;
  amount: number;
}

/**
 * Distribui pagamentos (em ordem) pelas parcelas, da mais antiga para a mais nova.
 * Espelha a função SQL `recalc_loan` — usada para pré-visualizar o efeito de um pagamento.
 */
export function allocatePayments(
  installments: InstallmentState[],
  paymentTotal: number,
): { id: string; paid: number; status: 'pending' | 'partial' | 'paid' }[] {
  let remaining = toCents(paymentTotal);
  return [...installments]
    .sort((a, b) => a.number - b.number)
    .map((inst) => {
      const amountCents = toCents(inst.amount);
      const paid = Math.max(0, Math.min(remaining, amountCents));
      remaining -= paid;
      const status = paid >= amountCents ? 'paid' : paid > 0 ? 'partial' : 'pending';
      return { id: inst.id, paid: fromCents(paid), status };
    });
}
