-- =====================================================================
-- Primeiro acesso: transformar SEU usuário em super_admin
-- =====================================================================
-- 1. Supabase > Authentication > Users > "Add user" > "Create new user".
--    Informe seu e-mail e uma senha e marque "Auto Confirm User".
-- 2. SQL Editor > New query > cole este arquivo, troque o e-mail
--    pelo seu e clique em "Run".
-- 3. Entre no app: você verá o menu "Clientes" (painel do administrador)
--    e também Painel, Simular, Empréstimos e Cobranças — para lançar os
--    seus próprios empréstimos, se quiser.
--
-- Rode apenas para o SEU e-mail. Pode rodar de novo sem problema.
-- =====================================================================

do $$
declare
  v_email text := 'SEU-EMAIL@exemplo.com';   -- <<< TROQUE AQUI pelo seu e-mail
  v_org uuid;
begin
  if not exists (select 1 from public.profiles where lower(email) = lower(v_email)) then
    raise exception 'Usuário % não encontrado. Crie-o antes em Authentication > Users.', v_email;
  end if;

  -- Empresa própria do administrador (para usar o sistema também).
  select organization_id into v_org from public.profiles where lower(email) = lower(v_email);
  if v_org is null then
    insert into public.organizations (name, plan, notes)
    values ('Minha empresa', 'proprio', 'Empresa do administrador do sistema')
    returning id into v_org;
    insert into public.org_settings (organization_id) values (v_org) on conflict do nothing;
  end if;

  update public.profiles
     set role = 'super_admin',
         organization_id = v_org,
         status = 'active',
         must_change_password = false
   where lower(email) = lower(v_email);
end $$;

-- Conferir (deve aparecer uma linha com role = super_admin):
select user_id, email, role, status, organization_id from public.profiles where role = 'super_admin';
