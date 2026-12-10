-- =====================================================================
-- CONTROLE DE EMPRÉSTIMOS — INSTALAÇÃO COMPLETA DO BANCO (Supabase)
-- =====================================================================
-- Como usar: Supabase > SQL Editor > New query > cole TODO este arquivo
-- e clique em "Run". Deve terminar com "Success. No rows returned".
--
-- Pode ser executado de novo depois de uma atualização do sistema: cada
-- parte (migration) só é aplicada uma vez.
--
-- ARQUIVO GERADO AUTOMATICAMENTE por scripts/gerar-setup-sql.mjs a partir
-- de supabase/migrations/. Não edite à mão.
-- =====================================================================

create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version    text not null primary key,
  statements text[],
  name       text
);

-- ---------------------------------------------------------------------
-- 20261201000001_schema.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261201000001') then
    raise notice 'Já aplicada: 20261201000001_schema.sql';
    return;
  end if;
  execute $mig_20261201000001$
-- =====================================================================
-- Controle de Empréstimos — estrutura do banco (multi-empresa / SaaS)
-- =====================================================================
-- Papéis:
--   super_admin : dono do sistema (quem vende o app). Sem empresa.
--   owner       : dono da empresa cliente.
--   member      : funcionário da empresa cliente.
-- Cada tabela de negócio tem organization_id e é protegida por RLS.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Empresas clientes
-- ---------------------------------------------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) > 0),
  status        text not null default 'active' check (status in ('active', 'blocked')),
  plan          text not null default 'mensal',
  access_until  date,                       -- null = sem data de expiração
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Perfis de usuários (1:1 com auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  organization_id  uuid references public.organizations (id) on delete set null,
  role             text not null default 'member' check (role in ('super_admin', 'owner', 'member')),
  full_name        text,
  email            text,
  phone            text,
  status           text not null default 'active' check (status in ('active', 'blocked')),
  last_seen_at     timestamptz,
  created_at       timestamptz not null default now()
);
create index profiles_org_idx on public.profiles (organization_id);

-- Configurações editáveis pelo dono da empresa (modelo de mensagem etc.)
create table public.org_settings (
  organization_id       uuid primary key references public.organizations (id) on delete cascade,
  message_template      text,
  auto_whatsapp         boolean not null default false,  -- fase 2: envio automático
  reminder_days_before  int not null default 1 check (reminder_days_before between 0 and 30),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Funções auxiliares (SECURITY DEFINER para evitar recursão de RLS)
-- ---------------------------------------------------------------------
create or replace function public.current_org_id()
returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.profiles where user_id = auth.uid();
$$;

create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid();
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and role = 'super_admin' and status = 'active'
  );
$$;

-- Usuário ativo, empresa ativa e dentro da validade.
create or replace function public.has_active_access()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.profiles p
    join public.organizations o on o.id = p.organization_id
    where p.user_id = auth.uid()
      and p.status = 'active'
      and o.status = 'active'
      and (o.access_until is null or o.access_until >= (now() at time zone 'America/Sao_Paulo')::date)
  );
$$;

create or replace function public.is_org_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_active_access() and public.current_role_name() = 'owner';
$$;

