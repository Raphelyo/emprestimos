/**
 * Regras de negócio puras (sem React / Supabase): situação dos empréstimos,
 * indicadores do Painel e fila de cobranças.
 */
import { addDaysISO, formatBRL, formatPercent } from './format';
import { PERIODICITY_LABEL, type Periodicity } from './loanMath';
import type { ChargeKind, Installment, Loan } from './types';

const r2 = (v: number) => Math.round(v * 100) / 100;

export function remainingOf(i: Pick<Installment, 'amount' | 'paid_amount'>): number {
  return Math.max(0, r2(Number(i.amount) - Number(i.paid_amount)));
}

export function isLate(i: Pick<Installment, 'status' | 'due_date'>, today: string): boolean {
  return i.status !== 'paid' && i.due_date < today;
}

export type InstallmentLite = Pick<Installment, 'id' | 'number' | 'due_date' | 'amount' | 'paid_amount' | 'status'>;

export interface LoanSummary {
  total: number;
  received: number;
  remaining: number;
  paidCount: number;
  lateCount: number;
  lateAmount: number;
  progress: number;
  state: 'paid' | 'late' | 'ok' | 'cancelled';
}

export function summarizeLoan(
  loan: Pick<Loan, 'status' | 'total_amount'>,
  installments: InstallmentLite[],
  today: string,
): LoanSummary {
  const total = r2(installments.reduce((s, i) => s + Number(i.amount), 0) || Number(loan.total_amount));
  const received = r2(installments.reduce((s, i) => s + Number(i.paid_amount), 0));
  const remaining = r2(installments.reduce((s, i) => s + remainingOf(i), 0));
  const late = installments.filter((i) => isLate(i, today));
  const paidCount = installments.filter((i) => i.status === 'paid').length;
  const state: LoanSummary['state'] =
    loan.status === 'cancelled' ? 'cancelled' : loan.status === 'paid' || (installments.length > 0 && remaining === 0) ? 'paid' : late.length ? 'late' : 'ok';
  return {
    total,
    received,
    remaining,
    paidCount,
    lateCount: late.length,
    lateAmount: r2(late.reduce((s, i) => s + remainingOf(i), 0)),
    progress: total > 0 ? received / total : 0,
    state,
  };
}

export function statusPill(s: LoanSummary): { label: string; tone: 'success' | 'danger' | 'neutral' } {
  switch (s.state) {
    case 'paid':
      return { label: 'Quitado', tone: 'neutral' };
    case 'cancelled':
      return { label: 'Cancelado', tone: 'neutral' };
    case 'late':
      return { label: s.lateCount === 1 ? '1 atrasada' : `${s.lateCount} atrasadas`, tone: 'danger' };
    default:
      return { label: 'Em dia', tone: 'success' };
  }
}

