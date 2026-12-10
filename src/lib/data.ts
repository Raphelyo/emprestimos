import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { todayISO } from './format';
import { DEFAULT_RULES, monthRange, type ChargeRules, type InstallmentLite } from './loans';
import { installmentRowsForDb, loanFieldsFromSimulation, type Simulation } from './loanMath';
import { supabase, translateError } from './supabase';
import type { ExportData } from './report';
import type { ChargeKind, Installment, InstallmentWithLoan, Loan, LoanEvent, MessageLog, Payment, Person } from './types';
import { DEFAULT_OVERDUE_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, normalizeBRPhone } from './whatsapp';

/** Carrega dados ao abrir a tela (e ao voltar para ela). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fnRef.current());
    } catch (e) {
      setError(translateError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload, ...deps]),
  );

  return { data, loading, error, reload, setData };
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

const INSTALLMENT_WITH_LOAN =
  'id, loan_id, number, due_date, amount, principal_part, interest_part, paid_amount, status, paid_at, ' +
  'loans!inner(id, status, installments_count, person_id, people(id, name, phone))';

/** Parcelas em aberto de empréstimos ativos (ordenadas por vencimento). */
export async function fetchOpenInstallments(): Promise<InstallmentWithLoan[]> {
  const res = await supabase
    .from('installments')
    .select(INSTALLMENT_WITH_LOAN)
    .neq('status', 'paid')
    .eq('loans.status', 'active')
    .order('due_date', { ascending: true })
    .limit(5000);
  return (check(res) ?? []) as unknown as InstallmentWithLoan[];
}

/** Quanto falta receber de cada empréstimo (a partir das parcelas em aberto). */
export function remainingByLoan(list: InstallmentWithLoan[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of list) m.set(i.loan_id, Math.round(((m.get(i.loan_id) ?? 0) + Number(i.amount) - Number(i.paid_amount)) * 100) / 100);
  return m;
}

// ---------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------

export async function fetchDashboard() {
  const today = todayISO();
  const { start, end } = monthRange(today);
  const [open, loans, pays] = await Promise.all([
    fetchOpenInstallments(),
    supabase.from('loans').select('id, principal, total_amount').eq('status', 'active').limit(10000),
    supabase.from('payments').select('amount').gte('paid_at', start).lte('paid_at', end).limit(10000),
  ]);
  return {
    today,
    open,
    activeLoans: (check(loans) ?? []) as Pick<Loan, 'id' | 'principal' | 'total_amount'>[],
    monthPayments: (check(pays) ?? []) as { amount: number }[],
  };
}

// ---------------------------------------------------------------------------
// Empréstimos
// ---------------------------------------------------------------------------

export type LoanWithInstallments = Loan & {
  installments: InstallmentLite[];
  guarantees: { count: number }[];
};

export async function fetchLoansWithInstallments(): Promise<LoanWithInstallments[]> {
  const res = await supabase
    .from('loans')
    .select('*, people(id, name, phone), installments(id, number, due_date, amount, paid_amount, status), guarantees(count)')
    .order('created_at', { ascending: false })
    .limit(5000);
  return (check(res) ?? []) as unknown as LoanWithInstallments[];
}

export async function fetchLoanDetail(id: string) {
  const [l, i, events] = await Promise.all([
    supabase.from('loans').select('*, people(id, name, phone)').eq('id', id).single(),
    supabase.from('installments').select('*').eq('loan_id', id).order('number'),
    fetchLoanEvents(id),
  ]);
  return { loan: check(l) as Loan, installments: (check(i) ?? []) as Installment[], events };
}

/** Cria (ou reaproveita, pelo nome) o cliente e grava o empréstimo com as parcelas. */
export async function saveSimulatedLoan(sim: Simulation, client: { name: string; phone: string; notes?: string }): Promise<string> {
  const name = client.name.trim().replace(/\s+/g, ' ');
  const phone = client.phone.trim() || null;
  const found = await supabase.from('people').select('id, phone').ilike('name', name.replace(/[%_\\]/g, '\\$&')).limit(1);
  let personId: string;
  const existing = (check(found) ?? [])[0] as { id: string; phone: string | null } | undefined;
  if (existing) {
    personId = existing.id;
    if (phone && normalizeBRPhone(phone) !== normalizeBRPhone(existing.phone)) {
      await supabase.from('people').update({ phone }).eq('id', personId);
    }
  } else {
    const ins = await supabase.from('people').insert({ name, phone }).select('id').single();
    personId = (check(ins) as { id: string }).id;
  }
  const res = await supabase.rpc('create_loan', {
    p_loan: { ...loanFieldsFromSimulation(sim), person_id: personId, start_date: todayISO(), notes: client.notes?.trim() || null },
    p_installments: installmentRowsForDb(sim),
  });
  return check(res) as string;
}

export async function receiveInstallment(installmentId: string, amount: number, paidAt: string) {
  const { error } = await supabase.rpc('receive_installment', {
    p_installment_id: installmentId,
    p_amount: Math.round(amount * 100) / 100,
    p_paid_at: paidAt,
  });
  if (error) throw new Error(error.message);
}

export async function undoInstallment(installmentId: string) {
  const { error } = await supabase.rpc('undo_installment', { p_installment_id: installmentId });
  if (error) throw new Error(error.message);
}

/** Corrige nome/WhatsApp do cliente, observações e data do empréstimo. */
export async function updateLoanInfo(
  loanId: string,
  info: { name: string; phone: string; notes: string; startDate: string },
) {
  const { error } = await supabase.rpc('update_loan_info', {
    p_loan_id: loanId,
    p_name: info.name,
    p_phone: info.phone,
    p_notes: info.notes,
    p_start_date: info.startDate,
  });
  if (error) throw new Error(error.message);
}