-- ---------------------------------------------------------------------
-- Pessoas (tomadores / credores)
-- ---------------------------------------------------------------------
create table public.people (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name             text not null check (length(trim(name)) > 0),
  document         text,          -- CPF/CNPJ (opcional)
  phone            text,
  email            text,
  address          text,
  notes            text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index people_org_idx on public.people (organization_id, name);

-- ---------------------------------------------------------------------
-- Empréstimos
-- ---------------------------------------------------------------------
create table public.loans (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  person_id            uuid not null references public.people (id) on delete restrict,
  direction            text not null check (direction in ('lent', 'borrowed')),  -- lent = emprestei; borrowed = peguei
  principal            numeric(14, 2) not null check (principal > 0),
  interest_type        text not null check (interest_type in ('none', 'simple', 'compound')),
  monthly_rate         numeric(9, 4) not null default 0 check (monthly_rate >= 0 and monthly_rate <= 100), -- % ao mês
  installments_count   int not null check (installments_count between 1 and 600),
  start_date           date not null default current_date,
  first_due_date       date not null,
  total_amount         numeric(14, 2) not null check (total_amount > 0),
  status               text not null default 'active' check (status in ('active', 'paid', 'cancelled')),
  notes                text,
  created_by           uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index loans_org_idx on public.loans (organization_id, status);
create index loans_person_idx on public.loans (person_id);

-- ---------------------------------------------------------------------
-- Parcelas
-- ---------------------------------------------------------------------
create table public.installments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  loan_id          uuid not null references public.loans (id) on delete cascade,
  number           int not null check (number >= 1),
  due_date         date not null,
  amount           numeric(14, 2) not null check (amount >= 0),
  principal_part   numeric(14, 2) not null default 0,
  interest_part    numeric(14, 2) not null default 0,
  paid_amount      numeric(14, 2) not null default 0,
  status           text not null default 'pending' check (status in ('pending', 'partial', 'paid')),
  paid_at          date,
  unique (loan_id, number)
);
create index installments_org_due_idx on public.installments (organization_id, due_date) where status <> 'paid';

-- ---------------------------------------------------------------------
-- Pagamentos (totais ou parciais). São distribuídos nas parcelas
-- em ordem, pela função recalc_loan.
-- ---------------------------------------------------------------------
create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  loan_id          uuid not null references public.loans (id) on delete cascade,
  amount           numeric(14, 2) not null check (amount > 0),
  paid_at          date not null default current_date,
  method           text,          -- pix, dinheiro, transferência...
  notes            text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index payments_org_date_idx on public.payments (organization_id, paid_at);
create index payments_loan_idx on public.payments (loan_id);

-- ---------------------------------------------------------------------
-- Registro de mensagens (cobranças enviadas)
-- ---------------------------------------------------------------------
create table public.message_log (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  person_id        uuid references public.people (id) on delete set null,
  loan_id          uuid references public.loans (id) on delete set null,
  installment_id   uuid references public.installments (id) on delete set null,
  channel          text not null check (channel in ('whatsapp_link', 'whatsapp_api')),
  phone            text,
  message          text not null,
  status           text not null default 'opened' check (status in ('opened', 'sent', 'failed', 'skipped')),
  error            text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index message_log_org_idx on public.message_log (organization_id, created_at desc);

-- ---------------------------------------------------------------------
-- Auditoria do painel administrativo
-- ---------------------------------------------------------------------
create table public.admin_audit (
  id               bigint generated always as identity primary key,
  actor_id         uuid references auth.users (id) on delete set null,
  organization_id  uuid references public.organizations (id) on delete set null,
  action           text not null,
  details          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index admin_audit_org_idx on public.admin_audit (organization_id, created_at desc);

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger trg_org_updated before update on public.organizations for each row execute function public.set_updated_at();
create trigger trg_people_updated before update on public.people for each row execute function public.set_updated_at();
create trigger trg_loans_updated before update on public.loans for each row execute function public.set_updated_at();
create trigger trg_settings_updated before update on public.org_settings for each row execute function public.set_updated_at();

-- Impede trocar a empresa de um registro (organization_id é imutável).
create or replace function public.lock_organization_id()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id não pode ser alterado';
  end if;
  return new;
end $$;

create trigger trg_people_lock_org before update on public.people for each row execute function public.lock_organization_id();
create trigger trg_loans_lock_org before update on public.loans for each row execute function public.lock_organization_id();
create trigger trg_inst_lock_org before update on public.installments for each row execute function public.lock_organization_id();
create trigger trg_pay_lock_org before update on public.payments for each row execute function public.lock_organization_id();

-- Garante que registros filhos pertençam à mesma empresa do empréstimo/pessoa.
create or replace function public.check_same_org()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  parent_org uuid;
begin
  if tg_table_name = 'loans' then
    select organization_id into parent_org from public.people where id = new.person_id;
  elsif tg_table_name in ('installments', 'payments') then
    select organization_id into parent_org from public.loans where id = new.loan_id;
  end if;
  if parent_org is null or parent_org <> new.organization_id then
    raise exception 'Registro relacionado não pertence a esta empresa';
  end if;
  return new;
end $$;

create trigger trg_loans_same_org before insert or update of person_id on public.loans for each row execute function public.check_same_org();
create trigger trg_inst_same_org before insert or update of loan_id on public.installments for each row execute function public.check_same_org();
create trigger trg_pay_same_org before insert or update of loan_id on public.payments for each row execute function public.check_same_org();

-- ---------------------------------------------------------------------
-- Cria o perfil automaticamente quando um usuário é criado no Auth.
-- Empresa e papel são definidos depois, pela Edge Function (service role)
-- ou manualmente (seed.sql) — nunca pelo próprio usuário.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
$mig_20261201000001$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261201000001', 'schema');
  raise notice 'Aplicada: 20261201000001_schema.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261201000002_security_and_functions.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261201000002') then
    raise notice 'Já aplicada: 20261201000002_security_and_functions.sql';
    return;
  end if;
  execute $mig_20261201000002$
-- =====================================================================
-- Segurança (RLS) e funções do sistema
-- =====================================================================

alter table public.organizations enable row level security;
alter table public.profiles      enable row level security;
alter table public.org_settings  enable row level security;
alter table public.people        enable row level security;
alter table public.loans         enable row level security;
alter table public.installments  enable row level security;
alter table public.payments      enable row level security;
alter table public.message_log   enable row level security;
alter table public.admin_audit   enable row level security;

-- Usuários anônimos (não logados) não acessam nada.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------
-- Empresas: o usuário vê a própria (mesmo bloqueada, para o app saber
-- o motivo); super_admin vê todas. Alterações só via funções admin_*.
-- ---------------------------------------------------------------------
create policy org_select on public.organizations for select to authenticated
  using (id = public.current_org_id() or public.is_super_admin());

-- ---------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (
    user_id = auth.uid()
    or (organization_id = public.current_org_id() and public.has_active_access())
    or public.is_super_admin()
  );
-- Sem policies de insert/update/delete: alterações via funções abaixo.

-- ---------------------------------------------------------------------
-- Configurações da empresa
-- ---------------------------------------------------------------------
create policy settings_select on public.org_settings for select to authenticated
  using (organization_id = public.current_org_id() and public.has_active_access());
create policy settings_insert on public.org_settings for insert to authenticated
  with check (organization_id = public.current_org_id() and public.is_org_owner());
create policy settings_update on public.org_settings for update to authenticated
  using (organization_id = public.current_org_id() and public.is_org_owner())
  with check (organization_id = public.current_org_id() and public.is_org_owner());

-- ---------------------------------------------------------------------
-- Tabelas de negócio: somente a própria empresa, com acesso ativo.
-- Exclusões de pessoas, empréstimos e pagamentos: somente o dono (owner).
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['people', 'loans', 'installments', 'payments', 'message_log'] loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (organization_id = public.current_org_id() and public.has_active_access())', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (organization_id = public.current_org_id() and public.has_active_access())', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (organization_id = public.current_org_id() and public.has_active_access())
         with check (organization_id = public.current_org_id() and public.has_active_access())', t);
  end loop;

  foreach t in array array['people', 'loans', 'payments'] loop
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated
         using (organization_id = public.current_org_id() and public.is_org_owner())', t);
  end loop;
end $$;

-- Auditoria: somente super_admin lê; gravação só por funções.
create policy audit_select on public.admin_audit for select to authenticated
  using (public.is_super_admin());

-- =====================================================================
-- Pagamentos: recalcula parcelas e status do empréstimo
-- =====================================================================
create or replace function public.recalc_loan(p_loan_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  pay record;
  inst record;
  remaining numeric(14, 2);
  take numeric(14, 2);
begin
  update public.installments
     set paid_amount = 0, status = 'pending', paid_at = null
   where loan_id = p_loan_id;

  for pay in
    select amount, paid_at from public.payments
     where loan_id = p_loan_id
     order by paid_at, created_at
  loop
    remaining := pay.amount;
    for inst in
      select id, amount, paid_amount from public.installments
       where loan_id = p_loan_id and status <> 'paid'
       order by number
    loop
      exit when remaining <= 0;
      take := least(remaining, inst.amount - inst.paid_amount);
      update public.installments
         set paid_amount = paid_amount + take,
             status  = case when paid_amount + take >= amount then 'paid' else 'partial' end,
             paid_at = case when paid_amount + take >= amount then pay.paid_at else null end
       where id = inst.id;
      remaining := remaining - take;
    end loop;

    if remaining > 0.009 then
      raise exception 'Valor do pagamento maior que o saldo devedor do empréstimo';
    end if;
  end loop;

  update public.loans l
     set status = case
       when l.status = 'cancelled' then 'cancelled'
       when not exists (select 1 from public.installments i where i.loan_id = l.id and i.status <> 'paid') then 'paid'
       else 'active'
     end
   where l.id = p_loan_id;
end $$;

revoke execute on function public.recalc_loan(uuid) from public, anon, authenticated;

create or replace function public.payments_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.recalc_loan(old.loan_id);
  else
    perform public.recalc_loan(new.loan_id);
    if tg_op = 'UPDATE' and old.loan_id <> new.loan_id then
      perform public.recalc_loan(old.loan_id);
    end if;
  end if;
  return null;
end $$;

create trigger trg_payments_recalc
  after insert or update or delete on public.payments
  for each row execute function public.payments_after_change();

-- =====================================================================
-- Criação de empréstimo com parcelas (transação única).
-- Roda com as permissões do usuário (RLS aplicada).
-- =====================================================================
create or replace function public.create_loan(p_loan jsonb, p_installments jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_count int;
  v_sum numeric(14, 2);
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;

  select count(*), coalesce(sum((x ->> 'amount')::numeric), 0)
    into v_count, v_sum
    from jsonb_array_elements(p_installments) x;

  if v_count <> (p_loan ->> 'installments_count')::int then
    raise exception 'Quantidade de parcelas não confere';
  end if;
  if abs(v_sum - (p_loan ->> 'total_amount')::numeric) > 0.01 then
    raise exception 'Soma das parcelas não confere com o total';
  end if;

  insert into public.loans (person_id, direction, principal, interest_type, monthly_rate,
                            installments_count, start_date, first_due_date, total_amount, notes)
  values ((p_loan ->> 'person_id')::uuid,
          p_loan ->> 'direction',
          (p_loan ->> 'principal')::numeric,
          p_loan ->> 'interest_type',
          coalesce((p_loan ->> 'monthly_rate')::numeric, 0),
          (p_loan ->> 'installments_count')::int,
          coalesce((p_loan ->> 'start_date')::date, current_date),
          (p_loan ->> 'first_due_date')::date,
          (p_loan ->> 'total_amount')::numeric,
          nullif(p_loan ->> 'notes', ''))
  returning id into v_id;

  insert into public.installments (loan_id, number, due_date, amount, principal_part, interest_part)
  select v_id,
         (x ->> 'number')::int,
         (x ->> 'due_date')::date,
         (x ->> 'amount')::numeric,
         coalesce((x ->> 'principal_part')::numeric, 0),
         coalesce((x ->> 'interest_part')::numeric, 0)
    from jsonb_array_elements(p_installments) x;

  return v_id;
end $$;

revoke execute on function public.create_loan(jsonb, jsonb) from public, anon;
grant execute on function public.create_loan(jsonb, jsonb) to authenticated;

-- =====================================================================
-- Funções do usuário logado
-- =====================================================================
create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = public as $$
  update public.profiles set last_seen_at = now() where user_id = auth.uid();
$$;

create or replace function public.update_my_profile(p_full_name text, p_phone text)
returns void language sql security definer set search_path = public as $$
  update public.profiles
     set full_name = nullif(trim(p_full_name), ''), phone = nullif(trim(p_phone), '')
   where user_id = auth.uid();
$$;

-- Dono da empresa bloqueia/desbloqueia funcionários.
create or replace function public.owner_set_member_status(p_user_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_owner() then
    raise exception 'Apenas o dono da empresa pode fazer isso';
  end if;
  if p_status not in ('active', 'blocked') then
    raise exception 'Status inválido';
  end if;
  update public.profiles
     set status = p_status
   where user_id = p_user_id
     and organization_id = public.current_org_id()
     and role = 'member';
  if not found then
    raise exception 'Funcionário não encontrado';
  end if;
end $$;

revoke execute on function public.touch_last_seen() from public, anon;
revoke execute on function public.update_my_profile(text, text) from public, anon;
revoke execute on function public.owner_set_member_status(uuid, text) from public, anon;
grant execute on function public.touch_last_seen() to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.owner_set_member_status(uuid, text) to authenticated;

-- =====================================================================
-- Painel administrativo (somente super_admin)
-- =====================================================================
create or replace function public.admin_list_clients()
returns table (
  id uuid,
  name text,
  status text,
  plan text,
  access_until date,
  notes text,
  created_at timestamptz,
  owner_name text,
  owner_email text,
  owner_phone text,
  users_count bigint,
  last_seen_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then
    raise exception 'Acesso negado';
  end if;
  return query
  select o.id, o.name, o.status, o.plan, o.access_until, o.notes, o.created_at,
         ow.full_name, ow.email, ow.phone,
         (select count(*) from public.profiles p where p.organization_id = o.id),
         (select max(p.last_seen_at) from public.profiles p where p.organization_id = o.id)
    from public.organizations o
    left join lateral (
      select p.full_name, p.email, p.phone from public.profiles p
       where p.organization_id = o.id and p.role = 'owner'
       order by p.created_at limit 1
    ) ow on true
   order by o.name;
end $$;

create or replace function public.admin_update_client(
  p_org_id uuid,
  p_status text,
  p_plan text,
  p_access_until date,
  p_notes text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_old public.organizations;
begin
  if not public.is_super_admin() then
    raise exception 'Acesso negado';
  end if;
  if p_status not in ('active', 'blocked') then
    raise exception 'Status inválido';
  end if;

  select * into v_old from public.organizations where id = p_org_id for update;
  if not found then
    raise exception 'Cliente não encontrado';
  end if;

  update public.organizations
     set status = p_status,
         plan = coalesce(nullif(trim(p_plan), ''), plan),
         access_until = p_access_until,
         notes = p_notes
   where id = p_org_id;

  insert into public.admin_audit (actor_id, organization_id, action, details)
  values (auth.uid(), p_org_id,
          case
            when v_old.status <> p_status and p_status = 'blocked' then 'block'
            when v_old.status <> p_status and p_status = 'active' then 'unblock'
            else 'update'
          end,
          jsonb_build_object(
            'before', jsonb_build_object('status', v_old.status, 'plan', v_old.plan, 'access_until', v_old.access_until),
            'after',  jsonb_build_object('status', p_status, 'plan', coalesce(nullif(trim(p_plan), ''), v_old.plan), 'access_until', p_access_until)
          ));
end $$;

revoke execute on function public.admin_list_clients() from public, anon;
revoke execute on function public.admin_update_client(uuid, text, text, date, text) from public, anon;
grant execute on function public.admin_list_clients() to authenticated;
grant execute on function public.admin_update_client(uuid, text, text, date, text) to authenticated;

-- Funções auxiliares usadas nas policies não precisam ser chamadas por anônimos.
revoke execute on function public.current_org_id() from anon;
revoke execute on function public.current_role_name() from anon;
revoke execute on function public.is_super_admin() from anon;
revoke execute on function public.has_active_access() from anon;
revoke execute on function public.is_org_owner() from anon;
$mig_20261201000002$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261201000002', 'security_and_functions');
  raise notice 'Aplicada: 20261201000002_security_and_functions.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261201000003_reminders_cron.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261201000003') then
    raise notice 'Já aplicada: 20261201000003_reminders_cron.sql';
    return;
  end if;
  execute $mig_20261201000003$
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
$mig_20261201000003$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261201000003', 'reminders_cron');
  raise notice 'Aplicada: 20261201000003_reminders_cron.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261203000001_loan_simulation.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261203000001') then
    raise notice 'Já aplicada: 20261203000001_loan_simulation.sql';
    return;
  end if;
  execute $mig_20261203000001$
-- =====================================================================
-- Simulação de empréstimo: guarda os parâmetros usados no cálculo.
--
--   calc_mode      'rate'  = informou a taxa de juros
--                  'total' = informou o valor total a receber
--   periodicity    mensal / quinzenal / semanal / diária
--   rate_type      'simple' ou 'compound' (Tabela Price) — só no modo taxa
--   period_rate    taxa informada, em % por período — só no modo taxa
--   desired_total  total desejado — só no modo total
--
-- monthly_rate continua sendo a taxa mensal (equivalente) de referência.
-- Nenhuma política de RLS muda: as colunas novas ficam na mesma tabela
-- `loans`, já protegida por organização.
-- =====================================================================

alter table public.loans
  add column if not exists calc_mode     text not null default 'rate',
  add column if not exists periodicity   text not null default 'monthly',
  add column if not exists rate_type     text,
  add column if not exists period_rate   numeric(9, 4),
  add column if not exists desired_total numeric(14, 2);

alter table public.loans drop constraint if exists loans_calc_mode_check;
alter table public.loans add constraint loans_calc_mode_check check (calc_mode in ('rate', 'total'));

alter table public.loans drop constraint if exists loans_periodicity_check;
alter table public.loans add constraint loans_periodicity_check
  check (periodicity in ('monthly', 'biweekly', 'weekly', 'daily'));

alter table public.loans drop constraint if exists loans_rate_type_check;
alter table public.loans add constraint loans_rate_type_check
  check (rate_type is null or rate_type in ('simple', 'compound'));

alter table public.loans drop constraint if exists loans_period_rate_check;
alter table public.loans add constraint loans_period_rate_check
  check (period_rate is null or (period_rate >= 0 and period_rate <= 100));

alter table public.loans drop constraint if exists loans_desired_total_check;
alter table public.loans add constraint loans_desired_total_check
  check (desired_total is null or desired_total > 0);

-- Com periodicidade semanal/diária a taxa mensal equivalente pode passar de 100%.
alter table public.loans drop constraint if exists loans_monthly_rate_check;
alter table public.loans add constraint loans_monthly_rate_check
  check (monthly_rate >= 0 and monthly_rate <= 1000);

-- ---------------------------------------------------------------------
-- create_loan passa a gravar os parâmetros da simulação.
-- Mesma assinatura; continua security invoker (RLS aplicada).
-- ---------------------------------------------------------------------
create or replace function public.create_loan(p_loan jsonb, p_installments jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_count int;
  v_sum numeric(14, 2);
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;

  select count(*), coalesce(sum((x ->> 'amount')::numeric), 0)
    into v_count, v_sum
    from jsonb_array_elements(p_installments) x;

  if v_count <> (p_loan ->> 'installments_count')::int then
    raise exception 'Quantidade de parcelas não confere';
  end if;
  if abs(v_sum - (p_loan ->> 'total_amount')::numeric) > 0.01 then
    raise exception 'Soma das parcelas não confere com o total';
  end if;

  insert into public.loans (person_id, direction, principal, interest_type, monthly_rate,
                            installments_count, start_date, first_due_date, total_amount, notes,
                            calc_mode, periodicity, rate_type, period_rate, desired_total)
  values ((p_loan ->> 'person_id')::uuid,
          p_loan ->> 'direction',
          (p_loan ->> 'principal')::numeric,
          p_loan ->> 'interest_type',
          coalesce((p_loan ->> 'monthly_rate')::numeric, 0),
          (p_loan ->> 'installments_count')::int,
          coalesce((p_loan ->> 'start_date')::date, current_date),
          (p_loan ->> 'first_due_date')::date,
          (p_loan ->> 'total_amount')::numeric,
          nullif(p_loan ->> 'notes', ''),
          coalesce(p_loan ->> 'calc_mode', 'rate'),
          coalesce(p_loan ->> 'periodicity', 'monthly'),
          p_loan ->> 'rate_type',
          (p_loan ->> 'period_rate')::numeric,
          (p_loan ->> 'desired_total')::numeric)
  returning id into v_id;

  insert into public.installments (loan_id, number, due_date, amount, principal_part, interest_part)
  select v_id,
         (x ->> 'number')::int,
         (x ->> 'due_date')::date,
         (x ->> 'amount')::numeric,
         coalesce((x ->> 'principal_part')::numeric, 0),
         coalesce((x ->> 'interest_part')::numeric, 0)
    from jsonb_array_elements(p_installments) x;

  return v_id;
end $$;

revoke execute on function public.create_loan(jsonb, jsonb) from public, anon;
grant execute on function public.create_loan(jsonb, jsonb) to authenticated;
$mig_20261203000001$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261203000001', 'loan_simulation');
  raise notice 'Aplicada: 20261203000001_loan_simulation.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261203000004_free_plan.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261203000004') then
    raise notice 'Já aplicada: 20261203000004_free_plan.sql';
    return;
  end if;
  execute $mig_20261203000004$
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
$mig_20261203000004$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261203000004', 'free_plan');
  raise notice 'Aplicada: 20261203000004_free_plan.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261204000001_producao.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261204000001') then
    raise notice 'Já aplicada: 20261204000001_producao.sql';
    return;
  end if;
  execute $mig_20261204000001$
-- =====================================================================
-- Versão de produção (protótipo aprovado)
-- =====================================================================
-- 1) Somente empréstimos CONCEDIDOS: remove a coluna "direction".
-- 2) Juros "R$ por mês" (calc_mode = 'fixed'); period_rate passa a ser a
--    taxa informada em % AO MÊS (modo 'rate').
-- 3) Recebimento por parcela (payments.installment_id) e "Desfazer".
-- 4) Regras e modelos de cobrança por empresa (org_settings).
-- 5) Tipo da cobrança no histórico (message_log.kind).
-- 6) Garantias: tabela + bucket PRIVADO "garantias" no Storage, com RLS.
-- 7) super_admin também pode ter uma empresa própria e usar o sistema.
-- Pode ser executado mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 7) super_admin com empresa própria conta como dono dela
-- ---------------------------------------------------------------------
create or replace function public.is_org_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_active_access() and public.current_role_name() in ('owner', 'super_admin');
$$;
revoke execute on function public.is_org_owner() from anon;

