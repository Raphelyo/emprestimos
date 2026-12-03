import { buildChargeQueue, computeKpis, describeLoan, monthRange, statusPill, summarizeLoan, type InstallmentLite } from '../src/lib/loans';
import { fillTemplate } from '../src/lib/whatsapp';

const inst = (id: string, due: string, amount = 150, paid = 0): InstallmentLite & { loan_id: string } => ({
  id,
  loan_id: 'L1',
  number: Number(id.replace(/\D/g, '')) || 1,
  due_date: due,
  amount,
  paid_amount: paid,
  status: paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'pending',
});

const RULES = { daysBefore: 2, onDueDate: true, overdueEvery: 3 };
const TODAY = '2027-03-10';

describe('fila de cobranças', () => {
  it('lembrete X dias antes, no dia e (se não pagar) atraso no dia seguinte', () => {
    const q = buildChargeQueue([inst('i1', '2027-03-14')], [], RULES, TODAY);
    expect(q.map((x) => [x.date, x.kind])).toEqual([
      ['2027-03-12', 'lembrete'],
      ['2027-03-14', 'vencimento'],
      ['2027-03-15', 'atraso'],
    ]);
  });

  it('atrasada nunca cobrada aparece hoje e repete a cada Y dias', () => {
    const q = buildChargeQueue([inst('i1', '2027-03-01')], [], RULES, TODAY);
    expect(q.map((x) => [x.date, x.kind])).toEqual([
      ['2027-03-10', 'atraso'],
      ['2027-03-13', 'atraso'],
      ['2027-03-16', 'atraso'],
    ]);
  });

  it('depois de cobrar, a próxima é Y dias após o último envio', () => {
    const sent = [{ installment_id: 'i1', kind: 'atraso' as const, date: '2027-03-09' }];
    const q = buildChargeQueue([inst('i1', '2027-03-01')], sent, RULES, TODAY);
    expect(q.map((x) => x.date)).toEqual(['2027-03-12', '2027-03-15']);
  });

  it('cobrança enviada hoje some de hoje', () => {
    const sent = [{ installment_id: 'i1', kind: 'atraso' as const, date: TODAY }];
    const q = buildChargeQueue([inst('i1', '2027-03-01')], sent, RULES, TODAY);
    expect(q[0].date).toBe('2027-03-13');
  });

  it('vencida ontem entra hoje como atraso; vence amanhã: lembrete perdido vai para hoje', () => {
    const q = buildChargeQueue([inst('i1', '2027-03-09'), inst('i2', '2027-03-11')], [], { ...RULES, overdueEvery: 30 }, TODAY);
    expect(q.map((x) => [x.date, x.kind, x.installment.id])).toEqual([
      ['2027-03-10', 'atraso', 'i1'],
      ['2027-03-10', 'lembrete', 'i2'],
      ['2027-03-11', 'vencimento', 'i2'],
      ['2027-03-12', 'atraso', 'i2'],
    ]);
  });

  it('respeita regras desligadas e ignora parcelas pagas', () => {
    const q = buildChargeQueue([inst('i1', '2027-03-16'), inst('i2', '2027-03-01', 150, 150)], [], { daysBefore: 0, onDueDate: false, overdueEvery: 3 }, TODAY);
    expect(q).toEqual([]);
  });

  it('não mostra nada além de 7 dias', () => {
    expect(buildChargeQueue([inst('i1', '2027-03-30')], [], RULES, TODAY)).toEqual([]);
  });
});

describe('situação do empréstimo', () => {
  const loan = { status: 'active' as const, total_amount: 300 };
  it('em dia / atrasadas / quitado', () => {
    expect(statusPill(summarizeLoan(loan, [inst('i1', '2027-03-20'), inst('i2', '2027-04-20')], TODAY)).label).toBe('Em dia');
    const late = summarizeLoan(loan, [inst('i1', '2027-03-01', 150, 50), inst('i2', '2027-03-05')], TODAY);
    expect(statusPill(late).label).toBe('2 atrasadas');
    expect(late.lateAmount).toBe(250);
    expect(late.remaining).toBe(250);
    expect(late.received).toBe(50);
    const paid = summarizeLoan({ ...loan, status: 'paid' }, [inst('i1', '2027-03-01', 150, 150), inst('i2', '2027-03-05', 150, 150)], TODAY);
    expect(statusPill(paid).label).toBe('Quitado');
    expect(paid.progress).toBe(1);
    expect(paid.paidCount).toBe(2);
  });

  it('descrição da linha', () => {
    expect(
      describeLoan({
        principal: 1000,
        installments_count: 10,
        periodicity: 'monthly',
        calc_mode: 'rate',
        rate_type: 'simple',
        period_rate: 5,
        monthly_rate: 5,
        monthly_interest_amount: null,
        interest_type: 'simple',
      }),
    ).toBe('R$ 1.000,00 emprestado · 10x mensal · 5% ao mês · juros simples');
  });
});

describe('painel', () => {
  it('indicadores', () => {
    const k = computeKpis({
      activeLoans: [
        { id: 'L1', principal: 1000, total_amount: 1500 },
        { id: 'L2', principal: 500, total_amount: 600 },
      ],
      openInstallments: [inst('i1', '2027-03-01', 150, 50), inst('i2', '2027-03-20'), inst('i3', '2027-03-05')],
      monthPayments: [{ amount: 50 }, { amount: 150 }],
      today: TODAY,
    });
    expect(k).toEqual({ toReceive: 400, expectedProfit: 600, receivedThisMonth: 200, lateAmount: 250, lateCount: 2 });
  });
  it('intervalo do mês', () => {
    expect(monthRange('2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });
});

describe('modelos de mensagem', () => {
  it('substitui as variáveis', () => {
    const msg = fillTemplate('Oi {nome}, parcela {parcela} de {valor} vence {vencimento}. Restam {restante}.', {
      nome: 'Maria da Silva',
      valor: 150,
      vencimento: '2027-03-12',
      parcela: '3/10',
      restante: 1050,
    });
    expect(msg).toBe('Oi Maria, parcela 3/10 de R$ 150,00 vence 12/03/2027. Restam R$ 1.050,00.');
  });
});
