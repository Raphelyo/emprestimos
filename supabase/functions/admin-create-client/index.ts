// Edge Function: admin-create-client
// Cria uma empresa cliente + usuário dono (owner) e envia o convite por e-mail.
// Somente o super_admin pode chamar. Usa a chave service_role (somente no servidor).
//
// Corpo (JSON):
// {
//   "organization_name": "Empresa X",
//   "owner_name": "Fulano",
//   "owner_email": "fulano@exemplo.com",
//   "owner_phone": "(11) 98765-4321",   // opcional
//   "plan": "mensal",                    // opcional
//   "access_until": "2027-01-31",        // opcional (aaaa-mm-dd)
//   "redirect_to": "https://seu-app.vercel.app/definir-senha" // opcional
// }
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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

  // 1) Quem está chamando?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Não autenticado' }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: 'Sessão inválida' }, 401);

  const { data: caller } = await admin
    .from('profiles')
    .select('role, status')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (!caller || caller.role !== 'super_admin' || caller.status !== 'active') {
    return json({ error: 'Acesso negado' }, 403);
  }

  // 2) Validação dos dados
  let body: Record<string, string | undefined>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const orgName = (body.organization_name ?? '').trim();
  const ownerName = (body.owner_name ?? '').trim();
  const ownerEmail = (body.owner_email ?? '').trim().toLowerCase();
  const ownerPhone = (body.owner_phone ?? '').trim() || null;
  const plan = (body.plan ?? '').trim() || 'mensal';
  const accessUntil = (body.access_until ?? '').trim() || null;
  const redirectTo = (body.redirect_to ?? '').trim() || Deno.env.get('SITE_URL') || undefined;

  if (!orgName) return json({ error: 'Informe o nome da empresa' }, 400);
  if (!ownerName) return json({ error: 'Informe o nome do responsável' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return json({ error: 'E-mail inválido' }, 400);
  if (accessUntil && !/^\d{4}-\d{2}-\d{2}$/.test(accessUntil)) return json({ error: 'Data de validade inválida' }, 400);

  // 3) Cria a empresa
  const { data: org, error: orgErr } = await admin
    .from('organizations')
    .insert({ name: orgName, plan, access_until: accessUntil, status: 'active' })
    .select('id')
    .single();
  if (orgErr || !org) return json({ error: 'Erro ao criar empresa: ' + orgErr?.message }, 500);

  // 4) Convida o dono por e-mail (ele define a própria senha)
  const { data: invite, error: invErr } = await admin.auth.admin.inviteUserByEmail(ownerEmail, {
    data: { full_name: ownerName },
    redirectTo,
  });
  if (invErr || !invite.user) {
    await admin.from('organizations').delete().eq('id', org.id);
    const msg = /already|registered|exists/i.test(invErr?.message ?? '')
      ? 'Este e-mail já possui cadastro.'
      : 'Erro ao enviar convite: ' + invErr?.message;
    return json({ error: msg }, 400);
  }

  // 5) Vincula o perfil à empresa como owner
  const { error: profErr } = await admin.from('profiles').upsert(
    {
      user_id: invite.user.id,
      organization_id: org.id,
      role: 'owner',
      full_name: ownerName,
      email: ownerEmail,
      phone: ownerPhone,
      status: 'active',
    },
    { onConflict: 'user_id' },
  );
  if (profErr) return json({ error: 'Erro ao criar perfil: ' + profErr.message }, 500);

  await admin.from('org_settings').upsert({ organization_id: org.id }, { onConflict: 'organization_id' });

  await admin.from('admin_audit').insert({
    actor_id: userData.user.id,
    organization_id: org.id,
    action: 'create_client',
    details: { organization_name: orgName, owner_email: ownerEmail, plan, access_until: accessUntil },
  });

  return json({ ok: true, organization_id: org.id, user_id: invite.user.id });
});
