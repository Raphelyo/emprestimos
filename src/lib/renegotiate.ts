/**
 * Renegociação de empréstimos (módulo puro, sem React / Supabase).
 *
 * O que já foi pago fica como está. As parcelas em aberto são trocadas por
 * novas, calculadas sobre:  base = saldo em aberto + valor a mais (aumento).
 */
import { formatBRL } from './format';
import { PERIODICITY_LABEL, trySimulate, type Simulation, type SimulationInput } from './loanMath';
import type { Installment } from './types';

type Inst = Pick<Installment, 'amount' | 'paid_amount' | 'status'>;

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Saldo em aberto (soma do que falta em cada parcela). */
export function openBalance(list: Inst[]): number {
  return round2(list.reduce((s, i) => s + (i.status === 'paid' ? 0 : Math.max(0, Number(i.amount) - Number(i.paid_amount))), 0));
}

/** Total já recebido. */
export function paidTotal(list: Inst[]): number {
  return round2(list.reduce((s, i) => s + Number(i.paid_amount), 0));
}

/** Quantas parcelas ficam no histórico (pagas ou com algum pagamento). */
export function keptCount(list: Inst[]): number {
  return list.filter((i) => Number(i.paid_amount) > 0).length;
}

export interface RenegotiationPlan {
  sim: Simulation | null;
  error: string | null;
  /** Saldo em aberto + valor a mais. */
  base: number;
}

/** Simula as novas parcelas a partir do saldo em aberto (+ valor a mais). */
export function planRenegotiation(
  balance: number,
  extra: number,
  input: Omit<SimulationInput, 'principal'>,
): RenegotiationPlan {
  const add = Number.isFinite(extra) ? round2(extra) : 0;
  if (add < 0) return { sim: null, error: 'O valor a mais não pode ser negativo.', base: balance };
  const base = round2(balance + add);
  if (!(base > 0)) return { sim: null, error: 'Não há saldo para renegociar. Informe um valor a mais.', base };
  const { sim, error } = trySimulate({ ...input, principal: base });
  return { sim, error, base };
}

/** Texto curto gravado no histórico. */
export function renegotiationSummary(balance: number, extra: number, sim: Simulation): string {
  const per = PERIODICITY_LABEL[sim.input.periodicity];
  const head =
    extra > 0
      ? `Valor aumentado em ${formatBRL(extra)} (saldo anterior ${formatBRL(balance)})`
      : `Saldo de ${formatBRL(balance)} renegociado`;
  return `${head}: ${sim.rows.length}x ${per} de ${formatBRL(sim.installmentAmount)}, total ${formatBRL(sim.total)}`;
}

export function payoffSummary(balance: number, amount: number): string {
  const discount = round2(balance - amount);
  return discount > 0
    ? `Quitação antecipada: recebido ${formatBRL(amount)} de ${formatBRL(balance)} (desconto de ${formatBRL(discount)})`
    : `Quitação antecipada: recebido ${formatBRL(amount)}`;
}
