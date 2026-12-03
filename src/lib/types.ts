import type { InterestType } from './interest';
import type { CalcMode, Periodicity, RateType } from './loanMath';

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

export type Direction = 'lent' | 'borrowed';
export type LoanStatus = 'active' | 'paid' | 'cancelled';

export interface Loan {
  id: string;
  person_id: string;
  direction: Direction;
  principal: number;
  interest_type: InterestType;
  monthly_rate: number;
  installments_count: number;
  start_date: string;
  first_due_date: string;
  total_amount: number;
  status: LoanStatus;
  notes: string | null;
  /** Parâmetros da simulação (migration 20261203000001). */
  calc_mode?: CalcMode;
  periodicity?: Periodicity;
  rate_type?: RateType | null;
  period_rate?: number | null;
  desired_total?: number | null;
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
    direction: Direction;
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
  method: string | null;
  notes: string | null;
  created_at: string;
}

export interface MessageLog {
  id: string;
  person_id: string | null;
  loan_id: string | null;
  channel: 'whatsapp_link' | 'whatsapp_api';
  phone: string | null;
  message: string;
  status: string;
  created_at: string;
}

export const DIRECTION_LABEL: Record<Direction, string> = {
  lent: 'Emprestei (a receber)',
  borrowed: 'Peguei emprestado (a pagar)',
};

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