-- ---------------------------------------------------------------------
-- 1) e 2) Empréstimos
-- ---------------------------------------------------------------------
alter table public.loans drop column if exists direction;

alter table public.loans add column if not exists monthly_interest_amount numeric(14, 2);
alter table public.loans drop constraint if exists loans_monthly_interest_amount_check;
alter table public.loans add constraint loans_monthly_interest_amount_check
  check (monthly_interest_amount is null or monthly_interest_amount >= 0);

alter table public.loans drop constraint if exists loans_calc_mode_check;
alter table public.loans add constraint loans_calc_mode_check check (calc_mode in ('rate', 'fixed', 'total'));

comment on column public.loans.period_rate is 'Modo rate: taxa informada em % ao mês';
comment on column public.loans.monthly_rate is 'Taxa simples equivalente, % ao mês (referência)';

create or replace function public.create_loan(p_loan jsonb, p_installments jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
  v_count int;
  v_sum numeric(14, 2);
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;

  select count(*), coalesce(sum((x ->> 'amount')::numeric), 0)
    into v_count, v_sum
    from jsonb_array_elements(p_installments) x;

  if v_count <> (p_loan ->> 'installments_count')::int then
    raise exception 'Quantidade de parcelas não confere';
  end if;
  if abs(v_sum - (p_loan ->> 'total_amount')::numeric) > 0.01 then
    raise exception 'Soma das parcelas não confere com o total';
  end if;

  insert into public.loans (person_id, principal, interest_type, monthly_rate,
                            installments_count, start_date, first_due_date, total_amount, notes,
                            calc_mode, periodicity, rate_type, period_rate, desired_total,
                            monthly_interest_amount)
  values ((p_loan ->> 'person_id')::uuid,
          (p_loan ->> 'principal')::numeric,
          p_loan ->> 'interest_type',
          coalesce((p_loan ->> 'monthly_rate')::numeric, 0),
          (p_loan ->> 'installments_count')::int,
          coalesce((p_loan ->> 'start_date')::date, current_date),
          (p_loan ->> 'first_due_date')::date,
          (p_loan ->> 'total_amount')::numeric,
          nullif(p_loan ->> 'notes', ''),
          coalesce(p_loan ->> 'calc_mode', 'rate'),
          coalesce(p_loan ->> 'periodicity', 'monthly'),
          p_loan ->> 'rate_type',
          (p_loan ->> 'period_rate')::numeric,
          (p_loan ->> 'desired_total')::numeric,
          (p_loan ->> 'monthly_interest_amount')::numeric)
  returning id into v_id;

  insert into public.installments (loan_id, number, due_date, amount, principal_part, interest_part)
  select v_id,
         (x ->> 'number')::int,
         (x ->> 'due_date')::date,
         (x ->> 'amount')::numeric,
         coalesce((x ->> 'principal_part')::numeric, 0),
         coalesce((x ->> 'interest_part')::numeric, 0)
    from jsonb_array_elements(p_installments) x;

  return v_id;
end $$;

revoke execute on function public.create_loan(jsonb, jsonb) from public, anon;
grant execute on function public.create_loan(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 3) Recebimento por parcela
-- ---------------------------------------------------------------------
alter table public.payments
  add column if not exists installment_id uuid references public.installments (id) on delete cascade;
create index if not exists payments_installment_idx on public.payments (installment_id);

-- A parcela informada precisa ser do mesmo empréstimo.
create or replace function public.check_payment_installment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.installment_id is not null and not exists (
    select 1 from public.installments i where i.id = new.installment_id and i.loan_id = new.loan_id
  ) then
    raise exception 'Parcela não pertence a este empréstimo';
  end if;
  return new;
end $$;

drop trigger if exists trg_pay_installment on public.payments;
create trigger trg_pay_installment before insert or update of installment_id, loan_id on public.payments
  for each row execute function public.check_payment_installment();

-- Recalcula as parcelas: pagamentos com parcela informada vão para ela;
-- pagamentos antigos (sem parcela) são distribuídos em ordem.
create or replace function public.recalc_loan(p_loan_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  pay record;
  inst record;
  remaining numeric(14, 2);
  take numeric(14, 2);
begin
  update public.installments
     set paid_amount = 0, status = 'pending', paid_at = null
   where loan_id = p_loan_id;

  for pay in
    select amount, paid_at, installment_id from public.payments
     where loan_id = p_loan_id
     order by (installment_id is null), paid_at, created_at
  loop
    if pay.installment_id is not null then
      select id, amount, paid_amount into inst from public.installments where id = pay.installment_id;
      if pay.amount > inst.amount - inst.paid_amount + 0.009 then
        raise exception 'Valor maior que o restante da parcela';
      end if;
      update public.installments
         set paid_amount = paid_amount + pay.amount,
             status  = case when paid_amount + pay.amount >= amount then 'paid' else 'partial' end,
             paid_at = case when paid_amount + pay.amount >= amount then pay.paid_at else null end
       where id = inst.id;
      continue;
    end if;

    remaining := pay.amount;
    for inst in
      select id, amount, paid_amount from public.installments
       where loan_id = p_loan_id and status <> 'paid'
       order by number
    loop
      exit when remaining <= 0;
      take := least(remaining, inst.amount - inst.paid_amount);
      update public.installments
         set paid_amount = paid_amount + take,
             status  = case when paid_amount + take >= amount then 'paid' else 'partial' end,
             paid_at = case when paid_amount + take >= amount then pay.paid_at else null end
       where id = inst.id;
      remaining := remaining - take;
    end loop;

    if remaining > 0.009 then
      raise exception 'Valor do pagamento maior que o saldo devedor do empréstimo';
    end if;
  end loop;

  update public.loans l
     set status = case
       when l.status = 'cancelled' then 'cancelled'
       when not exists (select 1 from public.installments i where i.loan_id = l.id and i.status <> 'paid') then 'paid'
       else 'active'
     end
   where l.id = p_loan_id;
end $$;

revoke execute on function public.recalc_loan(uuid) from public, anon, authenticated;

-- Receber (total ou parcial) uma parcela.
create or replace function public.receive_installment(p_installment_id uuid, p_amount numeric, p_paid_at date default null)
returns void language plpgsql security invoker set search_path = public as $$
declare
  v_loan uuid;
  v_open numeric(14, 2);
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;
  select loan_id, amount - paid_amount into v_loan, v_open
    from public.installments where id = p_installment_id;
  if v_loan is null then
    raise exception 'Parcela não encontrada';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if p_amount > v_open + 0.009 then
    raise exception 'Valor maior que o restante da parcela';
  end if;
  insert into public.payments (loan_id, installment_id, amount, paid_at)
  values (v_loan, p_installment_id, round(p_amount, 2), coalesce(p_paid_at, (now() at time zone 'America/Sao_Paulo')::date));
end $$;

-- Desfazer: apaga os recebimentos da parcela. Qualquer usuário com acesso
-- ativo da empresa (a função confere a empresa antes de apagar).
create or replace function public.undo_installment(p_installment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_loan uuid;
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;
  select loan_id into v_loan from public.installments
   where id = p_installment_id and organization_id = public.current_org_id();
  if v_loan is null then
    raise exception 'Parcela não encontrada';
  end if;
  if not exists (select 1 from public.payments where installment_id = p_installment_id) then
    raise exception 'Esta parcela foi quitada por um pagamento antigo (sem parcela). Exclua-o pelo dono da empresa.';
  end if;
  delete from public.payments where installment_id = p_installment_id;
end $$;

revoke execute on function public.receive_installment(uuid, numeric, date) from public, anon;
revoke execute on function public.undo_installment(uuid) from public, anon;
grant execute on function public.receive_installment(uuid, numeric, date) to authenticated;
grant execute on function public.undo_installment(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4) Regras e modelos de cobrança
-- ---------------------------------------------------------------------
alter table public.org_settings
  add column if not exists remind_on_due_date boolean not null default true,
  add column if not exists overdue_every_days int not null default 3,
  add column if not exists template_reminder text,
  add column if not exists template_overdue text;

alter table public.org_settings alter column reminder_days_before set default 2;
alter table public.org_settings drop constraint if exists org_settings_overdue_every_days_check;
alter table public.org_settings add constraint org_settings_overdue_every_days_check
  check (overdue_every_days between 1 and 60);

-- ---------------------------------------------------------------------
-- 5) Histórico de cobranças
-- ---------------------------------------------------------------------
alter table public.message_log add column if not exists kind text;
alter table public.message_log drop constraint if exists message_log_kind_check;
alter table public.message_log add constraint message_log_kind_check
  check (kind is null or kind in ('lembrete', 'vencimento', 'atraso', 'manual'));
create index if not exists message_log_installment_idx on public.message_log (installment_id);

-- ---------------------------------------------------------------------
-- 6) Garantias
-- ---------------------------------------------------------------------
create table if not exists public.guarantees (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  loan_id          uuid not null references public.loans (id) on delete cascade,
  path             text not null unique,
  name             text not null,
  mime             text not null,
  size             bigint not null check (size >= 0 and size <= 20971520),
  description      text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists guarantees_loan_idx on public.guarantees (loan_id);

alter table public.guarantees drop constraint if exists guarantees_mime_check;
alter table public.guarantees add constraint guarantees_mime_check
  check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));

