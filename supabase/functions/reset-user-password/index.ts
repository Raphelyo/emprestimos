// Edge Function: reset-user-password
// Gera uma NOVA SENHA TEMPORÁRIA para um usuário (sem e-mail). A senha é
// devolvida UMA vez para quem pediu repassar pelo WhatsApp; no próximo acesso
// o usuário é obrigado a criar a própria senha.
//
// Quem pode chamar:
//   - super_admin: { "organization_id": "..." }  -> dono (owner) da empresa
//                  { "user_id": "..." }          -> qualquer usuário que não seja super_admin
//   - dono (owner) de empresa ativa: { "user_id": "..." } -> funcionário (member) da própria empresa
//
// Resposta: { ok, user_id, email, full_name, phone, temp_password }
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Senha temporária legível (sem 0/O, 1/l/I), ex.: "Kp7m-Xq3r-Za9w". */
function tempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ProfileRow {
  user_id: string;
  organization_id: string | null;
  role: string;
  status: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1) Quem está chamando?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Não autenticado' }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: 'Sessão inválida' }, 401);

  const { data: caller } = await admin
    .from('profiles')
    .select('role, status, organization_id, organizations(status, access_until)')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (!caller || caller.status !== 'active') return json({ error: 'Acesso negado' }, 403);

  let body: Record<string, string | undefined>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const userId = (body.user_id ?? '').trim();
  const orgId = (body.organization_id ?? '').trim();

  const cols = 'user_id, organization_id, role, status, full_name, email, phone';
  let target: ProfileRow | null = null;

  if (caller.role === 'super_admin') {
    if (orgId) {
      const { data } = await admin
        .from('profiles')
        .select(cols)
        .eq('organization_id', orgId)
        .eq('role', 'owner')
        .order('created_at')
        .limit(1)
        .maybeSingle();
      target = data as ProfileRow | null;
    } else if (userId) {
      const { data } = await admin.from('profiles').select(cols).eq('user_id', userId).maybeSingle();
      target = data as ProfileRow | null;
    }
    if (!target) return json({ error: 'Usuário não encontrado' }, 404);
    if (target.role === 'super_admin') return json({ error: 'Não é possível redefinir a senha de um administrador por aqui' }, 403);
  } else if (caller.role === 'owner') {
    // deno-lint-ignore no-explicit-any
    const org = (caller as any).organizations as { status: string; access_until: string | null } | null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const active = !!org && org.status === 'active' && (!org.access_until || org.access_until >= today);
    if (!active) return json({ error: 'O acesso da sua empresa está bloqueado ou vencido' }, 403);
    if (!userId) return json({ error: 'Informe o usuário' }, 400);
    const { data } = await admin.from('profiles').select(cols).eq('user_id', userId).maybeSingle();
    target = data as ProfileRow | null;
    if (!target || target.organization_id !== caller.organization_id || target.role !== 'member') {
      return json({ error: 'Funcionário não encontrado' }, 404);
    }
  } else {
    return json({ error: 'Acesso negado' }, 403);
  }

  // 2) Nova senha temporária + troca obrigatória no próximo acesso
  const password = tempPassword();
  const { error: updErr } = await admin.auth.admin.updateUserById(target.user_id, { password, email_confirm: true });
  if (updErr) return json({ error: 'Erro ao redefinir a senha: ' + updErr.message }, 500);

  const { error: profErr } = await admin.from('profiles').update({ must_change_password: true }).eq('user_id', target.user_id);
  if (profErr) return json({ error: 'Erro ao atualizar perfil: ' + profErr.message }, 500);

  if (caller.role === 'super_admin') {
    await admin.from('admin_audit').insert({
      actor_id: userData.user.id,
      organization_id: target.organization_id,
      action: 'reset_password',
      details: { email: target.email },
    });
  }

  return json({
    ok: true,
    user_id: target.user_id,
    email: target.email,
    full_name: target.full_name,
    phone: target.phone,
    temp_password: password,
  });
});
