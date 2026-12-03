import { LegalPage } from '@/components/LegalPage';

const SECTIONS = [
  {
    title: '1. Quem somos',
    body:
      'Controlador dos dados de cadastro dos clientes do sistema: [NOME DA SUA EMPRESA], CNPJ [XX.XXX.XXX/0001-XX]. ' +
      'Para os dados de tomadores de empréstimo cadastrados por cada cliente, o cliente é o controlador e nós atuamos como operador (Lei 13.709/2018 — LGPD).',
  },
  {
    title: '2. Dados tratados',
    body:
      'Usuários: nome, e-mail, telefone, data do último acesso. Pessoas cadastradas pelos clientes: nome, telefone, CPF/CNPJ (opcional), e-mail, endereço, ' +
      'valores de empréstimos, parcelas, pagamentos, mensagens de cobrança enviadas e arquivos de garantia (fotos e PDFs) anexados pelos clientes.',
  },
  {
    title: '3. Finalidade e base legal',
    body:
      'Prestar o serviço contratado (execução de contrato), controlar o acesso e a segurança (legítimo interesse) e cumprir obrigações legais. ' +
      'Não vendemos dados e não os usamos para publicidade.',
  },
  {
    title: '4. Compartilhamento',
    body:
      'Os dados ficam em provedores de nuvem (Supabase para banco de dados e Cloudflare para o site), que podem armazená-los fora do Brasil com salvaguardas contratuais. ' +
      'Se o envio automático por WhatsApp for ativado, o nome, telefone e valor da parcela são enviados à Meta (WhatsApp Business).',
  },
  {
    title: '5. Segurança',
    body:
      'Acesso por senha, conexão criptografada (HTTPS) e separação dos dados de cada cliente no banco de dados (Row Level Security). ' +
      'Cada empresa vê apenas os próprios dados.',
  },
  {
    title: '6. Retenção',
    body:
      'Os dados são mantidos enquanto o contrato estiver ativo e pelo prazo necessário para cumprir obrigações legais. ' +
      'Após o encerramento, podem ser excluídos mediante solicitação.',
  },
  {
    title: '7. Direitos do titular',
    body:
      'Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados pelo e-mail [privacidade@suaempresa.com.br]. ' +
      'Encarregado (DPO): [NOME], [e-mail].',
  },
];

export default function Privacidade() {
  return <LegalPage title="Política de Privacidade" sections={SECTIONS} />;
}