-- O arquivo precisa estar na pasta <empresa>/<empréstimo>/ e o empréstimo ser da empresa.
create or replace function public.check_guarantee()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.loans l where l.id = new.loan_id and l.organization_id = new.organization_id) then
    raise exception 'Registro relacionado não pertence a esta empresa';
  end if;
  if new.path not like new.organization_id::text || '/' || new.loan_id::text || '/%' then
    raise exception 'Caminho do arquivo inválido';
  end if;
  return new;
end $$;

drop trigger if exists trg_guarantee_check on public.guarantees;
create trigger trg_guarantee_check before insert or update on public.guarantees
  for each row execute function public.check_guarantee();
drop trigger if exists trg_guarantee_lock_org on public.guarantees;
create trigger trg_guarantee_lock_org before update on public.guarantees
  for each row execute function public.lock_organization_id();

alter table public.guarantees enable row level security;
revoke all on public.guarantees from anon;

drop policy if exists guarantees_select on public.guarantees;
drop policy if exists guarantees_insert on public.guarantees;
drop policy if exists guarantees_update on public.guarantees;
drop policy if exists guarantees_delete on public.guarantees;
create policy guarantees_select on public.guarantees for select to authenticated
  using (organization_id = public.current_org_id() and public.has_active_access());
create policy guarantees_insert on public.guarantees for insert to authenticated
  with check (organization_id = public.current_org_id() and public.has_active_access());
