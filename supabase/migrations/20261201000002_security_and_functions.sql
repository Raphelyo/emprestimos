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
