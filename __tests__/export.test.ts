import { strFromU8, unzipSync } from 'fflate';

import { analyze, buildReportHtml, buildWorkbookTables, periodFor, periodNumbers, type ExportData } from '../src/lib/report';
import type { Installment, Loan, Payment } from '../src/lib/types';
import { buildXlsx, columnLetter, excelDateSerial, sheetNames, xmlEscape } from '../src/lib/xlsx';

const TODAY = '2027-03-10';

const loan = (id: string, over: Partial<Loan> = {}): Loan => ({
  id,
  person_id: 'P1',
  principal: 1000,
  interest_type: 'simple',
  monthly_rate: 5,
  installments_count: 2,
  start_date: '2027-01-05',
  first_due_date: '2027-02-05',
  total_amount: 1100,
  status: 'active',
  notes: null,
  calc_mode: 'rate',
  periodicity: 'monthly',
  rate_type: 'simple',
  period_rate: 5,
  created_at: '2027-01-05T10:00:00Z',
  ...over,
});

const inst = (id: string, loanId: string, number: number, due: string, paid: number, paidAt: string | null = null): Installment => ({
  id,
  loan_id: loanId,
  number,
  due_date: due,
  amount: 550,
  principal_part: 500,
  interest_part: 50,
  paid_amount: paid,
  status: paid >= 550 ? 'paid' : paid > 0 ? 'partial' : 'pending',
  paid_at: paidAt,
});

const pay = (id: string, loanId: string, instId: string, amount: number, paidAt: string): Payment => ({
  id,
  loan_id: loanId,
  amount,
  paid_at: paidAt,
  installment_id: instId,
  method: 'pix',
  notes: null,
  created_at: paidAt,
});

const data: ExportData = {
  orgName: 'Empresa <Teste> & Cia',
  people: [{ id: 'P1', name: 'Maria', document: null, phone: '(11) 98765-4321', email: null, address: null, notes: null, created_at: '2027-01-01T00:00:00Z' }],
  loans: [loan('L1'), loan('L2', { start_date: '2026-11-01', status: 'paid' })],
  installments: [
    inst('i1', 'L1', 1, '2027-02-05', 550, '2027-02-05'),
    inst('i2', 'L1', 2, '2027-03-05', 0),
    inst('j1', 'L2', 1, '2026-12-01', 550, '2026-12-01'),
    inst('j2', 'L2', 2, '2027-01-01', 550, '2027-03-02'),
  ],
  payments: [pay('p1', 'L1', 'i1', 550, '2027-02-05'), pay('p2', 'L2', 'j1', 550, '2026-12-01'), pay('p3', 'L2', 'j2', 550, '2027-03-02')],
  guarantees: [{ loan_id: 'L1', name: 'moto.jpg', description: 'Moto', mime: 'image/jpeg', size: 204800, created_at: '2027-01-05T10:00:00Z' }],
};

describe('planilha xlsx', () => {
  it('auxiliares', () => {
    expect(columnLetter(0)).toBe('A');
    expect(columnLetter(25)).toBe('Z');
    expect(columnLetter(26)).toBe('AA');
    expect(excelDateSerial('2000-01-01')).toBe(36526);
    expect(excelDateSerial('1900-03-01')).toBe(61);
    expect(excelDateSerial('lixo')).toBeNull();
    expect(sheetNames(['Resumo', 'Resumo', 'a/b:c', ''])).toEqual(['Resumo', 'Resumo 2', 'a b c', 'Aba 4']);
    expect(xmlEscape('A & <B> "C"\u0001')).toBe('A &amp; &lt;B&gt; &quot;C&quot;');
  });

  it('gera um zip com as abas, datas e valores numéricos', () => {
    const tables = buildWorkbookTables(data, TODAY);
    expect(tables.map((t) => t.title)).toEqual(['Resumo', 'Empréstimos', 'Parcelas', 'Recebimentos', 'Clientes', 'Garantias']);
    const files = unzipSync(buildXlsx(tables));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet6.xml']),
    );
    const wb = strFromU8(files['xl/workbook.xml']);
    expect(wb).toContain('name="Empréstimos"');
    const resumo = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(resumo).toContain('Empresa &lt;Teste&gt; &amp; Cia');
    const parcelas = strFromU8(files['xl/worksheets/sheet3.xml']);
    // vencimento 05/02/2027 como data do Excel, com estilo de data (s="3")
    expect(parcelas).toContain(`<v>${excelDateSerial('2027-02-05')}</v>`);
    expect(parcelas).toMatch(/s="3"/);
    expect(parcelas).toContain('<v>550</v>');
  });
});

describe('cálculos da exportação', () => {
  it('posição da carteira', () => {
    const { position } = analyze(data, TODAY);
    expect(position.activeCount).toBe(1);
    expect(position.capitalOut).toBe(500); // 1000 emprestados − 500 de principal já devolvido
    expect(position.toReceive).toBe(550);
    expect(position.lateAmount).toBe(550); // parcela de 05/03 em atraso
    expect(position.lateCount).toBe(1);
    expect(position.receivedAll).toBe(1650);
    expect(position.profitAll).toBe(150); // 3 × 50 de juros
  });

  it('números do período', () => {
    const march = periodNumbers(data, periodFor('month', TODAY), TODAY);
    expect(march).toEqual({ received: 550, profit: 50, paymentsCount: 1, newLoansCount: 0, newLoansPrincipal: 0, paidOffCount: 1 });
    const year = periodNumbers(data, periodFor('year', TODAY), TODAY);
    expect(year.received).toBe(1100);
    expect(year.newLoansCount).toBe(1);
    const all = periodNumbers(data, periodFor('all', TODAY), TODAY);
    expect(all.received).toBe(1650);
  });

  it('períodos', () => {
    expect(periodFor('month', '2027-03-10')).toMatchObject({ start: '2027-03-01', end: '2027-03-31' });
    expect(periodFor('lastMonth', '2027-01-15')).toMatchObject({ start: '2026-12-01', end: '2026-12-31', label: 'dezembro de 2026' });
    expect(periodFor('lastMonth', '2028-03-01')).toMatchObject({ start: '2028-02-01', end: '2028-02-29' });
    expect(periodFor('all', TODAY)).toMatchObject({ start: null, end: null });
  });

  it('relatório HTML escapa textos e traz as seções', () => {
    const html = buildReportHtml(data, periodFor('month', TODAY), TODAY, '10/03/2027 09:00');
    expect(html).toContain('Empresa &lt;Teste&gt; &amp; Cia');
    expect(html).toContain('Parcelas em atraso');
    expect(html).toContain('Maria');
    expect(html).not.toContain('<Teste>');
  });
});