/** Troca as parcelas em aberto pelas da nova simulação (extra = dinheiro novo emprestado). */
export async function renegotiateLoan(loanId: string, sim: Simulation, extra: number, summary: string) {
  const { error } = await supabase.rpc('renegotiate_loan', {
    p_loan_id: loanId,
    p_loan: loanFieldsFromSimulation(sim),
    p_installments: installmentRowsForDb(sim),
    p_extra: Math.round(extra * 100) / 100,
    p_summary: summary,
  });
  if (error) throw new Error(error.message);
}

/** Quitação antecipada: recebe `amount` (com desconto, se menor que o saldo). */
export async function payoffLoan(loanId: string, amount: number, paidAt: string, summary: string) {
  const { error } = await supabase.rpc('payoff_loan', {
    p_loan_id: loanId,
    p_amount: Math.round(amount * 100) / 100,
    p_paid_at: paidAt,
    p_summary: summary,
  });
  if (error) throw new Error(error.message);
}

export async function fetchLoanEvents(loanId: string): Promise<LoanEvent[]> {
  const res = await supabase
    .from('loan_events')
    .select('id, loan_id, kind, summary, created_at')
    .eq('loan_id', loanId)
    .order('created_at', { ascending: false })
    .limit(100);
  // Banco ainda sem a atualização: sem histórico, sem erro.
  if (res.error) return [];
  return (res.data ?? []) as LoanEvent[];
}

/** Exclui o empréstimo e os arquivos de garantia dele. */
export async function deleteLoan(loanId: string) {
  const g = await supabase.from('guarantees').select('path').eq('loan_id', loanId);
  const paths = ((check(g) ?? []) as { path: string }[]).map((x) => x.path);
  if (paths.length) {
    const { error } = await supabase.storage.from('garantias').remove(paths);
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from('loans').delete().eq('id', loanId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Cobranças
// ---------------------------------------------------------------------------

export interface OrgSettings {
  organization_id: string;
  reminder_days_before: number;
  remind_on_due_date: boolean;
  overdue_every_days: number;
  template_reminder: string | null;
  template_overdue: string | null;
  message_template: string | null;
}

export interface ChargeSettings {
  rules: ChargeRules;
  templateReminder: string;
  templateOverdue: string;
}

export async function fetchChargeSettings(): Promise<ChargeSettings> {
  const res = await supabase.from('org_settings').select('*').maybeSingle();
  const s = check(res) as OrgSettings | null;
  return {
    rules: {
      daysBefore: s?.reminder_days_before ?? DEFAULT_RULES.daysBefore,
      onDueDate: s?.remind_on_due_date ?? DEFAULT_RULES.onDueDate,
      overdueEvery: s?.overdue_every_days ?? DEFAULT_RULES.overdueEvery,
    },
    templateReminder: s?.template_reminder?.trim() || s?.message_template?.trim() || DEFAULT_REMINDER_TEMPLATE,
    templateOverdue: s?.template_overdue?.trim() || DEFAULT_OVERDUE_TEMPLATE,
  };
}

export async function saveChargeSettings(orgId: string, s: ChargeSettings) {
  const { error } = await supabase.from('org_settings').upsert({
    organization_id: orgId,
    reminder_days_before: s.rules.daysBefore,
    remind_on_due_date: s.rules.onDueDate,
    overdue_every_days: s.rules.overdueEvery,
    template_reminder: s.templateReminder.trim() || null,
    template_overdue: s.templateOverdue.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export type MessageLogRow = MessageLog & { people: { name: string } | null };

export async function fetchMessageLog(limit = 300): Promise<MessageLogRow[]> {
  const res = await supabase
    .from('message_log')
    .select('id, person_id, loan_id, installment_id, kind, channel, phone, message, status, created_at, people(name)')
    .order('created_at', { ascending: false })
    .limit(limit);
  return (check(res) ?? []) as unknown as MessageLogRow[];
}

export async function logWhatsappMessage(entry: {
  person_id: string | null;
  loan_id: string | null;
  installment_id: string | null;
  phone: string | null;
  message: string;
  kind: ChargeKind;
}) {
  const { error } = await supabase.from('message_log').insert({ ...entry, channel: 'whatsapp_link', status: 'opened' });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Exportação (planilha / PDF)
// ---------------------------------------------------------------------------

/** Lê uma tabela inteira em páginas (o Supabase devolve no máximo 1.000 linhas por consulta). */
async function fetchAllRows<T>(table: string, select: string, orderBy: string): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await supabase
      .from(table)
      .select(select)
      .order(orderBy, { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    const rows = (check(res) ?? []) as unknown as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** Todos os dados da empresa para exportar. */
export async function fetchExportData(orgName: string): Promise<ExportData> {
  const [people, loans, installments, payments, guarantees] = await Promise.all([
    fetchAllRows<Person>('people', 'id, name, document, phone, email, address, notes, created_at', 'created_at'),
    fetchAllRows<Loan>('loans', '*', 'created_at'),
    fetchAllRows<Installment>('installments', '*', 'due_date'),
    fetchAllRows<Payment>('payments', '*', 'paid_at'),
    fetchAllRows<ExportData['guarantees'][number]>('guarantees', 'id, loan_id, name, description, mime, size, created_at', 'created_at'),
  ]);
  return { orgName, people, loans, installments, payments, guarantees };
}