create policy guarantees_update on public.guarantees for update to authenticated
  using (organization_id = public.current_org_id() and public.has_active_access())
  with check (organization_id = public.current_org_id() and public.has_active_access());
create policy guarantees_delete on public.guarantees for delete to authenticated
  using (organization_id = public.current_org_id() and public.has_active_access());

-- Bucket PRIVADO (sem link público). Limite de 20 MB e tipos permitidos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('garantias', 'garantias', false, 20971520,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Somente membros da empresa (1ª pasta do caminho) com acesso ativo.
drop policy if exists garantias_select on storage.objects;
drop policy if exists garantias_insert on storage.objects;
drop policy if exists garantias_update on storage.objects;
drop policy if exists garantias_delete on storage.objects;
create policy garantias_select on storage.objects for select to authenticated
  using (bucket_id = 'garantias'
         and (storage.foldername(name))[1] = public.current_org_id()::text
         and public.has_active_access());
create policy garantias_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'garantias'
              and (storage.foldername(name))[1] = public.current_org_id()::text
              and public.has_active_access());
create policy garantias_update on storage.objects for update to authenticated
  using (bucket_id = 'garantias'
         and (storage.foldername(name))[1] = public.current_org_id()::text
         and public.has_active_access())
  with check (bucket_id = 'garantias'
              and (storage.foldername(name))[1] = public.current_org_id()::text
              and public.has_active_access());
