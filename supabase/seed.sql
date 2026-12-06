-- =====================================================================
-- Primeiro acesso: transformar SEU usuário em super_admin
-- =====================================================================
-- 1. Supabase > Authentication > Users > "Add user" > "Create new user".
--    Informe seu e-mail e uma senha e marque "Auto Confirm User".
-- 2. SQL Editor > New query > cole este arquivo, troque o e-mail na
--    linha marcada com <<< TROQUE AQUI e clique em "Run".
-- 3. O resultado deve mostrar 1 linha com seu e-mail e "super_admin".
--    Se não aparecer nenhuma linha, o e-mail não confere com o usuário criado.
--
-- Você também ganha uma empresa própria ("Minha empresa") para lançar seus
-- empréstimos. Pode rodar de novo sem problema (não duplica nada).
-- =====================================================================

with
  meu as (select lower(trim('SEU-EMAIL@exemplo.com')) as email),   -- <<< TROQUE AQUI
  perfil as (
    select p.user_id, p.organization_id from public.profiles p, meu where lower(p.email) = meu.email
  ),
  nova_empresa as (
    insert into public.organizations (name, plan, notes)
    select 'Minha empresa', 'proprio', 'Empresa do administrador do sistema'
      from perfil where perfil.organization_id is null
    returning id
  ),
  ajustes as (
    insert into public.org_settings (organization_id)
    select id from nova_empresa
    on conflict do nothing
  )
update public.profiles p
   set role = 'super_admin',
       organization_id = coalesce((select id from nova_empresa), p.organization_id),
       status = 'active',
       must_change_password = false
  from perfil
 where p.user_id = perfil.user_id
returning p.email, p.role, p.organization_id;
