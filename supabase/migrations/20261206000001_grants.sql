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
