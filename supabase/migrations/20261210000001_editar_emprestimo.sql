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
