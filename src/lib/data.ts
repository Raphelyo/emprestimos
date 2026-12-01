import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { supabase, translateError } from './supabase';
import type { InstallmentWithLoan, Loan, Person } from './types';
import { DEFAULT_MESSAGE_TEMPLATE } from './whatsapp';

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
  'loans!inner(id, direction, status, installments_count, person_id, people(id, name, phone))';

/** Parcelas em aberto de empréstimos ativos. */
export async function fetchOpenInstallments(): Promise<InstallmentWithLoan[]> {
  const res = await supabase
    .from('installments')
    .select(INSTALLMENT_WITH_LOAN)
    .neq('status', 'paid')
    .eq('loans.status', 'active')
    .order('due_date', { ascending: true })
    .limit(2000);
  return (check(res) ?? []) as unknown as InstallmentWithLoan[];
}

export async function fetchPeople(): Promise<Person[]> {
  const res = await supabase.from('people').select('*').order('name').limit(5000);
  return (check(res) ?? []) as Person[];
}

export async function fetchLoans(): Promise<Loan[]> {
  const res = await supabase
    .from('loans')
    .select('*, people(id, name, phone)')
    .order('created_at', { ascending: false })
    .limit(5000);
  return (check(res) ?? []) as Loan[];
}

export interface OrgSettings {
  organization_id: string;
  message_template: string | null;
  auto_whatsapp: boolean;
  reminder_days_before: number;
}

export async function fetchSettings(): Promise<OrgSettings | null> {
  const res = await supabase.from('org_settings').select('*').maybeSingle();
  return check(res) as OrgSettings | null;
}

export async function fetchMessageTemplate(): Promise<string> {
  try {
    const s = await fetchSettings();
    return s?.message_template?.trim() || DEFAULT_MESSAGE_TEMPLATE;
  } catch {
    return DEFAULT_MESSAGE_TEMPLATE;
  }
}

export async function logWhatsappMessage(entry: {
  person_id: string | null;
  loan_id: string | null;
  installment_id: string | null;
  phone: string | null;
  message: string;
}) {
  await supabase.from('message_log').insert({ ...entry, channel: 'whatsapp_link', status: 'opened' });
}