create policy garantias_delete on storage.objects for delete to authenticated
  using (bucket_id = 'garantias'
         and (storage.foldername(name))[1] = public.current_org_id()::text
         and public.has_active_access());
$mig_20261204000001$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261204000001', 'producao');
  raise notice 'Aplicada: 20261204000001_producao.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261206000001_grants.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261206000001') then
    raise notice 'Já aplicada: 20261206000001_grants.sql';
    return;
  end if;
  execute $mig_20261206000001$
-- =====================================================================
-- Permissões explícitas para a API (Data API) do Supabase.
--
-- Projetos Supabase novos não dão mais permissão automática às tabelas
-- criadas no schema public para os papéis "authenticated" e
-- "service_role". Sem isto, o usuário faz login mas o app recebe
-- "permission denied" ao ler o próprio perfil e mostra "Acesso bloqueado".
--
-- A segurança continua garantida pelo RLS (policies) de cada tabela;
-- usuários anônimos (anon) continuam sem acesso.
-- =====================================================================

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.organizations,
  public.profiles,
  public.org_settings,
  public.people,
  public.loans,
  public.installments,
  public.payments,
  public.message_log,
  public.admin_audit,
  public.guarantees
to authenticated, service_role;

grant select on public.health to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
$mig_20261206000001$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261206000001', 'grants');
  raise notice 'Aplicada: 20261206000001_grants.sql';
end
$run$;

-- ---------------------------------------------------------------------
-- 20261210000001_editar_emprestimo.sql
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261210000001') then
    raise notice 'Já aplicada: 20261210000001_editar_emprestimo.sql';
    return;
  end if;
  execute $mig_20261210000001$
-- =====================================================================
-- Editar / renegociar empréstimos
-- =====================================================================
-- 1) Histórico de alterações do empréstimo (loan_events).
-- 2) update_loan_info: corrige nome/WhatsApp do cliente, observações e
--    data do empréstimo (qualquer usuário com acesso ativo).
-- 3) renegotiate_loan: refinancia o saldo restante em novas parcelas,
--    muda o total e/ou aumenta o valor emprestado (somente o dono).
-- 4) payoff_loan: quitação antecipada, com ou sem desconto (somente o dono).
--
-- Regra comum: o que já foi pago fica como está (histórico preservado).
-- Parcela paga em parte vira uma parcela quitada com o valor pago; as
-- parcelas em aberto são trocadas pelas novas.
-- Pode ser executado mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Histórico
-- ---------------------------------------------------------------------
create table if not exists public.loan_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  loan_id          uuid not null references public.loans (id) on delete cascade,
  kind             text not null check (kind in ('edit', 'renegotiate', 'topup', 'payoff')),
  summary          text not null,
  details          jsonb not null default '{}'::jsonb,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists loan_events_loan_idx on public.loan_events (loan_id, created_at desc);

