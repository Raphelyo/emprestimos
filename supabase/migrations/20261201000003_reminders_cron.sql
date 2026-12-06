-- =====================================================================
-- WhatsApp fase 2 — lembretes automáticos diários (DESLIGADO — opção paga)
-- =====================================================================
-- Agenda (pg_cron) uma chamada diária à Edge Function send-due-reminders.
-- A chamada só acontece se os segredos abaixo existirem no Vault:
--   project_url  -> https://SEU-PROJETO.supabase.co
--   cron_secret  -> uma senha longa qualquer (igual ao segredo CRON_SECRET da função)
-- Veja o passo a passo no README (seção "WhatsApp automático").
-- Mesmo agendada, a função não envia nada se os segredos do WhatsApp
-- Business não estiverem configurados, nem para empresas que não
-- ativaram o envio automático nas Configurações.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.invoke_due_reminders()
returns void language plpgsql security definer set search_path = public, vault, net as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if v_url is null or v_secret is null then
    raise notice 'Lembretes automáticos não configurados (project_url/cron_secret ausentes no Vault).';
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/send-due-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  );
end $$;

revoke execute on function public.invoke_due_reminders() from public, anon, authenticated;

-- NÃO agendado de propósito: a API oficial do WhatsApp (Meta) é paga.
-- Para ligar no futuro (veja o README, "WhatsApp automático"), rode no SQL Editor:
--   select cron.schedule('send-due-reminders', '0 12 * * *', $$select public.invoke_due_reminders();$$);
