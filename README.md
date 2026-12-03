# Empréstimos — sistema de controle de empréstimos (SaaS)

Aplicativo para **vender a clientes** (pessoas e empresas que emprestam dinheiro) controlarem empréstimos, parcelas, pagamentos e cobranças.
Funciona **no navegador (site)**, no **Android** (arquivo APK) e no **iPhone** (app instalado pelo Safari), com um único código.

Você (dono do sistema) tem um **Painel do Administrador** para cadastrar clientes, **bloquear/desbloquear** acesso e definir **até quando** cada cliente pode usar.

**Tudo roda em planos gratuitos** e tudo é feito **pelo navegador** — nada precisa ser instalado no seu computador.

---

## Sumário

1. [O que o sistema faz](#1-o-que-o-sistema-faz)
2. [Contas de que você vai precisar (todas grátis)](#2-contas-de-que-você-vai-precisar-todas-grátis)
3. [Passo 1 — Banco de dados (Supabase)](#3-passo-1--banco-de-dados-supabase)
4. [Passo 2 — Funções do servidor (Edge Functions)](#4-passo-2--funções-do-servidor-edge-functions)
5. [Passo 3 — Seu usuário de administrador](#5-passo-3--seu-usuário-de-administrador)
6. [Passo 4 — Fechar o cadastro público](#6-passo-4--fechar-o-cadastro-público)
7. [Passo 5 — Site na internet (Cloudflare Pages)](#7-passo-5--site-na-internet-cloudflare-pages)
8. [Passo 6 — Robôs do GitHub: manter o Supabase ativo e backup](#8-passo-6--robôs-do-github-manter-o-supabase-ativo-e-backup)
9. [Passo 7 — Android (APK) e iPhone (app pelo Safari)](#9-passo-7--android-apk-e-iphone-app-pelo-safari)
10. [Uso no dia a dia (clientes, senhas, renovação)](#10-uso-no-dia-a-dia-clientes-senhas-renovação)
11. [WhatsApp](#11-whatsapp)
12. [Limites e riscos do plano gratuito — e o que contratar primeiro](#12-limites-e-riscos-do-plano-gratuito--e-o-que-contratar-primeiro)
13. [LGPD, Termos de Uso e Política de Privacidade](#13-lgpd-termos-de-uso-e-política-de-privacidade)
14. [Perguntas frequentes e problemas comuns](#14-perguntas-frequentes-e-problemas-comuns)
15. [Para desenvolvedores](#15-para-desenvolvedores)

---

## 1. O que o sistema faz

**Painel do Administrador (você):**
- Lista de clientes com situação (ativo, bloqueado, expirado, vencendo), plano, validade e último acesso; busca e filtros.
- **Novo cliente:** cria a empresa e o login do responsável com uma **senha temporária**. A senha aparece **uma vez** na tela, com botão de **copiar** e uma **mensagem pronta para o WhatsApp**. No primeiro acesso o cliente é obrigado a criar a própria senha.
- **Gerar nova senha temporária** quando o cliente esquecer a senha.
- Bloquear/desbloquear, mudar plano e data de validade (botões +1 mês, +3 meses, +12 meses).
- Histórico (auditoria) de tudo que foi alterado em cada cliente.
- Quando o acesso está bloqueado ou vencido, o cliente vê **"Acesso bloqueado — fale com o suporte"**. O bloqueio é feito no próprio banco de dados (não dá para burlar pelo app).

**Área do cliente:**
- **Painel:** total a receber, a pagar, atrasados e próximos vencimentos.
- **Pessoas:** cadastro de tomadores/credores com histórico de empréstimos, pagamentos e cobranças.
- **Empréstimos:** "emprestei" (a receber) ou "peguei emprestado" (a pagar); sem juros, juros simples ou compostos (Tabela Price); **prévia das parcelas** antes de salvar; aviso quando a taxa passa de **1% ao mês** (Lei da Usura).
- **Pagamentos** totais ou parciais (abatidos das parcelas mais antigas primeiro).
- **Relatórios** por mês e por pessoa, com gráfico, e exportação em **PDF** e **Excel**.
- **Lembretes:** avisos no celular Android (APK) no dia do vencimento; no navegador/iPhone, uma lista de lembretes.
- **Cobrar no WhatsApp:** abre o WhatsApp com uma mensagem educada e editável, e registra a cobrança.
- **Equipe:** o dono da empresa cadastra funcionários (também com senha temporária), gera nova senha e bloqueia.

---

## 2. Contas de que você vai precisar (todas grátis)

| Serviço | Para quê | Custo |
|---|---|---|
| **GitHub** (você já tem) | Guarda o código e roda os "robôs" (manter ativo + backup) | Grátis |
| **Supabase** — supabase.com | Banco de dados, login e funções do servidor | Plano Free |
| **Cloudflare** — cloudflare.com | Publica o site (Cloudflare Pages). **Permite uso comercial no plano grátis.** | Grátis |
| **Expo** — expo.dev | Gera o arquivo APK do Android | Plano Free (com fila e cota mensal de builds) |

**Não usamos:** Vercel (o plano grátis proíbe uso comercial), Google Play / App Store (taxas), envio de e-mail pelo Supabase (limite de poucos e-mails por hora), API paga do WhatsApp.

> **Antes de começar:** o site e os robôs usam o código da branch **`main`** do GitHub. Se esta versão ainda estiver num *Pull Request*, abra o Pull Request no GitHub e clique em **Merge pull request**.
>
> Dica: use sempre o **mesmo e-mail** e anote todas as senhas num gerenciador de senhas.

---

## 3. Passo 1 — Banco de dados (Supabase)

1. Entre em **supabase.com** → **Start your project** → entre com sua conta do GitHub.
2. Clique em **New project**:
   - **Name:** `emprestimos`
   - **Database Password:** crie uma senha **só com letras e números** (sem símbolos — facilita o backup) e **guarde essa senha**.
   - **Region:** *South America (São Paulo)*.
   - **Plan:** Free.
   - Clique em **Create new project** e aguarde alguns minutos.
3. Criar as tabelas — escolha **uma** das opções:

   **Opção A (mais simples): colar no SQL Editor**
   1. No GitHub, abra a pasta `supabase/migrations` deste repositório.
   2. Abra o arquivo que termina em `_schema.sql` e clique no botão **Copy raw file** (ícone de copiar).
   3. No Supabase, menu lateral **SQL Editor** → **New query** → cole → **Run**. Deve aparecer *Success*.
   4. Repita, **nesta ordem**, com:
      - `..._security_and_functions.sql`
      - `..._reminders_cron.sql`
      - `..._free_plan.sql` (senha temporária, tabela `health` e WhatsApp automático desligado)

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

> Se você usou a **Opção B** acima, as funções já foram publicadas. Confira em **Edge Functions** e vá para o Passo 3.

Publique estas **3** funções, uma de cada vez:

| Nome (exatamente assim) | Arquivo no GitHub | Para quê |
|---|---|---|
| `admin-create-client` | `supabase/functions/admin-create-client/index.ts` | Você cria um cliente com senha temporária |
| `invite-member` | `supabase/functions/invite-member/index.ts` | O cliente cadastra funcionários com senha temporária |
| `reset-user-password` | `supabase/functions/reset-user-password/index.ts` | Gerar nova senha temporária |

Para cada uma:

1. No Supabase: **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Digite o **nome** da tabela acima.
3. No GitHub, abra o arquivo correspondente, clique em **Copy raw file**, e cole no editor (apague o exemplo que vier pronto).
4. Clique em **Deploy function**. Deixe a opção **Verify JWT / Enforce JWT Verification** **ligada** (padrão).

**Segredos:** estas 3 funções **não precisam** de nenhum segredo extra (o Supabase já fornece a URL e a chave interna automaticamente).

> A função `send-due-reminders` (WhatsApp automático, pago) **não precisa ser publicada**. Veja a seção [WhatsApp](#11-whatsapp).

---

## 5. Passo 3 — Seu usuário de administrador

1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**.
   Coloque **seu e-mail** e uma senha forte, marque **Auto Confirm User** e crie.
2. **SQL Editor** → **New query** → copie o conteúdo de `supabase/seed.sql`, **troque** `SEU-EMAIL@exemplo.com` pelo seu e-mail → **Run**.
3. A última linha do resultado deve mostrar seu e-mail com `super_admin`. Pronto: ao entrar no app você verá o **Painel do Administrador**.

---

## 6. Passo 4 — Fechar o cadastro público

Ninguém deve conseguir criar conta sozinho — só quem você cadastrar.

1. Supabase → **Authentication** → **Sign In / Providers** (em versões antigas: *Providers → Email* ou *Settings*).
2. **Desligue** a opção **"Allow new users to sign up"** e salve.

O cadastro de clientes pelo seu painel continua funcionando normalmente (ele usa uma função do servidor).

> Não é preciso configurar e-mail (SMTP), modelos de e-mail nem "Redirect URLs": o sistema **não envia e-mails**. Senhas temporárias são enviadas por você, pelo WhatsApp.

---

## 7. Passo 5 — Site na internet (Cloudflare Pages)

1. Crie uma conta grátis em **dash.cloudflare.com** (pode usar o mesmo e-mail).
2. No menu lateral: **Workers & Pages** (ou **Compute → Workers & Pages**) → **Create** → aba **Pages** → **Import an existing Git repository** (ou *Connect to Git*).
   > Se aparecer só a tela de "Workers", procure o link **"Looking to deploy Pages? Get started"**.
3. Clique em **Connect GitHub**, autorize e escolha o repositório `emprestimos` → **Begin setup**.
4. Preencha:
   - **Project name:** `emprestimos` (o site ficará em `https://emprestimos.pages.dev`; se o nome estiver ocupado, escolha outro).
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** `npx expo export --platform web`
   - **Build output directory:** `dist`
5. Abra **Environment variables (advanced)** e adicione:
   - `EXPO_PUBLIC_SUPABASE_URL` = Project URL do Supabase
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` = chave anon/publishable
   - `NODE_VERSION` = `22`
   - (opcional) `EXPO_PUBLIC_SUPPORT_WHATSAPP` = seu WhatsApp de suporte, só números com DDD (ex.: `11999999999`). Aparece na tela de acesso bloqueado e no botão "Esqueci minha senha".
   - (opcional) `EXPO_PUBLIC_SITE_URL` = o endereço final do site (ex.: `https://emprestimos.pages.dev`). Vai na mensagem de acesso que você manda ao cliente.
6. Clique em **Save and Deploy**. Em alguns minutos o site estará no ar.

O que já vem pronto no código (você não precisa fazer nada):
- `public/_redirects` — qualquer endereço do app (ex.: `/painel`) abre corretamente, mesmo atualizando a página.
- `public/_headers` — cabeçalhos de segurança.
- `public/manifest.webmanifest`, `public/sw.js` e ícones — o site vira um **app instalável (PWA)**.

> Sempre que mudar uma variável no Cloudflare, vá em **Deployments** → no último deploy, **⋯** → **Retry deployment** para valer.
> Cada alteração na branch `main` do GitHub publica o site automaticamente.
>
> **Ícone do app:** os ícones ficam em `public/icons/` (192×192, 512×512, `maskable-512.png` e `apple-touch-icon.png` 180×180) e em `assets/icon.png`. Para trocar pelo seu logotipo, envie arquivos PNG com os **mesmos nomes e tamanhos** pelo GitHub (*Add file → Upload files*).

---

## 8. Passo 6 — Robôs do GitHub: manter o Supabase ativo e backup

O GitHub roda dois "robôs" grátis (GitHub Actions):

| Robô | Quando roda | O que faz |
|---|---|---|
| **Manter Supabase ativo** (`keepalive.yml`) | A cada 3 dias | Faz uma leitura minúscula no banco, para o Supabase **não pausar** o projeto gratuito por inatividade (ele pausa após 7 dias sem uso). |
| **Backup do banco** (`backup.yml`) | Todo domingo de madrugada | Copia o banco inteiro dos seus clientes para um arquivo compactado e guarda no GitHub por **90 dias**. O backup **nunca** é salvo dentro do código. |

**1. Deixe o repositório PRIVADO** (GitHub → **Settings** → **General** → lá embaixo, *Danger Zone* → **Change visibility** → *Private*). Quem tem acesso ao repositório consegue baixar os backups.

**2. Cadastre os segredos:** GitHub → repositório → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Nome do segredo | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase (ex.: `https://abcdxyz.supabase.co`) |
| `SUPABASE_ANON_KEY` | chave anon/publishable |
| `SUPABASE_DB_URL` | Supabase → botão **Connect** (no topo) → **Session pooler** → copie a *connection string* (começa com `postgresql://postgres.`…`pooler.supabase.com:5432/postgres`) e **troque `[YOUR-PASSWORD]` pela senha do banco**. |
| `BACKUP_PASSPHRASE` *(opcional, recomendado)* | Uma senha longa inventada por você. Se existir, o backup é **criptografado**. **Guarde-a** — sem ela o backup não abre. |

**3. Teste agora:** GitHub → aba **Actions** → **Manter Supabase ativo** → **Run workflow**. Depois **Backup do banco** → **Run workflow**. Os dois devem ficar **verdes** ✅.

**Baixar um backup:** Actions → **Backup do banco** → clique numa execução → no fim da página, em **Artifacts**, baixe `backup-N`. Dentro há:
- `emprestimos_public_DATA.sql.gz` — empresas, pessoas, empréstimos, parcelas, pagamentos, cobranças;
- `emprestimos_auth_DATA.sql.gz` — usuários do login.
(Com `BACKUP_PASSPHRASE`, os arquivos terminam em `.gpg`.) São arquivos SQL padrão do PostgreSQL; **restaurar exige ajuda de um técnico**.

> Se um robô falhar, o GitHub envia um e-mail. Verifique se o projeto do Supabase não foi pausado (no painel do Supabase aparece **Restore project**) e rode o robô de novo.
> Em repositório privado o GitHub dá uma cota mensal grátis de minutos de Actions; estes robôs usam só alguns minutos por mês.

---

## 9. Passo 7 — Android (APK) e iPhone (app pelo Safari)

Não publicamos nas lojas (Google Play / App Store) por enquanto.

### iPhone / iPad — app pelo Safari (PWA)
Envie ao cliente o endereço do site. No iPhone:
1. Abra o endereço no **Safari** (precisa ser o Safari).
2. Toque em **Compartilhar** (quadrado com seta para cima).
3. Toque em **Adicionar à Tela de Início** → **Adicionar**.
4. O ícone **Empréstimos** aparece na tela inicial e abre em tela cheia, como um app.

No Android, pelo Chrome, também dá para instalar o site: menu **⋮** → **Instalar app** / **Adicionar à tela inicial**.

> No iPhone os lembretes aparecem na tela **Lembretes** do app (não há aviso automático no celular).

### Android — arquivo APK (com avisos de vencimento)
1. Crie uma conta em **expo.dev** e crie um projeto chamado `emprestimos`.
2. No projeto, vá em **GitHub** (ou *Project settings → GitHub*) e **conecte o repositório** `emprestimos`.
3. A Expo mostrará um **Project ID**. No GitHub, edite o arquivo `app.json` (ícone de lápis) e adicione dentro de `"expo"`:
   ```json
   "extra": { "eas": { "projectId": "COLE-AQUI-O-PROJECT-ID" } },
   "owner": "seu-usuario-expo",
   ```
   No mesmo arquivo, troque `com.seunome.emprestimos` (em `ios.bundleIdentifier` e `android.package`) por um identificador seu, ex.: `com.suaempresa.emprestimos`. **Depois de distribuir o APK, não mude mais.**
4. Em **Environment variables** do projeto na Expo, crie `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SITE_URL` (e opcional `EXPO_PUBLIC_SUPPORT_WHATSAPP`) para o ambiente **preview**.
5. Na aba **Builds** → **Create build** (ou *Build from GitHub*) → plataforma **Android** → perfil **`preview`** → branch `main`.
6. Aguarde (no plano grátis pode haver fila). No fim aparece o link para baixar o **APK**.
7. Envie esse link ao cliente pelo WhatsApp. No celular ele abre o link, baixa e toca no arquivo; o Android pede para **permitir instalar apps desta fonte** → permitir → **Instalar**.

> A cada nova versão do app, gere um novo APK e envie de novo o link. O site e o app do iPhone se atualizam sozinhos.
> As telas da Expo mudam com frequência. Se algum nome de botão for diferente, procure na documentação: docs.expo.dev → "EAS Build" e "Build from GitHub".

---

## 10. Uso no dia a dia (clientes, senhas, renovação)

**Cadastrar um cliente**
1. Painel do Administrador → **Novo cliente** → preencha empresa, responsável, e-mail (será o login), telefone, plano e validade → **Criar cliente**.
2. Aparece a tela **Dados de acesso** com a **senha temporária** (só aparece desta vez).
3. Toque em **Enviar no WhatsApp** (abre a conversa com o telefone informado e a mensagem pronta) ou **Copiar mensagem** / **Copiar senha**.
4. O cliente entra com o e-mail e a senha temporária e o sistema pede **"Defina sua nova senha"** antes de qualquer outra coisa.

**Cliente esqueceu a senha** → abra o cliente → **Gerar nova senha temporária** → envie pelo WhatsApp. A senha antiga deixa de funcionar e ele cria uma nova no próximo acesso.
(O botão "Esqueci minha senha" da tela de login apenas orienta a pessoa e abre o WhatsApp do suporte, se `EXPO_PUBLIC_SUPPORT_WHATSAPP` estiver configurado.)

**Funcionários do cliente** → o dono da empresa, em **Ajustes → Equipe**, cadastra o funcionário (gera senha temporária) e pode gerar **Nova senha** ou bloquear.

**Trocar a própria senha** → **Ajustes → Trocar senha**.

**Renovar:** abra o cliente → *+1 mês* (ou outro) → *Salvar*.
**Bloquear por falta de pagamento:** abra o cliente → *Bloquear acesso*. Os dados **não são apagados**; ao desbloquear, tudo volta.
**Vencimento automático:** quando a data de validade passa, o acesso é bloqueado sozinho.
**Filtro "Vencendo (7 dias)":** mostra quem precisa renovar em breve.

---

## 11. WhatsApp

### Botão "Cobrar no WhatsApp" (o que usamos — grátis)
Botão **Cobrar** no Painel, nos Lembretes e no empréstimo. Abre o WhatsApp (web ou app) com o texto pronto pelo link `wa.me`; quem envia é o próprio usuário. O texto pode ser editado antes, e o modelo padrão pode ser alterado em **Ajustes**. Cada cobrança fica registrada no histórico da pessoa.

> Cobranças devem respeitar o **Código de Defesa do Consumidor (art. 42)**: nada de ameaças, constrangimento ou excesso de mensagens.

### Envio automático pela API oficial (Meta) — **opção PAGA, desligada**
O código existe (`supabase/functions/send-due-reminders`), mas está **desligado** e **sem agendamento**, porque a Meta cobra por mensagem. Fica para quando houver receita. Para ligar no futuro (ideal com ajuda técnica):
1. Criar conta no **Meta Business**, app com o produto **WhatsApp**, número exclusivo, **token permanente** e um **modelo de mensagem** aprovado (ex.: `lembrete_parcela` com `{{1}}` nome, `{{2}}` valor, `{{3}}` vencimento).
2. Publicar a função `send-due-reminders` (Edge Functions → Via Editor) e **desligar** *Verify JWT* nela.
3. Em **Edge Functions → Secrets**: `WHATSAPP_AUTO_ENABLED` = `true`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `CRON_SECRET` (senha longa inventada).
4. No **SQL Editor**:
   ```sql
   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'project_url');
   select vault.create_secret('A-MESMA-SENHA-DO-CRON_SECRET', 'cron_secret');
   select cron.schedule('send-due-reminders', '0 12 * * *', $$select public.invoke_due_reminders();$$);
   ```
5. No Cloudflare (e na Expo), variável `EXPO_PUBLIC_WHATSAPP_AUTO` = `true` e novo deploy — assim aparece em **Ajustes** a opção "Envio automático" para cada cliente ligar.

Enquanto `WHATSAPP_AUTO_ENABLED` não for `true`, a função **não envia nada**.

---

## 12. Limites e riscos do plano gratuito — e o que contratar primeiro

Valores aproximados na data deste texto — confira sempre nas páginas de preço de cada serviço.

| Serviço | Limite / risco no plano grátis | O que já fizemos |
|---|---|---|
| **Supabase Free** | **500 MB** de banco de dados (texto ocupa pouco: dá para muitos clientes, mas acompanhe em *Project Settings → Usage*). | — |
| | O projeto é **pausado após 7 dias sem uso**. | Robô "Manter Supabase ativo" a cada 3 dias. |
| | **Sem backup oficial** (se algo for apagado, o Supabase não recupera). | Robô "Backup do banco" semanal, 90 dias. |
| | **Sem suporte** (só fórum/comunidade). Sem garantia de disponibilidade. | — |
| | E-mail embutido limitado a poucos por hora. | Não usamos e-mail: senha temporária via WhatsApp. |
| **Cloudflare Pages** | Limite mensal de builds (deploys); tráfego do site é ilimitado. Uso comercial permitido. | — |
| **GitHub Actions** | Repositório privado: cota mensal de minutos e de espaço para artifacts. | Robôs leves; backups compactados. |
| **Expo (EAS) Free** | Fila de espera e cota mensal de builds. | Só geramos APK quando houver nova versão. |

**Riscos que você assume no plano grátis:** o sistema pode ficar fora do ar sem aviso; se o robô falhar e o projeto pausar, os clientes ficam sem acesso até você clicar em **Restore** no Supabase; o backup semanal pode perder até 7 dias de dados; restaurar backup exige ajuda técnica. Deixe isso claro no contrato com seus clientes.

**Quando houver receita, contrate nesta ordem:**
1. **Supabase Pro** — sem pausa por inatividade, **backups diários automáticos**, mais espaço (8 GB) e suporte por e-mail. É o upgrade mais importante. (Pode desligar o robô "Manter Supabase ativo" depois.)
2. **Domínio próprio** (ex.: `suaempresa.com.br`, registrado no registro.br) apontado para o Cloudflare Pages (*Custom domains*). Passa mais confiança e permite um e-mail profissional.
3. Depois, se quiser: provedor de e-mail (SMTP) para "esqueci minha senha" automático, publicação nas lojas (Google Play / App Store) e WhatsApp automático (Meta).

---

## 13. LGPD, Termos de Uso e Política de Privacidade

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

## 14. Perguntas frequentes e problemas comuns

- **A tela diz "O app ainda não foi ligado ao banco de dados".** Faltam as variáveis `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` no Cloudflare Pages (ou na Expo). Cadastre e faça *Retry deployment*.
- **Entro e aparece "Não foi possível verificar seu acesso".** Confira se rodou **todas** as migrations, inclusive `_free_plan.sql`, e se o projeto do Supabase não está pausado.
- **"Este e-mail já possui cadastro"** ao criar cliente: o e-mail já existe em *Authentication → Users*. Use outro e-mail ou gere uma nova senha para o cliente existente.
- **Perdi a senha temporária antes de enviar.** Abra o cliente → **Gerar nova senha temporária**.
- **O cliente diz que a senha não funciona.** Confira se ele digitou o e-mail certo e a senha com letras maiúsculas/minúsculas exatamente iguais (use **Copiar mensagem**). Se precisar, gere outra.
- **Eu (admin) entro e vejo "Acesso bloqueado".** O `seed.sql` não foi rodado com o seu e-mail exato.
- **Cliente diz que está bloqueado mas pagou.** Abra o cliente → confira status e validade → *Salvar*. Peça para ele tocar em *Tentar novamente*.
- **O Supabase pausou o projeto.** Entre em supabase.com → projeto → **Restore project**. Depois confira se o robô "Manter Supabase ativo" está verde em *Actions*.
- **O robô de backup falhou com erro de senha/conexão.** Confira o segredo `SUPABASE_DB_URL` (precisa ser o *Session pooler* e com a senha no lugar de `[YOUR-PASSWORD]`, sem os colchetes). Se a senha tiver símbolos, troque a senha do banco em *Project Settings → Database* por uma só com letras e números e atualize o segredo.
- **No iPhone não aparece "Adicionar à Tela de Início".** Precisa abrir no **Safari** (não no Chrome nem dentro do WhatsApp). No WhatsApp, toque no link → **⋯** → *Abrir no Safari*.
- **Atualizei o site mas o celular mostra a versão antiga.** Feche o app/aba e abra de novo (o app busca a versão nova sempre que há internet).

---

## 15. Para desenvolvedores

Stack: Expo SDK 58 + TypeScript + expo-router (Android, iOS e web), Supabase (Postgres, Auth, RLS, Edge Functions), Cloudflare Pages (web estático, `output: single` + `_redirects` SPA), PWA (manifest + service worker), Expo EAS (APK via perfil `preview`), GitHub Actions (CI, keepalive, backup).

```
src/app/              telas (expo-router)
  (app)/              área do cliente (painel, pessoas, empréstimos, relatórios, lembretes, ajustes)
  admin/              painel do super_admin
  definir-senha.tsx   troca obrigatória de senha (must_change_password) e "Trocar senha"
src/components/       componentes (TempPasswordCard: senha temporária + WhatsApp)
src/lib/              supabase, autenticação, juros, formatação, exportação, WhatsApp, features (flags)
public/               index.html (template web com metas PWA/iOS), manifest, sw.js, ícones, _redirects, _headers
supabase/migrations   SQL (tabelas, RLS, funções, health, must_change_password)
supabase/functions    Edge Functions (Deno): admin-create-client, invite-member, reset-user-password,
                      send-due-reminders (desligada: WHATSAPP_AUTO_ENABLED)
.github/workflows     ci.yml, deploy-supabase.yml (manual), keepalive.yml, backup.yml
__tests__/            testes (jest) do cálculo de juros e formatação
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
- Perfis são criados por trigger em `auth.users`; empresa, papel e `must_change_password` só são definidos por service role (Edge Function) ou SQL. O próprio usuário só pode limpar o aviso (`clear_must_change_password()`), depois de `auth.updateUser({ password })`.
- Contas são criadas com `auth.admin.createUser({ email, password, email_confirm: true })` — nenhum e-mail é enviado.
- Service worker (`public/sw.js`): só faz cache de arquivos do próprio domínio (`/`, `/_expo/`, `/assets/`, `/icons/`); qualquer requisição a outro domínio (Supabase) passa direto, sem cache.