alter table public.loan_events enable row level security;
drop policy if exists loan_events_select on public.loan_events;
create policy loan_events_select on public.loan_events for select to authenticated
  using (organization_id = public.current_org_id() and public.has_active_access());
-- Gravação somente pelas funções abaixo.
grant select on public.loan_events to authenticated;
grant select, insert, update, delete on public.loan_events to service_role;

-- ---------------------------------------------------------------------
-- Auxiliar: troca as parcelas em aberto por novas (uso interno).
-- Devolve a quantidade de parcelas mantidas e o total já pago.
-- ---------------------------------------------------------------------
create or replace function public.replace_open_installments(p_loan_id uuid, p_rows jsonb)
returns table (kept_count int, paid_total numeric)
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_kept int;
  v_paid numeric(14, 2);
  v_n int;
begin
  select organization_id into v_org from public.loans where id = p_loan_id;

  -- Garante que as parcelas refletem os pagamentos.
  perform public.recalc_loan(p_loan_id);

  -- Parcela paga em parte: passa a valer exatamente o que foi pago.
  update public.installments
     set principal_part = least(principal_part, paid_amount),
         interest_part  = paid_amount - least(principal_part, paid_amount),
         amount         = paid_amount
   where loan_id = p_loan_id and status = 'partial';

  -- Parcelas sem nenhum pagamento saem.
  delete from public.installments where loan_id = p_loan_id and paid_amount = 0;

  -- Renumera as mantidas (1..k) na ordem original.
  update public.installments set number = number + 100000 where loan_id = p_loan_id;
  update public.installments i
     set number = r.rn
    from (select id, row_number() over (order by number) as rn
            from public.installments where loan_id = p_loan_id) r
   where i.id = r.id;

  select count(*), coalesce(sum(amount), 0) into v_kept, v_paid
    from public.installments where loan_id = p_loan_id;

  select count(*) into v_n from jsonb_array_elements(p_rows);
  if v_n < 1 then
    raise exception 'Informe ao menos uma parcela nova';
  end if;
  if v_kept + v_n > 600 then
    raise exception 'Parcelas demais neste empréstimo (máximo 600)';
  end if;

  insert into public.installments (organization_id, loan_id, number, due_date, amount, principal_part, interest_part)
  select v_org,
         p_loan_id,
         v_kept + (x ->> 'number')::int,
         (x ->> 'due_date')::date,
         round((x ->> 'amount')::numeric, 2),
         round(coalesce((x ->> 'principal_part')::numeric, 0), 2),
         round(coalesce((x ->> 'interest_part')::numeric, 0), 2)
    from jsonb_array_elements(p_rows) x;

  if exists (select 1 from public.installments where loan_id = p_loan_id and (number < 1 or amount <= 0)) then
    raise exception 'Parcelas novas inválidas';
  end if;

  kept_count := v_kept;
  paid_total := v_paid;
  return next;
end $$;

revoke execute on function public.replace_open_installments(uuid, jsonb) from public, anon, authenticated;

-- Resumo das parcelas em aberto (para o histórico).
create or replace function public.loan_snapshot(p_loan_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'principal', l.principal,
    'total_amount', l.total_amount,
    'installments_count', l.installments_count,
    'paid', (select coalesce(sum(paid_amount), 0) from public.installments where loan_id = l.id),
    'open', (select coalesce(sum(amount - paid_amount), 0) from public.installments where loan_id = l.id),
    'open_installments', (select coalesce(jsonb_agg(jsonb_build_object('number', number, 'due_date', due_date, 'amount', amount,
                                                                       'paid_amount', paid_amount) order by number), '[]'::jsonb)
                            from public.installments where loan_id = l.id and status <> 'paid'))
    from public.loans l where l.id = p_loan_id;
