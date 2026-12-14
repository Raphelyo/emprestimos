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
6. [Passo 4 — Configurar o login (Auth)](#6-passo-4--configurar-o-login-auth)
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

Sistema para quem **empresta dinheiro** a pessoas físicas controlar empréstimos, parcelas, juros, garantias e cobranças pelo WhatsApp.

**Menu:** Painel · Simular · Empréstimos · Cobranças (e **Clientes**, só para você, administrador). No computador o menu fica numa barra lateral verde-escura; no celular, numa barra embaixo. Tem **tema claro e escuro** (botão da lua/sol).

- **Painel:** 4 indicadores — *A receber* (o que falta de todas as parcelas), *Lucro previsto* (total − emprestado dos empréstimos ativos), *Recebido no mês* e *Em atraso* (valor e quantidade) — e as listas **Parcelas atrasadas** e **Vencem nos próximos 7 dias**, cada uma com os botões **Receber** e **Cobrar**.
- **Simular:** recalcula a cada tecla. Cliente, WhatsApp, valor, nº de parcelas (1 a 360), pagamento (mensal, quinzenal, semanal ou diário), 1º vencimento e **como cobrar os juros**:
  - **% ao mês** — juros simples (`total = valor × (1 + taxa × meses)`) ou compostos (Tabela Price);
  - **R$ por mês** (`total = valor + juros × meses`);
  - **Total a receber** (você informa o total).

  Mostra "10x de R$ 150,00", período, emprestado, total, lucro, juros por mês, **taxa simples** e **taxa composta** equivalentes e a tabela de parcelas. Avisa (sem bloquear) quando passa de **1% ao mês** (Lei da Usura). **Salvar empréstimo** cria o cliente (se ainda não existir) e as parcelas.
- **Empréstimos:** filtros *Ativos / Atrasados / Quitados / Todos* e busca. Cada linha mostra situação (*Em dia*, *N atrasadas*, *Quitado*), garantias, resumo e barra de progresso. No detalhe: resumo, observações, parcelas com **Receber** (valor parcial e data; nunca mais que o restante), **Desfazer** e **Cobrar**, **Garantias** e **Excluir** (com confirmação em duas etapas).
- **Garantias:** fotos (JPG, PNG, WEBP) e PDFs de até 20 MB, com descrição. Ficam num armazenamento **privado** — só a empresa dona do empréstimo consegue ver. No celular dá para usar a câmera.
- **Cobranças:** regras (lembrete X dias antes, no dia do vencimento, e em atraso a cada Y dias), duas mensagens editáveis (lembrete e atraso) com as variáveis `{nome}` `{parcela}` `{valor}` `{vencimento}` `{restante}` e prévia, **fila de hoje e dos próximos 6 dias**, botão **Enviar** (abre o WhatsApp com a mensagem pronta) e **Histórico de envios**.
- **Alterar empréstimo** (na tela do empréstimo): editar dados (nome, WhatsApp, data, observações); **renegociar/refinanciar** o saldo em novas parcelas (mudando quantidade, datas, juros ou o total); **aumentar o valor** emprestado; **quitar antecipado** com ou sem desconto. O que já foi pago fica guardado e cada alteração aparece no **histórico**. Renegociar, aumentar e quitar: só o dono.
- **Exportar meus dados** (Ajustes, só o dono): **planilha Excel completa** (resumo, empréstimos, parcelas, recebimentos, clientes, garantias) e **relatório em PDF** por período (este mês, mês passado, este ano, tudo).

**Painel do Administrador (você), menu "Clientes":**
- Lista de clientes com situação (ativo, bloqueado, expirado, vencendo), plano, validade e último acesso; busca e filtros.
- **Novo cliente:** cria a empresa e o login do responsável com uma **senha temporária** (aparece uma vez, com botão de copiar e mensagem pronta para o WhatsApp). No primeiro acesso o cliente cria a própria senha.
- Gerar nova senha temporária, bloquear/desbloquear, mudar plano e validade (+1, +3, +12 meses), histórico de alterações.
- Bloqueio e validade são conferidos **no próprio banco de dados** (não dá para burlar pelo app).
- Você também ganha uma empresa própria ("Minha empresa") e pode usar Painel, Simular, Empréstimos e Cobranças.

**Equipe:** em **Ajustes** (ícone de engrenagem), o dono da empresa cadastra funcionários com senha temporária, gera nova senha ou bloqueia.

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
3. **Criar as tabelas (uma vez só, colando um arquivo):**
   1. No GitHub, abra o arquivo **`supabase/setup_completo.sql`** deste repositório e clique no botão **Copy raw file** (ícone de copiar, no canto direito acima do código).
   2. No Supabase, menu lateral **SQL Editor** → **New query** → cole tudo → **Run**.
   3. Deve aparecer **Success. No rows returned**. Pronto: tabelas, segurança (RLS), funções e o armazenamento privado **`garantias`** (para fotos e PDFs) foram criados.

   > Esse arquivo pode ser colado **de novo** sem problema: cada parte só é aplicada uma vez. Quando o sistema for atualizado, cole a versão nova do arquivo e rode — só as partes novas são aplicadas.
   >
   > Para conferir o armazenamento: menu **Storage** → deve existir o bucket **garantias** marcado como *Private*. Não marque como público.

   *Alternativa automática (GitHub Actions):* veja a seção [Publicar pelo GitHub](#publicar-pelo-github-opcional) no Passo 2.

4. Pegue as chaves do app: **Project Settings** → **API** (ou **API Keys**). Anote:
   - **Project URL** (ex.: `https://abcdxyz.supabase.co`)
   - **anon / public key** (ou **publishable key**). **Nunca** use nem compartilhe a chave `service_role`/`secret` fora do Supabase.

---

## 4. Passo 2 — Funções do servidor (Edge Functions)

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

> A função `send-due-reminders` (WhatsApp automático, pago) **não deve ser publicada**. Veja a seção [WhatsApp](#11-whatsapp).

#### Publicar pelo GitHub (opcional)
Em vez de colar SQL e funções à mão, o GitHub pode publicar tudo:
1. No Supabase: clique na sua foto → **Account preferences** → **Access Tokens** → **Generate new token**. Copie.
2. No Supabase: **Project Settings** → **General** → copie o **Project ID**.
3. No GitHub, no repositório: **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, e crie:
   - `SUPABASE_ACCESS_TOKEN` = o token
   - `SUPABASE_PROJECT_REF` = o Project ID
   - `SUPABASE_DB_PASSWORD` = a senha do banco
4. GitHub → aba **Actions** → **Publicar no Supabase** → **Run workflow**.

(Se você já colou o `setup_completo.sql`, o robô reconhece o que já foi aplicado e não repete.)

---

## 5. Passo 3 — Seu usuário de administrador

1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**.
   Coloque **seu e-mail** e uma senha forte, marque **Auto Confirm User** e clique em **Create user**.
2. No GitHub, abra **`supabase/seed.sql`** → **Copy raw file**.
3. Supabase → **SQL Editor** → **New query** → cole → **troque** `SEU-EMAIL@exemplo.com` pelo e-mail do passo 1 (fica perto do começo, na linha marcada com `<<< TROQUE AQUI`) → **Run**.
4. O resultado deve mostrar uma linha com seu e-mail e `super_admin`. Ao entrar no app você verá **Clientes** (painel do administrador) e também Painel, Simular, Empréstimos e Cobranças da sua empresa própria.

---

## 6. Passo 4 — Configurar o login (Auth)

Ninguém deve conseguir criar conta sozinho — só quem você cadastrar.

1. Supabase → **Authentication** → **Sign In / Providers** (em versões antigas: *Providers → Email* ou *Settings*).
2. **Desligue** a opção **"Allow new users to sign up"** e clique em **Save**.
3. Supabase → **Authentication** → **URL Configuration**:
   - **Site URL:** o endereço do seu site no Cloudflare (ex.: `https://emprestimos.pages.dev`). Se ainda não tiver o endereço, volte aqui depois do Passo 5.
   - **Redirect URLs:** pode deixar vazio.
   - Clique em **Save**.

O cadastro de clientes pelo seu painel continua funcionando (ele usa uma função do servidor).

> Não é preciso configurar e-mail (SMTP) nem modelos de e-mail: o sistema **não envia e-mails**. Senhas temporárias são enviadas por você, pelo WhatsApp.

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
   - **Root directory:** deixe em branco
5. Abra **Environment variables (advanced)** e adicione:
   - `EXPO_PUBLIC_SUPABASE_URL` = Project URL do Supabase
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` = chave anon/publishable
   - `NODE_VERSION` = `22`
   - (opcional) `EXPO_PUBLIC_SUPPORT_WHATSAPP` = seu WhatsApp de suporte, só números com DDD (ex.: `11999999999`). Aparece na tela de acesso bloqueado e no botão "Esqueci minha senha".
   - (opcional) `EXPO_PUBLIC_SITE_URL` = o endereço final do site (ex.: `https://emprestimos.pages.dev`). Vai na mensagem de acesso que você manda ao cliente.
6. Clique em **Save and Deploy**. Em alguns minutos o site estará no ar.
7. Copie o endereço do site e coloque em **Site URL** no Supabase (Passo 4, item 3).

O que já vem pronto no código (você não precisa fazer nada):
- `wrangler.jsonc` — qualquer endereço do app (ex.: `/painel`) abre corretamente, mesmo atualizando a página (no Pages isso já é automático).

> **Criou como Worker em vez de Pages?** Também funciona: em *Settings → Build*, use Build command `npx expo export --platform web`, Deploy command `npx wrangler deploy` e cadastre as variáveis em **Build variables**. O nome do Worker deve ser `emprestimos` (igual ao `wrangler.jsonc`).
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
| **Backup do banco** (`backup.yml`) | Todo dia de madrugada (banco) e todo domingo (arquivos de garantias) | Copia o banco inteiro (guardado por **30 dias**) e, aos domingos, as fotos e PDFs de garantias (guardados por **14 dias**). O backup **nunca** é salvo dentro do código. |

**1. Deixe o repositório PRIVADO** (GitHub → **Settings** → **General** → lá embaixo, *Danger Zone* → **Change visibility** → *Private*). Quem tem acesso ao repositório consegue baixar os backups. Com o repositório público, o robô **se recusa a rodar** sem a senha de criptografia (`BACKUP_PASSPHRASE`).

**2. Cadastre os segredos:** GitHub → repositório → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Nome do segredo | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase (ex.: `https://abcdxyz.supabase.co`) — usado pelo robô "Manter ativo" |
| `SUPABASE_ANON_KEY` | chave anon/publishable — usada pelo robô "Manter ativo" |
| `SUPABASE_DB_URL` | Supabase → botão **Connect** (no topo) → **Session pooler** → copie a *connection string* (começa com `postgresql://postgres.`…`pooler.supabase.com:5432/postgres`) e **troque `[YOUR-PASSWORD]` pela senha do banco**. |
| `BACKUP_PASSPHRASE` *(recomendado; obrigatório se o repositório for público)* | Uma senha longa inventada por você. O backup é **criptografado** com ela. **Guarde-a** — sem ela o backup não abre. |
| `SUPABASE_SECRET_KEY` *(para copiar as garantias)* | Supabase → **Project Settings** → **API Keys** → **Secret keys** → copie a chave `sb_secret_...`. Sem ela, só o banco é copiado (as fotos e PDFs, não). |

**3. Teste agora:** GitHub → aba **Actions** → **Manter Supabase ativo** → **Run workflow**. Depois **Backup do banco** → **Run workflow** (deixe marcado "Copiar também os arquivos de garantias agora"). Os dois devem ficar **verdes** ✅.

**Baixar um backup:** Actions → **Backup do banco** → clique numa execução → no fim da página, em **Artifacts**:
- `banco-N` — `emprestimos_public_DATA.sql.gz` (empresas, clientes, empréstimos, parcelas, pagamentos, cobranças, garantias), `emprestimos_auth_DATA.sql.gz` (usuários do login) e a lista de arquivos guardados;
- `garantias-N` (aos domingos) — `garantias_DATA.tar.gz` com todas as fotos e PDFs, nas pastas `empresa/empréstimo/arquivo`.
(Com `BACKUP_PASSPHRASE`, os arquivos terminam em `.gpg`.) São arquivos padrão do PostgreSQL e do Linux; **restaurar exige ajuda de um técnico**.

**Cópia que o próprio cliente guarda:** em **Ajustes → Exportar meus dados**, o dono da empresa baixa uma **planilha Excel com tudo** (resumo, empréstimos, parcelas, recebimentos, clientes e lista de garantias) e gera um **relatório em PDF** do mês, do mês passado, do ano ou de todo o período. Recomende ao cliente baixar a planilha uma vez por mês.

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

> Os lembretes de cobrança ficam na tela **Cobranças** (fila de hoje e dos próximos dias), em qualquer aparelho.

### Android — arquivo APK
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

**Renegociar, emprestar mais ou quitar antes** → abra o empréstimo e use o quadro **Alterar empréstimo**. O sistema mostra as novas parcelas antes de confirmar.

**Exportar os dados (planilha e PDF)** → o dono da empresa, em **Ajustes → Exportar meus dados**: *Baixar planilha completa (Excel)* ou escolha o período e *Gerar relatório (PDF)*. No computador, o relatório abre a janela de impressão: escolha **Salvar como PDF**. No celular, abre o menu de compartilhar (WhatsApp, e-mail, Drive, Arquivos).

**Renovar:** abra o cliente → *+1 mês* (ou outro) → *Salvar*.
**Bloquear por falta de pagamento:** abra o cliente → *Bloquear acesso*. Os dados **não são apagados**; ao desbloquear, tudo volta.
**Vencimento automático:** quando a data de validade passa, o acesso é bloqueado sozinho.
**Filtro "Vencendo (7 dias)":** mostra quem precisa renovar em breve.

---

## 11. WhatsApp

### Modo manual (o que usamos — grátis)
Os botões **Cobrar** (Painel e empréstimo) e **Enviar** (Cobranças) abrem o WhatsApp (web ou app) pelo link `https://wa.me/55<número>?text=...` com a mensagem pronta; quem envia é o próprio usuário. A mensagem pode ser editada antes e cada envio fica no **Histórico de envios**.

As regras (lembrete X dias antes, no dia, atraso a cada Y dias) e as duas mensagens (lembrete e atraso) são configuradas em **Cobranças → Regras de cobrança**, por empresa (somente o dono altera). Variáveis: `{nome}` (primeiro nome), `{parcela}` (ex.: 3/10), `{valor}` (em aberto da parcela), `{vencimento}` e `{restante}` (quanto falta do empréstimo).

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
5. A tela do app ainda não tem a opção de ligar o envio automático por empresa (coluna `org_settings.auto_whatsapp`); seria preciso ligar pelo SQL ou pedir essa tela a um desenvolvedor.

Enquanto `WHATSAPP_AUTO_ENABLED` não for `true`, a função **não envia nada**.

---

## 12. Limites e riscos do plano gratuito — e o que contratar primeiro

Valores aproximados na data deste texto — confira sempre nas páginas de preço de cada serviço.

| Serviço | Limite / risco no plano grátis | O que já fizemos |
|---|---|---|
| **Supabase Free** | **500 MB** de banco de dados (texto ocupa pouco: dá para muitos clientes, mas acompanhe em *Project Settings → Usage*). | — |
| | O projeto é **pausado após 7 dias sem uso**. | Robô "Manter Supabase ativo" a cada 3 dias. |
| | **Sem backup oficial** (se algo for apagado, o Supabase não recupera). | Robô "Backup do banco": banco todo dia (30 dias) e garantias todo domingo (14 dias); planilha exportada pelo cliente. |
| | **Sem suporte** (só fórum/comunidade). Sem garantia de disponibilidade. | — |
| | E-mail embutido limitado a poucos por hora. | Não usamos e-mail: senha temporária via WhatsApp. |
| **Cloudflare Pages** | Limite mensal de builds (deploys); tráfego do site é ilimitado. Uso comercial permitido. | — |
| **GitHub Actions** | Repositório privado: cota mensal de minutos e de espaço para artifacts. | Robôs leves; backups compactados. |
| **Expo (EAS) Free** | Fila de espera e cota mensal de builds. | Só geramos APK quando houver nova versão. |

**Riscos que você assume no plano grátis:** o sistema pode ficar fora do ar sem aviso; se o robô falhar e o projeto pausar, os clientes ficam sem acesso até você clicar em **Restore** no Supabase; o backup diário pode perder até 1 dia de dados (e as garantias, até 7 dias); restaurar backup exige ajuda técnica. Deixe isso claro no contrato com seus clientes.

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
- Pedidos de exclusão de dados: exclua os empréstimos da pessoa no app (as garantias são apagadas junto) e, se preciso, o cadastro dela pelo Supabase (Table Editor → `people`).
- **Juros:** empréstimos entre particulares estão sujeitos à **Lei da Usura** (Decreto 22.626/1933) e ao **Código Civil (art. 591)**. O app avisa quando a taxa passa de 1% ao mês, mas a responsabilidade é de quem empresta. Atividade habitual de empréstimo pode exigir autorização do Banco Central — consulte um advogado.

---

## 14. Perguntas frequentes e problemas comuns

- **A tela diz "O app ainda não foi ligado ao banco de dados".** Faltam as variáveis `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` no Cloudflare Pages (ou na Expo). Cadastre e faça *Retry deployment*.
- **Entro e aparece "Não foi possível verificar seu acesso".** Confira se rodou o `supabase/setup_completo.sql` inteiro (deve terminar com *Success*) e se o projeto do Supabase não está pausado.
- **Erro ao anexar garantia.** Confira em **Storage** se existe o bucket `garantias` (privado). Se não existir, cole e rode de novo o `setup_completo.sql`. Tamanho máximo: 20 MB por arquivo; tipos: JPG, PNG, WEBP e PDF.
- **"Este e-mail já possui cadastro"** ao criar cliente: o e-mail já existe em *Authentication → Users*. Use outro e-mail ou gere uma nova senha para o cliente existente.
- **Perdi a senha temporária antes de enviar.** Abra o cliente → **Gerar nova senha temporária**.
- **O cliente diz que a senha não funciona.** Confira se ele digitou o e-mail certo e a senha com letras maiúsculas/minúsculas exatamente iguais (use **Copiar mensagem**). Se precisar, gere outra.
- **Eu (admin) entro e vejo "Acesso bloqueado".** O `seed.sql` não foi rodado com o seu e-mail exato. Rode de novo.
- **Cliente diz que está bloqueado mas pagou.** Abra o cliente → confira status e validade → *Salvar*. Peça para ele tocar em *Tentar novamente*.
- **O Supabase pausou o projeto.** Entre em supabase.com → projeto → **Restore project**. Depois confira se o robô "Manter Supabase ativo" está verde em *Actions*.
- **O robô de backup falhou com erro de senha/conexão.** Confira o segredo `SUPABASE_DB_URL` (precisa ser o *Session pooler* e com a senha no lugar de `[YOUR-PASSWORD]`, sem os colchetes). Se a senha tiver símbolos, troque a senha do banco em *Project Settings → Database* por uma só com letras e números e atualize o segredo.
- **No iPhone não aparece "Adicionar à Tela de Início".** Precisa abrir no **Safari** (não no Chrome nem dentro do WhatsApp). No WhatsApp, toque no link → **⋯** → *Abrir no Safari*.
- **Atualizei o site mas o celular mostra a versão antiga.** Feche o app/aba e abra de novo (o app busca a versão nova sempre que há internet).

---

> **Migrar para as contas do cliente** (Supabase e Cloudflare dele): veja [docs/migrar-para-conta-do-cliente.md](docs/migrar-para-conta-do-cliente.md). O workflow **"Publicar site (Cloudflare do cliente)"** publica o site em outra conta Cloudflare usando os segredos `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`.

## 15. Para desenvolvedores

Stack: Expo SDK 58 + TypeScript + expo-router (Android, iOS e web), Supabase (Postgres, Auth, RLS, Storage, Edge Functions), Cloudflare Pages (web estático, `output: single`; Worker com assets em modo SPA via `wrangler.jsonc`), PWA (manifest + service worker), Expo EAS (APK via perfil `preview`), GitHub Actions (CI, keepalive, backup). Fontes: Sora (títulos), Inter (texto), JetBrains Mono (números) via `@expo-google-fonts`.

```
src/app/              telas (expo-router)
  (app)/              painel, simular, emprestimos/, cobrancas, configuracoes (Ajustes)
  admin/              painel do super_admin (menu "Clientes")
  definir-senha.tsx   troca obrigatória de senha (must_change_password) e "Trocar senha"
src/components/       ui (tema), Shell (menu lateral/inferior), Guarantees, ReceiveModal, ChargeModal, Icon (SVG)
src/lib/              loanMath (simulação), loans (situação, painel, fila de cobranças), data (Supabase),
                      guarantees (Storage), theme (claro/escuro), whatsapp, format, auth
public/               index.html (metas PWA/iOS), manifest, sw.js, ícones, _headers
supabase/migrations   SQL em ordem (nunca edite uma migration já publicada: crie outra)
supabase/setup_completo.sql   GERADO: npm run setup-sql (o CI confere se está atualizado)
supabase/functions    Edge Functions (Deno): admin-create-client, invite-member, reset-user-password,
                      send-due-reminders (desligada: WHATSAPP_AUTO_ENABLED)
.github/workflows     ci.yml, deploy-supabase.yml (manual), keepalive.yml, backup.yml
__tests__/            jest: cálculo, fila de cobranças, painel, formatação
```

Comandos (Node 22):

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
npm run setup-sql
```

Regras de negócio:
- Simulação (`src/lib/loanMath.ts`): `meses = n × dias/30` (30/15/7/1); simples `P·(1 + r·meses)`; compostos = Tabela Price com taxa por período `(1+r)^(dias/30) − 1`; R$ por mês `P + J·meses`; parcelas iguais arredondadas para baixo, a última absorve a diferença; taxa composta equivalente por bisseção.
- `has_active_access()` — usuário ativo + empresa ativa + `access_until` não vencido (fuso de São Paulo). Todas as policies das tabelas de negócio e do bucket `garantias` dependem dela.
- `create_loan()` cria empréstimo + parcelas numa transação (valida quantidade e soma).
- `receive_installment()` grava um pagamento ligado à parcela (recusa valor acima do restante); `undo_installment()` apaga os pagamentos da parcela; o trigger `recalc_loan()` recalcula parcelas e status.
- `guarantees` + bucket privado `garantias` (`<organization_id>/<loan_id>/<uuid>-<arquivo>`); RLS no Storage pela 1ª pasta do caminho; visualização por *signed URL* (1 hora).
- `org_settings`: regras (`reminder_days_before`, `remind_on_due_date`, `overdue_every_days`) e modelos (`template_reminder`, `template_overdue`); `message_log.kind` = lembrete / vencimento / atraso / manual.
- `super_admin` pode ter `organization_id` (empresa própria) e conta como dono dela (`is_org_owner()`).
- Funções `admin_*` só funcionam para `super_admin` e gravam em `admin_audit`.
- Perfis são criados por trigger em `auth.users`; empresa, papel e `must_change_password` só são definidos por service role (Edge Function) ou SQL.
- Service worker (`public/sw.js`): só faz cache de arquivos do próprio domínio; Supabase passa direto, sem cache.
