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