$$;
revoke execute on function public.loan_snapshot(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Editar dados
-- ---------------------------------------------------------------------
create or replace function public.update_loan_info(
  p_loan_id uuid, p_name text, p_phone text, p_notes text, p_start_date date)
returns void language plpgsql security definer set search_path = public as $$
declare
  l record;
  p record;
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_changes text[] := '{}';
begin
  if not public.has_active_access() then
    raise exception 'Acesso bloqueado';
  end if;
  select * into l from public.loans where id = p_loan_id and organization_id = public.current_org_id() for update;
  if l.id is null then
    raise exception 'Empréstimo não encontrado';
  end if;
  if v_name is null then
    raise exception 'Informe o nome do cliente';
  end if;
  if p_start_date is null then
    raise exception 'Informe a data do empréstimo';
  end if;
  select * into p from public.people where id = l.person_id;
  -- Mesmo número com outra formatação não conta como alteração.
  if regexp_replace(coalesce(v_phone, ''), '\D', '', 'g') = regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') then
    v_phone := p.phone;
  end if;

  if v_name is distinct from p.name then v_changes := v_changes || format('nome: %s → %s', p.name, v_name); end if;
  if v_phone is distinct from p.phone then v_changes := v_changes || format('WhatsApp: %s → %s', coalesce(p.phone, '-'), coalesce(v_phone, '-')); end if;
  if v_notes is distinct from l.notes then v_changes := v_changes || 'observações'::text; end if;
  if p_start_date is distinct from l.start_date then
    v_changes := v_changes || format('data do empréstimo: %s → %s', to_char(l.start_date, 'DD/MM/YYYY'), to_char(p_start_date, 'DD/MM/YYYY'));
  end if;
  if cardinality(v_changes) = 0 then
    return;
  end if;

  update public.people set name = v_name, phone = v_phone where id = p.id;
  update public.loans set notes = v_notes, start_date = p_start_date where id = l.id;

  insert into public.loan_events (organization_id, loan_id, kind, summary, details)
  values (l.organization_id, l.id, 'edit', 'Dados alterados: ' || array_to_string(v_changes, '; '),
          jsonb_build_object('before', jsonb_build_object('name', p.name, 'phone', p.phone, 'notes', l.notes, 'start_date', l.start_date),
                             'after', jsonb_build_object('name', v_name, 'phone', v_phone, 'notes', v_notes, 'start_date', p_start_date)));
end $$;

-- ---------------------------------------------------------------------
-- 3) Renegociar / refinanciar / aumentar valor
--    p_loan: parâmetros da nova simulação (mesmos campos de create_loan);
--            total_amount = soma das NOVAS parcelas.
--    p_installments: novas parcelas (number 1..n).
--    p_extra: dinheiro novo entregue ao cliente (0 = só renegociar).
-- ---------------------------------------------------------------------
create or replace function public.renegotiate_loan(
  p_loan_id uuid, p_loan jsonb, p_installments jsonb, p_extra numeric default 0, p_summary text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  l record;
  v_before jsonb;
  v_count int;
  v_sum numeric(14, 2);
  v_extra numeric(14, 2) := round(coalesce(p_extra, 0), 2);
  r record;
begin
  if not public.is_org_owner() then
    raise exception 'Somente o dono da empresa pode renegociar empréstimos';
  end if;
  select * into l from public.loans where id = p_loan_id and organization_id = public.current_org_id() for update;
  if l.id is null then
    raise exception 'Empréstimo não encontrado';
  end if;
  if l.status = 'cancelled' then
    raise exception 'Empréstimo cancelado não pode ser renegociado';
  end if;
  if v_extra < 0 then
    raise exception 'O valor a mais não pode ser negativo';
  end if;

  select count(*), coalesce(sum((x ->> 'amount')::numeric), 0) into v_count, v_sum
    from jsonb_array_elements(p_installments) x;
  if v_count <> (p_loan ->> 'installments_count')::int then
    raise exception 'Quantidade de parcelas não confere';
  end if;
  if abs(v_sum - (p_loan ->> 'total_amount')::numeric) > 0.01 then
    raise exception 'Soma das parcelas não confere com o total';
  end if;

  perform public.recalc_loan(l.id);
  v_before := public.loan_snapshot(l.id);
  if (v_before ->> 'open')::numeric <= 0 and v_extra = 0 then
    raise exception 'Este empréstimo já está quitado. Para emprestar mais, informe o valor a mais.';
  end if;

  select * into r from public.replace_open_installments(l.id, p_installments);

  update public.loans
     set principal               = l.principal + v_extra,
         total_amount            = r.paid_total + v_sum,
         installments_count      = r.kept_count + v_count,
         first_due_date          = (select min(due_date) from public.installments where loan_id = l.id),
         interest_type           = coalesce(p_loan ->> 'interest_type', l.interest_type),
         monthly_rate            = coalesce((p_loan ->> 'monthly_rate')::numeric, l.monthly_rate),
         calc_mode               = coalesce(p_loan ->> 'calc_mode', l.calc_mode),
         periodicity             = coalesce(p_loan ->> 'periodicity', l.periodicity),
         rate_type               = p_loan ->> 'rate_type',
         period_rate             = (p_loan ->> 'period_rate')::numeric,
         desired_total           = (p_loan ->> 'desired_total')::numeric,
         monthly_interest_amount = (p_loan ->> 'monthly_interest_amount')::numeric,
         status                  = 'active'
   where id = l.id;

  perform public.recalc_loan(l.id);

  insert into public.loan_events (organization_id, loan_id, kind, summary, details)
  values (l.organization_id, l.id, case when v_extra > 0 then 'topup' else 'renegotiate' end,
          coalesce(nullif(trim(p_summary), ''), case when v_extra > 0 then 'Valor aumentado' else 'Empréstimo renegociado' end),
          jsonb_build_object('before', v_before, 'after', public.loan_snapshot(l.id), 'extra', v_extra, 'params', p_loan));
end $$;

-- ---------------------------------------------------------------------
-- 4) Quitação antecipada (com ou sem desconto)
-- ---------------------------------------------------------------------
create or replace function public.payoff_loan(
  p_loan_id uuid, p_amount numeric, p_paid_at date default null, p_summary text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  l record;
  v_before jsonb;
  v_open numeric(14, 2);
  v_open_principal numeric(14, 2);
  v_amount numeric(14, 2) := round(coalesce(p_amount, 0), 2);
  v_date date := coalesce(p_paid_at, (now() at time zone 'America/Sao_Paulo')::date);
  r record;
  v_inst uuid;
begin
  if not public.is_org_owner() then
    raise exception 'Somente o dono da empresa pode quitar antecipado';
  end if;
  select * into l from public.loans where id = p_loan_id and organization_id = public.current_org_id() for update;
  if l.id is null then
    raise exception 'Empréstimo não encontrado';
  end if;
  if l.status = 'cancelled' then
    raise exception 'Empréstimo cancelado';
  end if;

  perform public.recalc_loan(l.id);
  v_before := public.loan_snapshot(l.id);
  v_open := (v_before ->> 'open')::numeric;
  if v_open <= 0 then
    raise exception 'Este empréstimo já está quitado';
  end if;
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if v_amount > v_open + 0.009 then
    raise exception 'Valor maior que o saldo devedor do empréstimo';
  end if;

  select coalesce(sum(greatest(principal_part - paid_amount, 0)), 0) into v_open_principal
    from public.installments where loan_id = l.id and status <> 'paid';

  select * into r from public.replace_open_installments(l.id, jsonb_build_array(jsonb_build_object(
    'number', 1, 'due_date', v_date, 'amount', v_amount,
    'principal_part', least(v_amount, v_open_principal),
    'interest_part', v_amount - least(v_amount, v_open_principal))));

  update public.loans
     set total_amount = r.paid_total + v_amount,
         installments_count = r.kept_count + 1
   where id = l.id;

  select id into v_inst from public.installments where loan_id = l.id and number = r.kept_count + 1;
  insert into public.payments (organization_id, loan_id, installment_id, amount, paid_at, notes)
  values (l.organization_id, l.id, v_inst, v_amount, v_date, 'Quitação antecipada');

  insert into public.loan_events (organization_id, loan_id, kind, summary, details)
  values (l.organization_id, l.id, 'payoff',
          coalesce(nullif(trim(p_summary), ''), 'Quitação antecipada'),
          jsonb_build_object('before', v_before, 'after', public.loan_snapshot(l.id),
                             'amount', v_amount, 'discount', v_open - v_amount, 'paid_at', v_date));
end $$;

revoke execute on function public.update_loan_info(uuid, text, text, text, date) from public, anon;
revoke execute on function public.renegotiate_loan(uuid, jsonb, jsonb, numeric, text) from public, anon;
revoke execute on function public.payoff_loan(uuid, numeric, date, text) from public, anon;
grant execute on function public.update_loan_info(uuid, text, text, text, date) to authenticated;
grant execute on function public.renegotiate_loan(uuid, jsonb, jsonb, numeric, text) to authenticated;
grant execute on function public.payoff_loan(uuid, numeric, date, text) to authenticated;
$mig_20261210000001$;
  insert into supabase_migrations.schema_migrations (version, name) values ('20261210000001', 'editar_emprestimo');
  raise notice 'Aplicada: 20261210000001_editar_emprestimo.sql';
end
$run$;
