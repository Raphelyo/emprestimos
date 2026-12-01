-- =====================================================================
-- Primeiro acesso: transformar SEU usuário em super_admin
-- =====================================================================
-- 1. No Supabase, vá em Authentication > Users > "Add user" > "Create new user".
--    Informe seu e-mail e uma senha e marque "Auto Confirm User".
-- 2. Abra o SQL Editor, cole o comando abaixo trocando o e-mail pelo seu
--    e clique em "Run".
-- 3. Entre no app com esse e-mail e senha: você verá o Painel do Administrador.
--
-- Rode isto apenas UMA vez, e apenas para o seu próprio e-mail.
-- =====================================================================

update public.profiles
   set role = 'super_admin',
       organization_id = null,
       status = 'active'
 where email = 'SEU-EMAIL@exemplo.com';

-- Conferir (deve aparecer uma linha com role = super_admin):
select user_id, email, role, status from public.profiles where role = 'super_admin';
