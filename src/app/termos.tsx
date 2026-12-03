import { LegalPage } from '@/components/LegalPage';

const SECTIONS = [
  {
    title: '1. O que é o serviço',
    body:
      'Este aplicativo é uma ferramenta de organização para registrar empréstimos, parcelas, pagamentos e lembretes de cobrança. ' +
      'Ele não concede crédito, não intermedeia pagamentos e não é instituição financeira.',
  },
  {
    title: '2. Responsabilidade do usuário',
    body:
      'Você é responsável pelos dados que cadastra, pela legalidade dos empréstimos registrados e pelas taxas de juros praticadas. ' +
      'Empréstimos entre particulares estão sujeitos à Lei da Usura (Decreto 22.626/1933) e ao Código Civil (art. 591), que limitam os juros. ' +
      'O aplicativo exibe alertas, mas não faz avaliação jurídica.',
  },
  {
    title: '3. Cobranças',
    body:
      'As mensagens de cobrança devem ser educadas e respeitar o Código de Defesa do Consumidor (art. 42): é proibido expor o devedor ao ridículo, ' +
      'ameaçar ou constranger. Envie mensagens apenas a pessoas que autorizaram o contato.',
  },
  {
    title: '4. Acesso e pagamento',
    body:
      'O acesso é liberado por período contratado (plano). Ao fim do período, ou em caso de inadimplência ou uso indevido, o acesso pode ser bloqueado. ' +
      'Os dados ficam guardados e o acesso é restabelecido após a regularização.',
  },
  {
    title: '5. Contas e senhas',
    body: 'Cada usuário tem login próprio e não deve compartilhar a senha. O dono da conta da empresa responde pelos usuários que convidar.',
  },
  {
    title: '6. Disponibilidade',
    body:
      'O serviço depende de fornecedores de nuvem e pode ter interrupções. O fornecedor mantém cópias de segurança periódicas, mas não garante a recuperação de dados apagados pelo usuário.',
  },
  {
    title: '7. Contato',
    body: '[NOME DA SUA EMPRESA], CNPJ [XX.XXX.XXX/0001-XX], e-mail [contato@suaempresa.com.br].',
  },
];

export default function Termos() {
  return <LegalPage title="Termos de Uso" sections={SECTIONS} />;
}
