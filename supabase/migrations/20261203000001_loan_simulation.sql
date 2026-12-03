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
