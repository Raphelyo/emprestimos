import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured = Boolean(url && anonKey);

const isWeb = Platform.OS === 'web';

export const supabase = createClient(url || 'https://nao-configurado.supabase.co', anonKey || 'nao-configurado', {
  auth: {
    // No navegador usa o localStorage padrão; no celular, AsyncStorage.
    storage: isWeb ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Necessário no navegador para os links de convite / redefinição de senha.
    detectSessionInUrl: isWeb,
  },
});

// No celular, renova o token só com o app em primeiro plano.
if (!isWeb) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Traduz mensagens de erro comuns do Supabase para o português. */
export function translateError(err: unknown): string {
  const msg = typeof err === 'string' ? err : (err as { message?: string })?.message ?? 'Erro desconhecido';
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(msg)) return 'E-mail ainda não confirmado. Verifique sua caixa de entrada.';
  if (/Password should be at least/i.test(msg)) return 'A senha deve ter pelo menos 6 caracteres.';
  if (/row-level security|permission denied/i.test(msg))
    return 'Sem permissão para esta ação (acesso bloqueado ou expirado?).';
  if (/Failed to fetch|Network request failed/i.test(msg)) return 'Sem conexão com o servidor. Verifique sua internet.';
  if (/violates foreign key constraint.*loans/i.test(msg))
    return 'Não é possível excluir: existem empréstimos ligados a esta pessoa.';
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  return msg;
}

/** Chama uma Edge Function e devolve o JSON, lançando erro legível. */
export async function callFunction<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = await ctx.json();
        if (j?.error) detail = j.error;
      } catch {
        /* ignora */
      }
    }
    throw new Error(detail);
  }
  return data as T;
}

/** Endereço da tela "Criar senha" usado nos e-mails de convite e de redefinição. */
export function passwordRedirectUrl(): string | undefined {
  const site = process.env.EXPO_PUBLIC_SITE_URL;
  if (site) return site.replace(/\/$/, '') + '/definir-senha';
  if (isWeb && typeof window !== 'undefined') return window.location.origin + '/definir-senha';
  return undefined;
}
