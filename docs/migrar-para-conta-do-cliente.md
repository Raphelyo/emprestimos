# Migrar o sistema para as contas do cliente (Supabase e Cloudflare)

Objetivo: o **banco (Supabase)** e o **site (Cloudflare)** passam a ficar nas contas
**do cliente**. Você continua com acesso como administrador para dar suporte. O código
continua no seu GitHub.

Faça tudo no **computador**, de preferência num horário em que ninguém esteja usando o
sistema (à noite, por exemplo). Tempo estimado: 1 hora.

---

## Parte 0 — O que o cliente precisa ter

1. **Um e-mail só para o sistema** (recomendado), por exemplo
   `sistema.nomedaempresa@gmail.com`. O cliente é o dono; você sabe a senha ou recebe
   os códigos quando precisar.
2. Com esse e-mail, criar uma conta grátis em:
   - **Supabase**: https://supabase.com (botão "Start your project").
   - **Cloudflare**: https://dash.cloudflare.com/sign-up
3. Ligar a **verificação em duas etapas** nas duas contas.

---

## Parte 1 — Banco de dados (Supabase)

### Caminho A (recomendado): TRANSFERIR o projeto atual

Mantém **tudo**: o mesmo endereço, os dados, os logins dos usuários, as fotos de
garantia e as funções. O site e o APK continuam funcionando sem mudar nada.

1. **Na conta do cliente:** no Supabase, crie uma **organização** (plano **Free**), se
   ainda não existir.
2. **Ainda na conta do cliente:** abra a organização → **Team** (ou *Members*) →
   **Invite** → coloque o **seu e-mail** com o papel **Owner**.
3. **Na sua conta:** aceite o convite (chega por e-mail).
4. **Na sua conta:** abra o projeto atual → **Project Settings** → **General** → role
   até **Transfer project** → escolha a organização do cliente → confirme.
5. Pronto. Abra o site e faça login para conferir. Depois me avise que eu testo daqui.

Se o botão de transferir estiver bloqueado ou mostrar algum aviso (por exemplo, limite
de projetos grátis na organização do cliente), **pare e me mande um print**.

### Caminho B: projeto NOVO na conta do cliente

Só se a transferência não for possível. Dá mais trabalho: é preciso recriar o banco,
as funções e **copiar os dados e os usuários**. Faça junto comigo:

1. Na conta do cliente: **New project** (região *South America (São Paulo)*), anote a
   **senha do banco**.
2. **SQL Editor** → cole todo o arquivo `supabase/setup_completo.sql` → **Run**.
3. **Edge Functions** → publique `admin-create-client`, `invite-member` e
   `reset-user-password` (mesmo passo a passo de antes).
4. **Authentication → Sign In / Providers**: desligue "Allow new users to sign up".
5. Me passe o **Project URL** e a **Publishable key** (são públicos) para eu apontar o
   site e o APK para o banco novo. A cópia dos dados eu oriento à parte.

---

## Parte 2 — Site (Cloudflare do cliente)

O GitHub publica o site direto na conta do cliente. O cliente não precisa mexer no
GitHub.

1. **Na conta Cloudflare do cliente:** menu **Workers & Pages**. Na primeira vez, o
   Cloudflare pede para escolher um **subdomínio** (ex.: `nomedaempresa`). O site vai
   ficar em `https://emprestimos.nomedaempresa.workers.dev`.
2. Ainda em **Workers & Pages**, copie o **Account ID** (fica na coluna da direita).
3. Crie a chave de publicação: clique no **ícone de pessoa** (canto superior direito) →
   **Profile** → **API Tokens** → **Create Token** → no modelo **"Edit Cloudflare
   Workers"** clique em **Use template**.
   - Em **Account Resources**, escolha a conta do cliente.
   - Em **Zone Resources**, deixe **All zones**.
   - **Continue to summary** → **Create Token** → **copie o token** (ele aparece uma
     vez só).
4. **No seu GitHub:** https://github.com/Raphelyo/emprestimos/settings/secrets/actions
   → **New repository secret**:
   - `CLOUDFLARE_API_TOKEN` = o token do passo 3.
   - `CLOUDFLARE_ACCOUNT_ID` = o Account ID do passo 2.
5. Na mesma tela, aba **Variables** → **New repository variable**:
   - `EXPO_PUBLIC_SITE_URL` = o endereço novo, ex.
     `https://emprestimos.nomedaempresa.workers.dev`
6. Publique: https://github.com/Raphelyo/emprestimos/actions/workflows/deploy-cloudflare.yml
   → **Run workflow** → **Run workflow**. Espere o ✓ verde (uns 3 minutos).
7. Abra o endereço novo e faça login.

A partir daí, toda atualização que entrar na versão principal (main) é publicada
sozinha no Cloudflare do cliente.

---

## Parte 3 — Avisar o Supabase do endereço novo

No Supabase (agora na organização do cliente): **Authentication → URL Configuration**
→ **Site URL** = o endereço novo do site → **Save**.

---

## Parte 4 — Desligar o site antigo (na SUA conta Cloudflare)

Para não ficarem dois sites no ar:

1. Avise os usuários do endereço novo. No iPhone, apagar o ícone antigo da tela inicial
   e adicionar de novo pelo Safari (Compartilhar → **Adicionar à Tela de Início**).
2. Na **sua** conta Cloudflare → **Workers & Pages** → **emprestimos** → **Settings** →
   **Build** → **Disconnect** (desliga a publicação automática).
3. Depois de alguns dias, quando todos estiverem usando o endereço novo: **Settings** →
   **Delete** para apagar o Worker antigo.

---

## Parte 5 — Backup e "manter ativo"

- **Manter ativo**: já funciona sozinho (usa o endereço público do banco).
- **Backup**: cadastre os segredos `SUPABASE_DB_URL` e `BACKUP_PASSPHRASE` (e, se
  quiser as fotos, `SUPABASE_SECRET_KEY`). Pegue o `SUPABASE_DB_URL` no projeto **já na
  conta do cliente** (botão **Connect** → **Session pooler**).
- Deixe o repositório **privado** (Settings → Danger Zone → Change visibility).

---

## Lista final

- [ ] Projeto do Supabase na organização do cliente (você como Owner/membro).
- [ ] Site novo publicado pelo GitHub e login funcionando.
- [ ] Site URL atualizado no Supabase (Authentication → URL Configuration).
- [ ] Site antigo desconectado e, depois, apagado.
- [ ] Backup rodando com ✓ verde.
- [ ] Repositório privado.
- [ ] Verificação em duas etapas ligada em todas as contas (sua e do cliente).
- [ ] Acessos do cliente guardados num gerenciador de senhas.
