// Edge Function: invite-member
// O dono (owner) de uma empresa ativa cadastra um funcionário (member) com uma
// SENHA TEMPORÁRIA (sem e-mail). A senha é devolvida uma vez para o dono
// repassar pelo WhatsApp; no primeiro acesso o funcionário cria a própria senha.
//
// Corpo (JSON): { "full_name": "Fulano", "email": "fulano@exemplo.com" }
// Resposta: { ok, user_id, email, temp_password }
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Não autenticado' }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: 'Sessão inválida' }, 401);

  const { data: caller } = await admin
    .from('profiles')
    .select('role, status, organization_id, organizations(status, access_until)')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  // deno-lint-ignore no-explicit-any
  const org = (caller as any)?.organizations as { status: string; access_until: string | null } | null;
  const today = new Date().toISOString().slice(0, 10);
  const active = !!org && org.status === 'active' && (!org.access_until || org.access_until >= today);
  if (!caller || caller.role !== 'owner' || caller.status !== 'active' || !active) {
    return json({ error: 'Apenas o dono de uma empresa ativa pode convidar funcionários' }, 403);
  }

  let body: Record<string, string | undefined>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const fullName = (body.full_name ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  if (!fullName) return json({ error: 'Informe o nome' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'E-mail inválido' }, 400);

  const password = tempPassword();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createErr || !created.user) {
    const msg = /already|registered|exists/i.test(createErr?.message ?? '')
      ? 'Este e-mail já possui cadastro.'
      : 'Erro ao criar usuário: ' + createErr?.message;
    return json({ error: msg }, 400);
  }

  const { error: profErr } = await admin.from('profiles').upsert(
    {
      user_id: created.user.id,
      organization_id: caller.organization_id,
      role: 'member',
      full_name: fullName,
      email,
      status: 'active',
      must_change_password: true,
    },
    { onConflict: 'user_id' },
  );
  if (profErr) return json({ error: 'Erro ao criar perfil: ' + profErr.message }, 500);

  return json({ ok: true, user_id: created.user.id, email, temp_password: password });
});
