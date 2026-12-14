import { addDaysISO, todayISO } from './format';
import { supabase } from './supabase';

export interface AdminClient {
  id: string;
  name: string;
  status: 'active' | 'blocked';
  plan: string;
  access_until: string | null;
  notes: string | null;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_phone: string | null;
  users_count: number;
  last_seen_at: string | null;
}

export async function fetchAdminClients(): Promise<AdminClient[]> {
  const { data, error } = await supabase.rpc('admin_list_clients');
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminClient[];
}

export const PLAN_OPTIONS = [
  { value: 'teste', label: 'Teste' },
  { value: 'mensal', label: 'Mensal' },
  { value: 'trimestral', label: 'Trimestral' },
  { value: 'anual', label: 'Anual' },
  { value: 'vitalicio', label: 'Vitalício' },
];

export function clientState(c: AdminClient): { label: string; tone: 'success' | 'danger' | 'warning' } {
  const today = todayISO();
  if (c.status === 'blocked') return { label: 'Bloqueado', tone: 'danger' };
  if (c.access_until && c.access_until < today) return { label: 'Expirado', tone: 'danger' };
  if (c.access_until && c.access_until <= addDaysISO(today, 7)) return { label: 'Vence em breve', tone: 'warning' };
  return { label: 'Ativo', tone: 'success' };
}
