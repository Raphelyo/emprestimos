import type { Periodicity, RateType } from './loanMath';

export type InterestType = 'none' | 'simple' | 'compound';
/** rate = % ao mês · fixed = R$ por mês · total = total a receber */
export type CalcMode = 'rate' | 'fixed' | 'total';

export type Role = 'super_admin' | 'owner' | 'member';

export interface Organization {
  id: string;
  name: string;
  status: 'active' | 'blocked';
  plan: string;
  access_until: string | null;
}

export interface Profile {
  user_id: string;
  organization_id: string | null;
  role: Role;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  status: 'active' | 'blocked';
  last_seen_at: string | null;
  /** Conta criada/redefinida com senha temporária: precisa criar a própria senha. */
  must_change_password?: boolean;
}

export interface Person {
  id: string;
  name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
}

export type LoanStatus = 'active' | 'paid' | 'cancelled';

export interface Loan {
  id: string;
  person_id: string;
  principal: number;
  interest_type: InterestType;
  monthly_rate: number;
  installments_count: number;
  start_date: string;
  first_due_date: string;
  total_amount: number;
  status: LoanStatus;
  notes: string | null;
  /** Parâmetros da simulação. */
  calc_mode?: CalcMode;
  periodicity?: Periodicity;
  rate_type?: RateType | null;
  period_rate?: number | null;
  desired_total?: number | null;
  monthly_interest_amount?: number | null;
  created_at: string;
  people?: Pick<Person, 'id' | 'name' | 'phone'> | null;
}

export interface Installment {
  id: string;
  loan_id: string;
  number: number;
  due_date: string;
  amount: number;
  principal_part: number;
  interest_part: number;
  paid_amount: number;
  status: 'pending' | 'partial' | 'paid';
  paid_at: string | null;
}

/** Parcela com dados do empréstimo e da pessoa (consultas do painel). */
export interface InstallmentWithLoan extends Installment {
  loans: {
    id: string;
    status: LoanStatus;
    installments_count: number;
    person_id: string;
    people: { id: string; name: string; phone: string | null } | null;
  };
}

export interface Payment {
  id: string;
  loan_id: string;
  amount: number;
  paid_at: string;
  installment_id: string | null;
  method: string | null;
  notes: string | null;
  created_at: string;
}

export type LoanEventKind = 'edit' | 'renegotiate' | 'topup' | 'payoff';

/** Histórico de alterações do empréstimo. */
export interface LoanEvent {
  id: string;
  loan_id: string;
  kind: LoanEventKind;
  summary: string;
  created_at: string;
}

/** Tipo de cobrança: lembrete antes, no dia do vencimento, atraso ou envio avulso. */
export type ChargeKind = 'lembrete' | 'vencimento' | 'atraso' | 'manual';

export interface MessageLog {
  id: string;
  person_id: string | null;
  loan_id: string | null;
  installment_id: string | null;
  kind: ChargeKind | null;
  channel: 'whatsapp_link' | 'whatsapp_api';
  phone: string | null;
  message: string;
  status: string;
  created_at: string;
}

export const INTEREST_LABEL: Record<InterestType, string> = {
  none: 'Sem juros',
  simple: 'Juros simples',
  compound: 'Juros compostos (Price)',
};

export const LOAN_STATUS_LABEL: Record<LoanStatus, string> = {
  active: 'Em aberto',
  paid: 'Quitado',
  cancelled: 'Cancelado',
};

export function installmentOpen(i: Pick<Installment, 'amount' | 'paid_amount'>): number {
  return Math.max(0, Math.round((Number(i.amount) - Number(i.paid_amount)) * 100) / 100);
}

export interface Guarantee {
  id: string;
  organization_id: string;
  loan_id: string;
  path: string;
  name: string;
  mime: string;
  size: number;
  description: string | null;
  created_at: string;
}
