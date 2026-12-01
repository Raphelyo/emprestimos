# Empréstimos — sistema de controle de empréstimos (SaaS)

Aplicativo para **vender a clientes** (pessoas e empresas que emprestam dinheiro) controlarem empréstimos, parcelas, pagamentos e cobranças.
Funciona **no navegador (site)**, no **Android** e no **iPhone**, com um único código.

Você (dono do sistema) tem um **Painel do Administrador** para cadastrar clientes, **bloquear/desbloquear** acesso e definir **até quando** cada cliente pode usar.

Tudo é feito **pelo navegador** — nada precisa ser instalado no seu computador.

---

## Sumário

1. [O que o sistema faz](#1-o-que-o-sistema-faz)
2. [Contas de que você vai precisar](#2-contas-de-que-você-vai-precisar)
3. [Passo 1 — Banco de dados (Supabase)](#3-passo-1--banco-de-dados-supabase)
4. [Passo 2 — Funções do servidor (Edge Functions)](#4-passo-2--funções-do-servidor-edge-functions)
5. [Passo 3 — Seu usuário de administrador](#5-passo-3--seu-usuário-de-administrador)
6. [Passo 4 — Site na internet (Vercel)](#6-passo-4--site-na-internet-vercel)
7. [Passo 5 — Ajustes finais de login e e-mails](#7-passo-5--ajustes-finais-de-login-e-e-mails)
8. [Passo 6 — Aplicativo de celular (Expo EAS)](#8-passo-6--aplicativo-de-celular-expo-eas)
9. [Uso no dia a dia](#9-uso-no-dia-a-dia)
10. [WhatsApp](#10-whatsapp)
11. [LGPD, Termos de Uso e Política de Privacidade](#11-lgpd-termos-de-uso-e-política-de-privacidade)
12. [Perguntas frequentes e problemas comuns](#12-perguntas-frequentes-e-problemas-comuns)
13. [Para desenvolvedores](#13-para-desenvolvedores)

---

## 1. O que o sistema faz

**Painel do Administrador (você):**
- Lista de clientes com situação (ativo, bloqueado, expirado, vencendo), plano, validade e último acesso; busca e filtros.
- Cadastrar cliente: cria a empresa e envia um **convite por e-mail** para o responsável criar a senha.
- Bloquear/desbloquear, mudar plano e data de validade (botões +1 mês, +3 meses, +12 meses).
- Histórico (auditoria) de tudo que foi alterado em cada cliente.
- Quando o acesso está bloqueado ou vencido, o cliente vê **"Acesso bloqueado — fale com o suporte"**. O bloqueio é feito no próprio banco de dados (não dá para burlar pelo app).

**Área do cliente:**
- **Painel:** total a receber, a pagar, atrasados e próximos vencimentos.
- **Pessoas:** cadastro de tomadores/credores com histórico de empréstimos, pagamentos e cobranças.
- **Empréstimos:** "emprestei" (a receber) ou "peguei emprestado" (a pagar); sem juros, juros simples ou compostos (Tabela Price); **prévia das parcelas** antes de salvar; aviso quando a taxa passa de **1% ao mês** (Lei da Usura).
- **Pagamentos** totais ou parciais (abatidos das parcelas mais antigas primeiro).
- **Relatórios** por mês e por pessoa, com gráfico, e exportação em **PDF** e **Excel**.
- **Lembretes:** avisos no celular no dia do vencimento; no navegador, uma lista de lembretes.
- **Cobrar no WhatsApp:** abre o WhatsApp com uma mensagem educada e editável, e registra a cobrança.
- **Equipe:** o dono da empresa pode convidar funcionários e bloqueá-los.

---

## 2. Contas de que você vai precisar

| Serviço | Para quê | Custo |
|---|---|---|
| **GitHub** (você já tem) | Guarda o código | Gratuito |
| **Supabase** — supabase.com | Banco de dados, login, funções | Tem plano gratuito. **Para vender, use o plano pago**: projetos gratuitos podem ser pausados por inatividade e têm limites de e-mail. |
| **Vercel** — vercel.com | Publica o site | Tem plano gratuito (uso pessoal). Para uso comercial, verifique os termos e o plano Pro. |
| **Expo** — expo.dev | Gera o app de Android/iPhone | Tem plano gratuito com fila de espera |
| Google Play Console | Publicar na Play Store | Taxa única (consulte o valor atual) |
| Apple Developer | Publicar na App Store | Anuidade (consulte o valor atual) |
| Meta (WhatsApp Business) | Opcional — envio automático | Cobrança por mensagem |

> Dica: use sempre o **mesmo e-mail** e anote todas as senhas num gerenciador de senhas.

---

## 3. Passo 1 — Banco de dados (Supabase)

1. Entre em **supabase.com** → **Start your project** → entre com sua conta do GitHub.
2. Clique em **New project**:
   - **Name:** `emprestimos`
   - **Database Password:** clique em *Generate* e **guarde essa senha**.
   - **Region:** *South America (São Paulo)*.
   - Clique em **Create new project** e aguarde alguns minutos.
3. Criar as tabelas — escolha **uma** das opções:

   **Opção A (mais simples): colar no SQL Editor**
   1. No GitHub, abra a pasta `supabase/migrations` deste repositório.
   2. Abra o arquivo que termina em `_schema.sql`, clique no botão **Copy raw file** (ícone de copiar).
   3. No Supabase, menu lateral **SQL Editor** → **New query** → cole → **Run**. Deve aparecer *Success*.
   4. Repita, **nesta ordem**, com `_security_and_functions.sql` e depois `_reminders_cron.sql`.

   **Opção B (automática, pelo GitHub Actions)** — publica banco e funções de uma vez:
   1. No Supabase: clique na sua foto → **Account preferences** → **Access Tokens** → **Generate new token**. Copie.
   2. No Supabase: **Project Settings** → **General** → copie o **Project ID**.
   3. No GitHub, no repositório: **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, e crie:
      - `SUPABASE_ACCESS_TOKEN` = o token
      - `SUPABASE_PROJECT_REF` = o Project ID
      - `SUPABASE_DB_PASSWORD` = a senha do banco
   4. GitHub → aba **Actions** → **Publicar no Supabase** → **Run workflow**. Se ficar verde, pule o Passo 2.

4. Pegue as chaves do app: **Project Settings** → **API** (ou **API Keys**). Anote:
   - **Project URL** (ex.: `https://abcdxyz.supabase.co`)
   - **anon / public key** (ou **publishable key**). **Nunca** use nem compartilhe a chave `service_role`/`secret` fora do Supabase.

---

## 4. Passo 2 — Funções do servidor (Edge Functions)

> Se você usou a **Opção B** acima, as funções já foram publicadas. Confira em **Edge Functions** e vá para o item 4.

Para cada uma das 3 funções:

1. No Supabase: **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nome da função (exatamente assim): `admin-create-client`.
3. No GitHub, abra `supabase/functions/admin-create-client/index.ts`, copie todo o conteúdo e cole no editor (apague o exemplo que vier pronto).
4. Clique em **Deploy function**.
5. Repita com `invite-member` (pasta `supabase/functions/invite-member`).
6. Repita com `send-due-reminders`. Depois de publicada, abra a função → **Details/Settings** → **desligue** a opção **Enforce JWT Verification** (Verify JWT) e salve.

Depois, em **Edge Functions** → **Secrets**, adicione:
- `SITE_URL` = endereço do seu site na Vercel (você terá no Passo 4, ex.: `https://emprestimos.vercel.app/definir-senha`). Pode voltar aqui depois.

---

## 5. Passo 3 — Seu usuário de administrador

1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**.
   Coloque **seu e-mail** e uma senha forte, marque **Auto Confirm User** e crie.
2. **SQL Editor** → **New query** → copie o conteúdo de `supabase/seed.sql`, **troque** `SEU-EMAIL@exemplo.com` pelo seu e-mail → **Run**.
3. A última linha do resultado deve mostrar seu e-mail com `super_admin`. Pronto: ao entrar no app você verá o **Painel do Administrador**.

---

## 6. Passo 4 — Site na internet (Vercel)

1. Entre em **vercel.com** com sua conta do GitHub.
2. **Add New…** → **Project** → escolha o repositório `emprestimos` → **Import**.
3. Em **Environment Variables**, adicione:
   - `EXPO_PUBLIC_SUPABASE_URL` = Project URL do Supabase
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` = chave anon/publishable
   - (opcional) `EXPO_PUBLIC_SUPPORT_WHATSAPP` = seu WhatsApp de suporte, só números com DDD (ex.: `11999999999`). Aparece na tela de acesso bloqueado.
   - (opcional) `EXPO_PUBLIC_SITE_URL` = o endereço final do site (ex.: `https://emprestimos.vercel.app`)
4. Clique em **Deploy**. As configurações de build já estão no arquivo `vercel.json`.
5. Ao terminar, copie o endereço do site (ex.: `https://emprestimos.vercel.app`).

> Sempre que mudar uma variável na Vercel, vá em **Deployments** → **⋯** → **Redeploy** para valer.
> Cada alteração no GitHub (branch principal) publica o site automaticamente.

---

## 7. Passo 5 — Ajustes finais de login e e-mails

No Supabase → **Authentication**:

1. **URL Configuration:**
   - **Site URL:** endereço da Vercel (ex.: `https://emprestimos.vercel.app`)
   - **Redirect URLs:** adicione `https://emprestimos.vercel.app/definir-senha`
2. **Sign In / Providers** (ou **Providers → Email**): **desligue "Allow new users to sign up"**. Assim só entra quem você convidar.
3. **Emails / Email Templates** — traduza para português:
   - **Invite user** — assunto: `Seu acesso ao sistema de empréstimos`; corpo:
     ```html
     <h2>Bem-vindo(a)!</h2>
     <p>Você recebeu acesso ao sistema de controle de empréstimos.</p>
     <p><a href="{{ .ConfirmationURL }}">Clique aqui para criar sua senha</a></p>
     ```
   - **Reset password** — assunto: `Criar nova senha`; corpo:
     ```html
     <p>Recebemos um pedido para criar uma nova senha.</p>
     <p><a href="{{ .ConfirmationURL }}">Clique aqui para criar sua nova senha</a></p>
     <p>Se não foi você, ignore este e-mail.</p>
     ```
4. **E-mails em produção (importante):** o envio de e-mails padrão do Supabase é limitado a poucos por hora e serve só para testes.
   Configure um provedor de e-mail em **Project Settings → Authentication → SMTP Settings** (ex.: Resend, Brevo, Amazon SES), usando um e-mail do seu domínio.
5. Volte em **Edge Functions → Secrets** e confira o `SITE_URL` (Passo 2).

**Teste:** abra o site, entre com seu e-mail de administrador, clique em **Novo cliente**, cadastre um cliente de teste com outro e-mail seu e confira se o convite chega.

---

## 8. Passo 6 — Aplicativo de celular (Expo EAS)

> O site já funciona no navegador do celular. O app nativo é necessário para **avisos (notificações)** e para estar nas lojas.

1. Crie uma conta em **expo.dev** e crie um projeto chamado `emprestimos`.
2. No projeto, vá em **GitHub** (ou *Project settings → GitHub*) e **conecte o repositório** `emprestimos`.
3. A Expo mostrará um **Project ID**. No GitHub, edite o arquivo `app.json` (ícone de lápis) e adicione dentro de `"expo"`:
   ```json
   "extra": { "eas": { "projectId": "COLE-AQUI-O-PROJECT-ID" } },
   "owner": "seu-usuario-expo",
   ```
   No mesmo arquivo, troque `com.seunome.emprestimos` (em `ios.bundleIdentifier` e `android.package`) por um identificador seu, ex.: `com.suaempresa.emprestimos`. **Não mude depois de publicar nas lojas.**
4. Em **Environment variables** do projeto na Expo, crie `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SITE_URL` (e opcional `EXPO_PUBLIC_SUPPORT_WHATSAPP`) para os ambientes **preview** e **production**.
5. Na aba **Builds**, clique para criar um build:
   - **Android de teste:** perfil `preview` → gera um arquivo **APK** que pode ser instalado direto no celular (link para download).
   - **Lojas:** perfil `production` (Android gera AAB para a Play Store; iPhone exige conta Apple Developer).
6. Para enviar às lojas, use **Submit** na Expo (precisa das contas Google Play / Apple).

> As telas da Expo mudam com frequência. Se algum nome de botão for diferente, procure na documentação: docs.expo.dev → "EAS Build" e "Build from GitHub".

---

## 9. Uso no dia a dia

- **Novo cliente:** Painel do Administrador → *Novo cliente*. O cliente recebe o convite e cria a senha.
- **Renovar:** abra o cliente → *+1 mês* (ou outro) → *Salvar*.
- **Bloquear por falta de pagamento:** abra o cliente → *Bloquear acesso*. Os dados **não são apagados**; ao desbloquear, tudo volta.
- **Vencimento automático:** quando a data de validade passa, o acesso é bloqueado sozinho.
- **Cliente esqueceu a senha:** ele usa *Esqueci minha senha* na tela de login.
- **Filtro "Vencendo (7 dias)":** mostra quem precisa renovar em breve.

---

## 10. WhatsApp

### Fase 1 — "Cobrar no WhatsApp" (já funciona)
Botão **Cobrar** no Painel, nos Lembretes e no empréstimo. Abre o WhatsApp (web ou app) com o texto pronto; quem envia é o próprio usuário. O texto pode ser editado antes, e o modelo padrão pode ser alterado em **Ajustes**. Cada cobrança fica registrada no histórico da pessoa.

### Fase 2 — envio automático pela API oficial (desligado até configurar)
Envia, todo dia às 9h (Brasília), lembretes de parcelas que vencem em X dias, **somente** para clientes que ativarem "Envio automático" em **Ajustes**.

1. **Meta:** crie uma conta em **business.facebook.com** e verifique a empresa.
2. Em **developers.facebook.com** → *Meus apps* → *Criar app* → tipo **Empresa** → adicione o produto **WhatsApp**.
3. Cadastre e verifique um **número de telefone** exclusivo para a API (não pode estar em uso no WhatsApp comum).
4. Anote o **Phone number ID** (em *WhatsApp → Configuração da API*).
5. Crie um **token permanente**: *Configurações do negócio → Usuários do sistema* → crie um usuário do sistema (Admin) → *Gerar token* com permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
6. Crie um **modelo de mensagem** (*WhatsApp Manager → Modelos de mensagem*):
   - Nome: `lembrete_parcela` · Categoria: **Utilidade** · Idioma: **Português (BR)**
   - Corpo (exemplo): `Olá, {{1}}! Lembrete: a parcela de {{2}} vence em {{3}}. Qualquer dúvida, estamos à disposição.`
   - Aguarde a aprovação da Meta.
7. No Supabase → **Edge Functions → Secrets**, adicione:
   - `WHATSAPP_TOKEN` = token permanente
   - `WHATSAPP_PHONE_NUMBER_ID` = Phone number ID
   - `WHATSAPP_TEMPLATE_NAME` = `lembrete_parcela`
   - `CRON_SECRET` = uma senha longa inventada por você (ex.: 40 letras e números)
8. No Supabase → **SQL Editor**, rode (trocando os valores):
   ```sql
   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'project_url');
   select vault.create_secret('A-MESMA-SENHA-DO-CRON_SECRET', 'cron_secret');
   ```
9. O agendamento já foi criado pela migration. Para conferir: **Integrations → Cron** (ou *Database → Cron Jobs*) → `send-due-reminders`.
10. Cada cliente liga o envio em **Ajustes → Envio automático** e escolhe os dias de antecedência.

Sem os segredos do WhatsApp, a função **não envia nada** (responde "skipped"). Os envios ficam registrados no histórico de cobranças de cada pessoa.

> Cobranças devem respeitar o **Código de Defesa do Consumidor (art. 42)**: nada de ameaças, constrangimento ou excesso de mensagens. Envie apenas para quem autorizou o contato.

---

## 11. LGPD, Termos de Uso e Política de Privacidade

O sistema guarda **dados pessoais** (nomes, telefones, CPF, valores devidos). Pela **LGPD (Lei 13.709/2018)**:

- **Você** é o *controlador* dos dados dos seus clientes (quem compra o sistema) e o *operador* dos dados dos tomadores que eles cadastram. Os seus clientes são os *controladores* desses dados.
- O app já tem páginas de **Termos de Uso** (`/termos`) e **Política de Privacidade** (`/privacidade`) com **textos-modelo**. Antes de vender:
  1. Peça a um **advogado** para revisar.
  2. Preencha nome da empresa, CNPJ, e-mail de contato e encarregado (DPO) — arquivos `src/app/termos.tsx` e `src/app/privacidade.tsx` (dá para editar pelo GitHub, no ícone de lápis).
  3. Tenha um **contrato** com cada cliente prevendo o tratamento de dados.
- Segurança já incluída: login com senha, HTTPS, e separação dos dados de cada cliente no banco (**Row Level Security**). Nem o administrador vê os empréstimos dos clientes pelo app.
- Pedidos de exclusão de dados: feitos pelo Supabase (Table Editor) ou excluindo a pessoa no app.
- **Juros:** empréstimos entre particulares estão sujeitos à **Lei da Usura** (Decreto 22.626/1933) e ao **Código Civil (art. 591)**. O app avisa quando a taxa passa de 1% ao mês, mas a responsabilidade é de quem empresta. Atividade habitual de empréstimo pode exigir autorização do Banco Central — consulte um advogado.

---

## 12. Perguntas frequentes e problemas comuns

- **A tela diz "O app ainda não foi ligado ao banco de dados".** Faltam as variáveis `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` na Vercel (ou Expo). Cadastre e faça *Redeploy*.
- **O convite não chegou.** Veja o spam; confira o SMTP (Passo 5); veja *Authentication → Logs* no Supabase.
- **O link do convite abre a tela de login dizendo que expirou.** Confira *Site URL* e *Redirect URLs* (Passo 5) e o segredo `SITE_URL`. Os links expiram — reenvie criando o cliente de novo com outro e-mail ou use "Esqueci minha senha".
- **"Este e-mail já possui cadastro"** ao criar cliente: o e-mail já existe em *Authentication → Users*.
- **Eu (admin) entro e vejo "Acesso bloqueado".** O `seed.sql` não foi rodado com o seu e-mail exato.
- **Cliente diz que está bloqueado mas pagou.** Abra o cliente → confira status e validade → *Salvar*. Peça para ele tocar em *Tentar novamente*.

---

## 13. Para desenvolvedores

Stack: Expo SDK 58 + TypeScript + expo-router (Android, iOS e web), Supabase (Postgres, Auth, RLS, Edge Functions, pg_cron), Vercel (web estático, `output: single` + rewrites SPA), Expo EAS.

```
src/app/            telas (expo-router)
  (app)/            área do cliente (painel, pessoas, empréstimos, relatórios, lembretes, ajustes)
  admin/            painel do super_admin
src/components/     componentes de interface
src/lib/            supabase, autenticação, juros (interest.ts), formatação, exportação, WhatsApp
supabase/migrations SQL (tabelas, RLS, funções, cron)
supabase/functions  Edge Functions (Deno): admin-create-client, invite-member, send-due-reminders
__tests__/          testes (jest) do cálculo de juros e formatação
```

Comandos (num ambiente com Node 22):

```bash
npm ci
```

```bash
npx tsc --noEmit
```

```bash
npx jest
```

```bash
npx expo export --platform web
```

```bash
npx expo start
```

Regras de negócio no banco:
- `has_active_access()` — usuário ativo + empresa ativa + `access_until` não vencido (fuso de São Paulo). Todas as policies das tabelas de negócio dependem dela.
- `create_loan()` cria empréstimo + parcelas numa transação (valida quantidade e soma).
- `payments` → trigger `recalc_loan()` redistribui todos os pagamentos nas parcelas (ordem de número) e atualiza o status do empréstimo; recusa pagamento acima do saldo.
- Funções `admin_*` só funcionam para `super_admin` e gravam em `admin_audit`.
- Perfis são criados por trigger em `auth.users`; empresa e papel só são definidos por service role (Edge Function) ou SQL.
