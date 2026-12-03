import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { todayISO } from './format';
import { supabase } from './supabase';
import type { Organization, Profile } from './types';

export type AccessState = 'loading' | 'signed_out' | 'super_admin' | 'active' | 'blocked';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  organization: Organization | null;
  access: AccessState;
  /** Motivo do bloqueio (para a tela de acesso bloqueado). */
  blockedReason: string | null;
  /** Dono da empresa (o administrador do sistema conta como dono da própria empresa). */
  isOwner: boolean;
  /** Administrador do sistema (vê o menu Clientes). */
  isSuperAdmin: boolean;
  /** Entrou com senha temporária: deve definir uma nova senha antes de tudo. */
  mustChangePassword: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function computeAccess(profile: Profile | null, org: Organization | null): { access: AccessState; reason: string | null } {
  if (!profile) return { access: 'blocked', reason: 'Seu usuário ainda não foi vinculado a uma empresa.' };
  if (profile.status !== 'active') return { access: 'blocked', reason: 'Seu usuário está bloqueado.' };
  // Administrador sem empresa própria: só o painel de clientes.
  if (profile.role === 'super_admin' && !org) return { access: 'super_admin', reason: null };
  if (profile.role === 'super_admin' && org) return { access: 'active', reason: null };
  if (!org) return { access: 'blocked', reason: 'Seu usuário ainda não foi vinculado a uma empresa.' };
  if (org.status !== 'active') return { access: 'blocked', reason: 'O acesso da sua empresa está bloqueado.' };
  if (org.access_until && org.access_until < todayISO())
    return { access: 'blocked', reason: 'O período de acesso da sua empresa expirou.' };
  return { access: 'active', reason: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [access, setAccess] = useState<AccessState>('loading');
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const lastTouch = useRef(0);

  const load = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setOrganization(null);
      setAccess('signed_out');
      setBlockedReason(null);
      return;
    }
    const { data: prof, error } = await supabase
      .from('profiles')
      .select('user_id, organization_id, role, full_name, email, phone, status, last_seen_at, must_change_password')
      .eq('user_id', s.user.id)
      .maybeSingle();
    if (error) {
      // Erro de rede: mantém o estado atual se já havia carregado.
      setAccess((prev) => (prev === 'loading' ? 'blocked' : prev));
      setBlockedReason('Não foi possível verificar seu acesso. Verifique sua internet.');
      return;
    }
    let org: Organization | null = null;
    if (prof?.organization_id) {
      const { data } = await supabase
        .from('organizations')
        .select('id, name, status, plan, access_until')
        .eq('id', prof.organization_id)
        .maybeSingle();
      org = (data as Organization) ?? null;
    }
    setProfile((prof as Profile) ?? null);
    setOrganization(org);
    const result = computeAccess((prof as Profile) ?? null, org);
    setAccess(result.access);
    setBlockedReason(result.reason);

    // Registra "último acesso" no máximo a cada 5 minutos.
    if (Date.now() - lastTouch.current > 5 * 60 * 1000) {
      lastTouch.current = Date.now();
      supabase.rpc('touch_last_seen').then(() => undefined);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      load(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION') {
        // Evita chamar o Supabase dentro do callback (recomendação da biblioteca).
        setTimeout(() => load(s), 0);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [load]);

  // Revalida o acesso quando o app volta ao primeiro plano e a cada 5 minutos.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') supabase.auth.getSession().then(({ data }) => load(data.session));
    });
    const timer = setInterval(() => {
      supabase.auth.getSession().then(({ data }) => data.session && load(data.session));
    }, 5 * 60 * 1000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [load]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await load(data.session);
  }, [load]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    await load(null);
  }, [load]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      organization,
      access,
      blockedReason,
      isOwner: profile?.role === 'owner' || (profile?.role === 'super_admin' && !!organization),
      isSuperAdmin: profile?.role === 'super_admin',
      mustChangePassword: !!session && !!profile?.must_change_password,
      refresh,
      signOut,
    }),
    [session, profile, organization, access, blockedReason, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
