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
