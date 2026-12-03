// Edge Function: send-due-reminders  (WhatsApp fase 2 — DESLIGADA: opção PAGA para o futuro)
//
// A API oficial do WhatsApp (Meta) cobra por mensagem. Por isso esta função:
//   - NÃO precisa ser publicada agora;
//   - NÃO é agendada (o pg_cron não chama esta função — veja a migration *_free_plan.sql);
//   - só envia se o segredo WHATSAPP_AUTO_ENABLED = "true" existir (chave de liga/desliga).
//
// Chamada uma vez por dia pelo pg_cron (veja a migration *_reminders_cron.sql).
// Envia lembretes de parcelas a vencer pela API oficial do WhatsApp Business
// (Cloud API da Meta), usando um MODELO DE MENSAGEM APROVADO pela Meta.
//
// Segredos necessários (Supabase > Edge Functions > Secrets):
//   WHATSAPP_AUTO_ENABLED     "true" para ligar (qualquer outro valor = desligado)
//   CRON_SECRET               senha igual à gravada no Vault (cron_secret)
//   WHATSAPP_TOKEN            token de acesso permanente da Meta
//   WHATSAPP_PHONE_NUMBER_ID  ID do número de telefone na Meta
//   WHATSAPP_TEMPLATE_NAME    nome do modelo aprovado (ex.: lembrete_parcela)
//   WHATSAPP_TEMPLATE_LANG    opcional, padrão pt_BR
//
// O modelo aprovado deve ter 3 variáveis no corpo, nesta ordem:
//   {{1}} = nome, {{2}} = valor da parcela, {{3}} = data de vencimento
//
// Se qualquer segredo do WhatsApp faltar, a função NÃO envia nada e responde "skipped".
// Só envia para empresas ativas que ligaram "Envio automático" nas Configurações.
import { createClient } from 'npm:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDate = (iso: string) => iso.split('-').reverse().join('/');

function normalizePhone(phone: string | null): string | null {
  if (!phone) return null;
  const d = phone.replace(/\D/g, '').replace(/^0+/, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  if (d.length === 10 || d.length === 11) return '55' + d;
  return null;
}

function todayInBrazil(): string {
  // Data de hoje no fuso de Brasília (aaaa-mm-dd)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return json({ error: 'Não autorizado' }, 401);
  }

  if (Deno.env.get('WHATSAPP_AUTO_ENABLED') !== 'true') {
    return json({ skipped: true, reason: 'Envio automático desligado (WHATSAPP_AUTO_ENABLED)' });
  }

  const token = Deno.env.get('WHATSAPP_TOKEN');
  const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  const templateName = Deno.env.get('WHATSAPP_TEMPLATE_NAME');
  const templateLang = Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'pt_BR';
  if (!token || !phoneNumberId || !templateName) {
    return json({ skipped: true, reason: 'WhatsApp Business não configurado' });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const today = todayInBrazil();

  const { data: settings, error: setErr } = await admin
    .from('org_settings')
    .select('organization_id, reminder_days_before, organizations!inner(status, access_until)')
    .eq('auto_whatsapp', true)
    .eq('organizations.status', 'active');
  if (setErr) return json({ error: setErr.message }, 500);

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const s of settings ?? []) {
    // deno-lint-ignore no-explicit-any
    const org = (s as any).organizations as { access_until: string | null };
    if (org.access_until && org.access_until < today) continue;

    const target = addDays(today, s.reminder_days_before ?? 1);
    const { data: insts, error } = await admin
      .from('installments')
      .select('id, number, amount, paid_amount, due_date, loan_id, loans!inner(direction, status, installments_count, person_id, people(name, phone))')
      .eq('organization_id', s.organization_id)
      .eq('due_date', target)
      .neq('status', 'paid')
      .eq('loans.direction', 'lent')
      .eq('loans.status', 'active');
    if (error) continue;

    for (const inst of insts ?? []) {
      // deno-lint-ignore no-explicit-any
      const loan = (inst as any).loans as { person_id: string; people: { name: string; phone: string | null } };
      const phone = normalizePhone(loan.people?.phone ?? null);
      const due = Number(inst.amount) - Number(inst.paid_amount);

      // Evita duplicar: já enviado hoje para esta parcela?
      const { count } = await admin
        .from('message_log')
        .select('id', { count: 'exact', head: true })
        .eq('installment_id', inst.id)
        .eq('channel', 'whatsapp_api')
        .gte('created_at', today + 'T00:00:00-03:00');
      if ((count ?? 0) > 0) continue;

      const text = `Lembrete: ${loan.people?.name}, parcela de ${brl.format(due)} vence em ${fmtDate(inst.due_date)}.`;
      const base = {
        organization_id: s.organization_id,
        person_id: loan.person_id,
        loan_id: inst.loan_id,
        installment_id: inst.id,
        channel: 'whatsapp_api',
        phone,
        message: text,
      };

      if (!phone) {
        skipped++;
        await admin.from('message_log').insert({ ...base, status: 'skipped', error: 'Telefone inválido ou ausente' });
        continue;
      }

      const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: (loan.people?.name ?? '').split(' ')[0] || 'cliente' },
                  { type: 'text', text: brl.format(due) },
                  { type: 'text', text: fmtDate(inst.due_date) },
                ],
              },
            ],
          },
        }),
      });

      if (res.ok) {
        sent++;
        await admin.from('message_log').insert({ ...base, status: 'sent' });
      } else {
        failed++;
        const errText = (await res.text()).slice(0, 500);
        await admin.from('message_log').insert({ ...base, status: 'failed', error: errText });
      }
    }
  }

  return json({ ok: true, date: today, sent, failed, skipped });
});
