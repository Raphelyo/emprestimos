-- =====================================================================
-- Ajustes para rodar 100% no plano gratuito
-- =====================================================================
-- 1) Senha temporária: contas criadas pelo administrador (ou pelo dono da
--    empresa) recebem uma senha provisória e precisam trocá-la no 1º acesso.
-- 2) Tabela "health": leitura pública e minúscula, usada pelo GitHub Action
--    "keepalive" para o projeto gratuito não ser pausado por inatividade.
-- 3) WhatsApp automático (Meta, pago): garante que NADA fique agendado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Troca obrigatória de senha
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

-- O próprio usuário limpa o aviso depois de definir a nova senha no app.
create or replace function public.clear_must_change_password()
returns void language sql security definer set search_path = public as $$
  update public.profiles set must_change_password = false where user_id = auth.uid();
$$;

revoke execute on function public.clear_must_change_password() from public, anon;
grant execute on function public.clear_must_change_password() to authenticated;

-- ---------------------------------------------------------------------
-- 2) Health check (somente leitura, sem nenhum dado de clientes)
-- ---------------------------------------------------------------------
create table if not exists public.health (
  id         int primary key default 1 check (id = 1),
  status     text not null default 'ok',
  checked_at timestamptz not null default now()
);
insert into public.health (id) values (1) on conflict (id) do nothing;

alter table public.health enable row level security;
drop policy if exists health_read on public.health;
create policy health_read on public.health for select to anon, authenticated using (true);
revoke all on public.health from anon, authenticated;
grant select on public.health to anon, authenticated;

-- Alternativa por RPC: POST /rest/v1/rpc/ping
create or replace function public.ping()
returns text language sql stable security definer set search_path = public as $$
  select status from public.health where id = 1;
$$;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) WhatsApp automático desligado: remove o agendamento, se existir.
--    (Para ligar no futuro, veja a seção "WhatsApp automático" do README.)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'send-due-reminders';
  end if;
end $$;