/** "R$ 1.000,00 emprestado · 10x mensal · 5% ao mês · juros simples" */
export function describeLoan(
  loan: Pick<
    Loan,
    'principal' | 'installments_count' | 'periodicity' | 'calc_mode' | 'rate_type' | 'period_rate' | 'monthly_rate' | 'monthly_interest_amount' | 'interest_type'
  >,
): string {
  const per = PERIODICITY_LABEL[(loan.periodicity ?? 'monthly') as Periodicity];
  const parts = [`${formatBRL(loan.principal)} emprestado`, `${loan.installments_count}x ${per}`];
  if (loan.calc_mode === 'fixed') {
    parts.push(`${formatBRL(loan.monthly_interest_amount ?? 0)} de juros por mês`);
  } else if (loan.calc_mode === 'total') {
    parts.push(`≈ ${formatPercent(Number(loan.monthly_rate).toFixed(2))} ao mês`, 'total combinado');
  } else {
    const rate = loan.period_rate ?? loan.monthly_rate;
    parts.push(`${formatPercent(rate)} ao mês`, loan.rate_type === 'compound' || loan.interest_type === 'compound' ? 'juros compostos' : 'juros simples');
  }
  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------

export interface DashboardInput {
  /** Empréstimos ativos (principal e total). */
  activeLoans: Pick<Loan, 'id' | 'principal' | 'total_amount'>[];
  /** Parcelas em aberto (não pagas) de empréstimos ativos. */
  openInstallments: (InstallmentLite & { loan_id: string })[];
  /** Pagamentos do mês atual. */
  monthPayments: { amount: number }[];
  today: string;
}

export interface DashboardKpis {
  toReceive: number;
  expectedProfit: number;
  receivedThisMonth: number;
  lateAmount: number;
  lateCount: number;
}

export function computeKpis(d: DashboardInput): DashboardKpis {
  const late = d.openInstallments.filter((i) => isLate(i, d.today));
  return {
    toReceive: r2(d.openInstallments.reduce((s, i) => s + remainingOf(i), 0)),
    expectedProfit: r2(d.activeLoans.reduce((s, l) => s + Number(l.total_amount) - Number(l.principal), 0)),
    receivedThisMonth: r2(d.monthPayments.reduce((s, p) => s + Number(p.amount), 0)),
    lateAmount: r2(late.reduce((s, i) => s + remainingOf(i), 0)),
    lateCount: late.length,
  };
}

export function monthRange(today: string): { start: string; end: string } {
  const [y, m] = today.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}

// ---------------------------------------------------------------------------
// Cobranças
// ---------------------------------------------------------------------------

export interface ChargeRules {
  /** Lembrete X dias antes do vencimento (0 = desligado). */
  daysBefore: number;
  /** Lembrete no dia do vencimento. */
  onDueDate: boolean;
  /** Em atraso: repetir a cada Y dias. */
  overdueEvery: number;
}

export const DEFAULT_RULES: ChargeRules = { daysBefore: 2, onDueDate: true, overdueEvery: 3 };

export interface SentCharge {
  installment_id: string | null;
  kind: ChargeKind | null;
  /** Data local (ISO) do envio. */
  date: string;
}

export interface QueueItem<I> {
  date: string;
  kind: Exclude<ChargeKind, 'manual'>;
  installment: I;
}

/**
 * Fila de cobranças de hoje até hoje + (days − 1).
 *  - lembrete: vencimento − X dias (se o dia já passou e o lembrete não foi enviado, entra hoje);
 *  - vencimento: no dia (se a regra estiver ligada);
 *  - atraso: hoje, se nunca foi cobrada desde que atrasou; depois a cada Y dias após a última cobrança.
 */
export function buildChargeQueue<I extends InstallmentLite>(
  installments: I[],
  sent: SentCharge[],
  rules: ChargeRules,
  today: string,
  days = 7,
): QueueItem<I>[] {
  const end = addDaysISO(today, days - 1);
  const items: QueueItem<I>[] = [];
  const inWindow = (d: string) => d >= today && d <= end;
  const every = Math.max(1, Math.floor(rules.overdueEvery || 1));

  const byInst = new Map<string, SentCharge[]>();
  for (const s of sent) {
    if (!s.installment_id) continue;
    const list = byInst.get(s.installment_id) ?? [];
    list.push(s);
    byInst.set(s.installment_id, list);
  }

  for (const inst of installments) {
    if (inst.status === 'paid' || remainingOf(inst) <= 0) continue;
    const log = byInst.get(inst.id) ?? [];
    const due = inst.due_date;

    if (due >= today) {
      if (rules.daysBefore > 0) {
        const remindAt = addDaysISO(due, -rules.daysBefore);
        const alreadySent = log.some((s) => s.kind === 'lembrete');
        const date = remindAt < today ? today : remindAt;
        // Sem lembrete atrasado se o dia do vencimento já tem a própria cobrança.
        const skip = alreadySent || (remindAt < today && due === today && rules.onDueDate);
        if (!skip && inWindow(date)) items.push({ date, kind: 'lembrete', installment: inst });
      }
      if (rules.onDueDate && inWindow(due) && !log.some((s) => s.kind === 'vencimento')) {
        items.push({ date: due, kind: 'vencimento', installment: inst });
      }
    }

    // Atraso: a partir do dia seguinte ao vencimento.
    const lateFrom = addDaysISO(due, 1);
    if (lateFrom <= end) {
      const overdueSent = log
        .filter((s) => s.kind === 'atraso' && s.date >= lateFrom)
        .map((s) => s.date)
        .sort();
      const last = overdueSent[overdueSent.length - 1];
      let next = last ? addDaysISO(last, every) : lateFrom;
      if (next < today) next = today;
      for (let d = next; d <= end; d = addDaysISO(d, every)) {
        items.push({ date: d, kind: 'atraso', installment: inst });
      }
    }
  }

  const order: Record<string, number> = { atraso: 0, vencimento: 1, lembrete: 2 };
  return items.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.installment.due_date.localeCompare(b.installment.due_date));
}

export const CHARGE_KIND_LABEL: Record<ChargeKind, string> = {
  lembrete: 'Lembrete',
  vencimento: 'Vence hoje',
  atraso: 'Atraso',
  manual: 'Avulsa',
};
