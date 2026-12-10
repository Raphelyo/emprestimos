/**
 * Exportação da "vida financeira" da empresa (regras puras, sem React/Supabase):
 *  - planilha Excel completa (todas as tabelas) → serve também como cópia de segurança;
 *  - relatório em PDF de um período (resumo, recebimentos, atrasos, carteira).
 */
import { addDaysISO, formatBRL, formatDate } from './format';
import { describeLoan, remainingOf, summarizeLoan, type LoanSummary } from './loans';
import { PERIODICITY_LABEL, type Periodicity } from './loanMath';
import type { Guarantee, Installment, Loan, Payment, Person } from './types';
import type { Table } from './xlsx';

export interface ExportData {
  orgName: string;
  people: Person[];
  loans: Loan[];
  installments: Installment[];
  payments: Payment[];
  guarantees: Pick<Guarantee, 'loan_id' | 'name' | 'description' | 'mime' | 'size' | 'created_at'>[];
}

export type PeriodKind = 'month' | 'lastMonth' | 'year' | 'all';

export interface Period {
  kind: PeriodKind;
  /** Datas ISO (inclusive). null = sem limite. */
  start: string | null;
  end: string | null;
  label: string;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const sum = (xs: number[]) => r2(xs.reduce((s, x) => s + x, 0));

export const PERIOD_OPTIONS: { value: PeriodKind; label: string }[] = [
  { value: 'month', label: 'Este mês' },
  { value: 'lastMonth', label: 'Mês passado' },
  { value: 'year', label: 'Este ano' },
  { value: 'all', label: 'Tudo' },
];

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function lastDayOfMonth(y: number, m: number): string {
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function periodFor(kind: PeriodKind, today: string): Period {
  const [y, m] = today.split('-').map(Number);
  if (kind === 'month') {
    return { kind, start: `${y}-${String(m).padStart(2, '0')}-01`, end: lastDayOfMonth(y, m), label: `${MONTH_NAMES[m - 1]} de ${y}` };
  }
  if (kind === 'lastMonth') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { kind, start: `${py}-${String(pm).padStart(2, '0')}-01`, end: lastDayOfMonth(py, pm), label: `${MONTH_NAMES[pm - 1]} de ${py}` };
  }
  if (kind === 'year') return { kind, start: `${y}-01-01`, end: `${y}-12-31`, label: `ano de ${y}` };
  return { kind, start: null, end: null, label: 'todo o período' };
}

function inPeriod(date: string | null | undefined, p: Period): boolean {
  if (!date) return false;
  const d = date.slice(0, 10);
  return (!p.start || d >= p.start) && (!p.end || d <= p.end);
}

export function installmentStatusLabel(i: Pick<Installment, 'status' | 'due_date'>, today: string): string {
  if (i.status === 'paid') return 'Paga';
  const late = i.due_date < today;
  if (i.status === 'partial') return late ? 'Parcial · atrasada' : 'Parcial';
  if (late) return 'Atrasada';
  if (i.due_date === today) return 'Vence hoje';
  return 'Em aberto';
}

function loanStatusLabel(s: LoanSummary): string {
  switch (s.state) {
    case 'paid':
      return 'Quitado';
    case 'cancelled':
      return 'Cancelado';
    case 'late':
      return s.lateCount === 1 ? '1 parcela atrasada' : `${s.lateCount} parcelas atrasadas`;
    default:
      return 'Em dia';
  }
}

/** Índices e cálculos usados pela planilha e pelo PDF. */
export function analyze(data: ExportData, today: string) {
  const personById = new Map(data.people.map((p) => [p.id, p]));
  const loanById = new Map(data.loans.map((l) => [l.id, l]));
  const instById = new Map(data.installments.map((i) => [i.id, i]));
  const instByLoan = new Map<string, Installment[]>();
  for (const i of data.installments) {
    const list = instByLoan.get(i.loan_id) ?? [];
    list.push(i);
    instByLoan.set(i.loan_id, list);
  }
  for (const list of instByLoan.values()) list.sort((a, b) => a.number - b.number);

  const summaries = new Map<string, LoanSummary>();
  for (const l of data.loans) summaries.set(l.id, summarizeLoan(l, instByLoan.get(l.id) ?? [], today));

  /** Parte de principal já devolvida (proporcional ao que foi pago de cada parcela). */
  const principalBack = (loanId: string) =>
    sum(
      (instByLoan.get(loanId) ?? []).map((i) => {
        const amount = Number(i.amount);
        if (amount <= 0) return 0;
        return Number(i.principal_part) * Math.min(1, Number(i.paid_amount) / amount);
      }),
    );

  /** Quanto de um recebimento é juros (lucro). */
  const interestOf = (p: Payment) => {
    const inst = p.installment_id ? instById.get(p.installment_id) : undefined;
    if (inst && Number(inst.amount) > 0) return r2(Number(p.amount) * (Number(inst.interest_part) / Number(inst.amount)));
    const loan = loanById.get(p.loan_id);
    if (!loan || Number(loan.total_amount) <= 0) return 0;
    const ratio = Math.max(0, Number(loan.total_amount) - Number(loan.principal)) / Number(loan.total_amount);
    return r2(Number(p.amount) * ratio);
  };

  const personName = (loanId: string) => {
    const l = loanById.get(loanId);
    return (l && personById.get(l.person_id)?.name) || l?.people?.name || '';
  };

  const parcelaLabel = (i: Installment) => `${i.number}/${loanById.get(i.loan_id)?.installments_count ?? '?'}`;

  const active = data.loans.filter((l) => l.status === 'active');
  const openInst = data.installments.filter((i) => i.status !== 'paid' && loanById.get(i.loan_id)?.status === 'active');
  const lateInst = openInst.filter((i) => i.due_date < today);

  const position = {
    activeCount: active.length,
    capitalOut: sum(active.map((l) => Number(l.principal) - principalBack(l.id))),
    toReceive: sum(openInst.map(remainingOf)),
    lateAmount: sum(lateInst.map(remainingOf)),
    lateCount: lateInst.length,
    receivedAll: sum(data.payments.map((p) => Number(p.amount))),
    profitAll: sum(data.payments.map(interestOf)),
    expectedProfit: sum(active.map((l) => Number(l.total_amount) - Number(l.principal))),
  };

  return { personById, loanById, instByLoan, summaries, interestOf, personName, parcelaLabel, openInst, lateInst, position };
}

// ---------------------------------------------------------------------------
// Planilha Excel (tudo)
// ---------------------------------------------------------------------------

export function buildWorkbookTables(data: ExportData, today: string): Table[] {
  const a = analyze(data, today);
  const pos = a.position;

  const resumo: Table = {
    title: 'Resumo',
    columns: [
      { header: 'Indicador', width: 40 },
      { header: 'Valor', type: 'money', width: 22 },
    ],
    rows: [
      ['Empresa', data.orgName],
      ['Gerado em', formatDate(today)],
      ['Empréstimos ativos', String(pos.activeCount)],
      ['Capital emprestado na rua', pos.capitalOut],
      ['Total a receber (parcelas em aberto)', pos.toReceive],
      ['Em atraso', pos.lateAmount],
      ['Parcelas em atraso', String(pos.lateCount)],
      ['Total já recebido', pos.receivedAll],
      ['Lucro já realizado (juros recebidos)', pos.profitAll],
      ['Lucro previsto dos empréstimos ativos', pos.expectedProfit],
      ['Clientes cadastrados', String(data.people.length)],
      ['Empréstimos (todos)', String(data.loans.length)],
    ],
  };

  const loansSorted = [...data.loans].sort((x, y) => (x.start_date < y.start_date ? 1 : x.start_date > y.start_date ? -1 : 0));
  const emprestimos: Table = {
    title: 'Empréstimos',
    columns: [
      { header: 'Cliente', width: 28 },
      { header: 'Telefone', width: 16 },
      { header: 'Data do empréstimo', type: 'date', width: 14 },
      { header: 'Emprestado', type: 'money' },
      { header: 'Total a receber', type: 'money' },
      { header: 'Lucro previsto', type: 'money' },
      { header: 'Parcelas', type: 'int', width: 9 },
      { header: 'Periodicidade', width: 13 },
      { header: 'Condições', width: 60 },
      { header: 'Situação', width: 22 },
      { header: 'Recebido', type: 'money' },
      { header: 'Falta receber', type: 'money' },
      { header: 'Em atraso', type: 'money' },
      { header: 'Observações', width: 40 },
    ],
    rows: loansSorted.map((l) => {
      const s = a.summaries.get(l.id)!;
      const p = a.personById.get(l.person_id);
      return [
        p?.name ?? l.people?.name ?? '',
        p?.phone ?? l.people?.phone ?? '',
        l.start_date,
        Number(l.principal),
        s.total,
        r2(s.total - Number(l.principal)),
        l.installments_count,
        PERIODICITY_LABEL[(l.periodicity ?? 'monthly') as Periodicity],
        describeLoan(l),
        loanStatusLabel(s),
        s.received,
        s.remaining,
        s.lateAmount,
        l.notes ?? '',
      ];
    }),
  };

  const instSorted = [...data.installments].sort((x, y) => (x.due_date < y.due_date ? -1 : x.due_date > y.due_date ? 1 : x.number - y.number));
  const parcelas: Table = {
    title: 'Parcelas',
    columns: [
      { header: 'Cliente', width: 28 },
      { header: 'Empréstimo de', type: 'date', width: 14 },
      { header: 'Parcela', width: 9 },
      { header: 'Vencimento', type: 'date', width: 12 },
      { header: 'Valor', type: 'money' },
      { header: 'Pago', type: 'money' },
      { header: 'Falta', type: 'money' },
      { header: 'Situação', width: 18 },
      { header: 'Pago em', type: 'date', width: 12 },
    ],
    rows: instSorted.map((i) => [
      a.personName(i.loan_id),
      a.loanById.get(i.loan_id)?.start_date ?? null,
      a.parcelaLabel(i),
      i.due_date,
      Number(i.amount),
      Number(i.paid_amount),
      remainingOf(i),
      installmentStatusLabel(i, today),
      i.paid_at,
    ]),
  };

  const instById = new Map(data.installments.map((i) => [i.id, i]));
  const paysSorted = [...data.payments].sort((x, y) => (x.paid_at < y.paid_at ? 1 : x.paid_at > y.paid_at ? -1 : 0));
  const recebimentos: Table = {
    title: 'Recebimentos',
    columns: [
      { header: 'Data', type: 'date', width: 12 },
      { header: 'Cliente', width: 28 },
      { header: 'Parcela', width: 9 },
      { header: 'Valor', type: 'money' },
      { header: 'Juros (lucro)', type: 'money' },
      { header: 'Forma', width: 14 },
      { header: 'Observação', width: 40 },
    ],
    rows: paysSorted.map((p) => {
      const inst = p.installment_id ? instById.get(p.installment_id) : undefined;
      return [p.paid_at, a.personName(p.loan_id), inst ? a.parcelaLabel(inst) : '', Number(p.amount), a.interestOf(p), p.method ?? '', p.notes ?? ''];
    }),
  };

  const peopleSorted = [...data.people].sort((x, y) => x.name.localeCompare(y.name, 'pt-BR'));
  const clientes: Table = {
    title: 'Clientes',
    columns: [
      { header: 'Nome', width: 28 },
      { header: 'Telefone', width: 16 },
      { header: 'CPF/CNPJ', width: 16 },
      { header: 'E-mail', width: 26 },
      { header: 'Endereço', width: 36 },
      { header: 'Empréstimos', type: 'int', width: 12 },
      { header: 'Total emprestado', type: 'money' },
      { header: 'Total recebido', type: 'money' },
      { header: 'Em aberto', type: 'money' },
      { header: 'Em atraso', type: 'money' },
      { header: 'Observações', width: 36 },
      { header: 'Cadastrado em', type: 'date', width: 13 },
    ],
    rows: peopleSorted.map((p) => {
      const loans = data.loans.filter((l) => l.person_id === p.id);
      const ss = loans.map((l) => a.summaries.get(l.id)!);
      return [
        p.name,
        p.phone ?? '',
        p.document ?? '',
        p.email ?? '',
        p.address ?? '',
        loans.length,
        sum(loans.map((l) => Number(l.principal))),
        sum(ss.map((s) => s.received)),
        sum(loans.filter((l) => l.status === 'active').map((l) => a.summaries.get(l.id)!.remaining)),
        sum(ss.map((s) => s.lateAmount)),
        p.notes ?? '',
        p.created_at?.slice(0, 10) ?? null,
      ];
    }),
  };

  const garantias: Table = {
    title: 'Garantias',
    columns: [
      { header: 'Cliente', width: 28 },
      { header: 'Empréstimo de', type: 'date', width: 14 },
      { header: 'Descrição', width: 36 },
      { header: 'Arquivo', width: 30 },
      { header: 'Tipo', width: 18 },
      { header: 'Tamanho (KB)', type: 'int', width: 13 },
      { header: 'Enviado em', type: 'date', width: 12 },
    ],
    rows: data.guarantees.map((g) => [
      a.personName(g.loan_id),
      a.loanById.get(g.loan_id)?.start_date ?? null,
      g.description ?? '',
      g.name,
      g.mime,
      Math.max(1, Math.round(Number(g.size) / 1024)),
      g.created_at?.slice(0, 10) ?? null,
    ]),
  };

  return [resumo, emprestimos, parcelas, recebimentos, clientes, garantias];
}

// ---------------------------------------------------------------------------
// Relatório PDF (período)
// ---------------------------------------------------------------------------

function esc(s: string | number | null | undefined): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

interface HtmlCol {
  header: string;
  align?: 'right';
}

function htmlTable(cols: HtmlCol[], rows: (string | number)[][], total?: (string | number)[], empty = 'Nada neste período.'): string {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  const th = cols.map((c) => `<th${c.align ? ' class="r"' : ''}>${esc(c.header)}</th>`).join('');
  const td = (r: (string | number)[], tag = 'td') => r.map((v, i) => `<${tag}${cols[i]?.align ? ' class="r"' : ''}>${esc(v)}</${tag}>`).join('');
  const body = rows.map((r) => `<tr>${td(r)}</tr>`).join('');
  const foot = total ? `<tfoot><tr>${td(total, 'td')}</tr></tfoot>` : '';
  return `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
}

export interface PeriodReport {
  received: number;
  profit: number;
  paymentsCount: number;
  newLoansCount: number;
  newLoansPrincipal: number;
  paidOffCount: number;
}

export function periodNumbers(data: ExportData, period: Period, today: string): PeriodReport {
  const a = analyze(data, today);
  const pays = data.payments.filter((p) => inPeriod(p.paid_at, period));
  const newLoans = data.loans.filter((l) => inPeriod(l.start_date, period));
  const paidOff = data.loans.filter((l) => {
    if (a.summaries.get(l.id)?.state !== 'paid') return false;
    const dates = (a.instByLoan.get(l.id) ?? []).map((i) => i.paid_at).filter(Boolean) as string[];
    const last = dates.sort().pop();
    return inPeriod(last, period);
  });
  return {
    received: sum(pays.map((p) => Number(p.amount))),
    profit: sum(pays.map(a.interestOf)),
    paymentsCount: pays.length,
    newLoansCount: newLoans.length,
    newLoansPrincipal: sum(newLoans.map((l) => Number(l.principal))),
    paidOffCount: paidOff.length,
  };
}

export function buildReportHtml(data: ExportData, period: Period, today: string, generatedAt: string): string {
  const a = analyze(data, today);
  const pos = a.position;
  const n = periodNumbers(data, period, today);
  const range = period.start && period.end ? `${formatDate(period.start)} a ${formatDate(period.end)}` : 'desde o início';

  const card = (label: string, value: string, note = '') =>
    `<div class="card"><div class="lbl">${esc(label)}</div><div class="val">${esc(value)}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}</div>`;

  const pays = data.payments
    .filter((p) => inPeriod(p.paid_at, period))
    .sort((x, y) => (x.paid_at < y.paid_at ? -1 : x.paid_at > y.paid_at ? 1 : 0));
  const instById = new Map(data.installments.map((i) => [i.id, i]));
  const paysTable = htmlTable(
    [{ header: 'Data' }, { header: 'Cliente' }, { header: 'Parcela' }, { header: 'Valor', align: 'right' }, { header: 'Juros', align: 'right' }],
    pays.map((p) => {
      const inst = p.installment_id ? instById.get(p.installment_id) : undefined;
      return [formatDate(p.paid_at), a.personName(p.loan_id), inst ? a.parcelaLabel(inst) : '', formatBRL(p.amount), formatBRL(a.interestOf(p))];
    }),
    ['Total', '', '', formatBRL(n.received), formatBRL(n.profit)],
  );

  const newLoans = data.loans.filter((l) => inPeriod(l.start_date, period)).sort((x, y) => (x.start_date < y.start_date ? -1 : 1));
  const newLoansTable = htmlTable(
    [{ header: 'Data' }, { header: 'Cliente' }, { header: 'Emprestado', align: 'right' }, { header: 'Total', align: 'right' }, { header: 'Condições' }],
    newLoans.map((l) => [formatDate(l.start_date), a.personName(l.id), formatBRL(l.principal), formatBRL(l.total_amount), describeLoan(l)]),
    ['Total', '', formatBRL(n.newLoansPrincipal), formatBRL(sum(newLoans.map((l) => Number(l.total_amount)))), ''],
  );

  const late = [...a.lateInst].sort((x, y) => (x.due_date < y.due_date ? -1 : 1));
  const daysLate = (due: string) => Math.round((Date.parse(today) - Date.parse(due)) / 86400000);
  const lateTable = htmlTable(
    [{ header: 'Cliente' }, { header: 'Parcela' }, { header: 'Vencimento' }, { header: 'Dias de atraso', align: 'right' }, { header: 'Falta', align: 'right' }],
    late.map((i) => [a.personName(i.loan_id), a.parcelaLabel(i), formatDate(i.due_date), daysLate(i.due_date), formatBRL(remainingOf(i))]),
    ['Total', '', '', '', formatBRL(pos.lateAmount)],
    'Nenhuma parcela em atraso.',
  );

  const limit = addDaysISO(today, 30);
  const upcoming = a.openInst.filter((i) => i.due_date >= today && i.due_date <= limit).sort((x, y) => (x.due_date < y.due_date ? -1 : 1));
  const upcomingTable = htmlTable(
    [{ header: 'Vencimento' }, { header: 'Cliente' }, { header: 'Parcela' }, { header: 'Valor', align: 'right' }],
    upcoming.map((i) => [formatDate(i.due_date), a.personName(i.loan_id), a.parcelaLabel(i), formatBRL(remainingOf(i))]),
    ['Total', '', '', formatBRL(sum(upcoming.map(remainingOf)))],
    'Nenhum vencimento nos próximos 30 dias.',
  );

  const activeLoans = data.loans.filter((l) => l.status === 'active').sort((x, y) => a.personName(x.id).localeCompare(a.personName(y.id), 'pt-BR'));
  const portfolioTable = htmlTable(
    [
      { header: 'Cliente' },
      { header: 'Desde' },
      { header: 'Emprestado', align: 'right' },
      { header: 'Total', align: 'right' },
      { header: 'Recebido', align: 'right' },
      { header: 'Falta', align: 'right' },
      { header: 'Situação' },
    ],
    activeLoans.map((l) => {
      const s = a.summaries.get(l.id)!;
      return [a.personName(l.id), formatDate(l.start_date), formatBRL(l.principal), formatBRL(s.total), formatBRL(s.received), formatBRL(s.remaining), loanStatusLabel(s)];
    }),
    undefined,
    'Nenhum empréstimo ativo.',
  );

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Relatório financeiro — ${esc(data.orgName)} — ${esc(period.label)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #10211b; font-size: 11px; margin: 0; padding: 16px; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 14px; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #1f8a5b; }
  .sub { color: #55655e; margin: 4px 0 0; }
  .grid { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .card { flex: 1 1 150px; border: 1px solid #d5e2db; border-radius: 8px; padding: 8px 10px; break-inside: avoid; }
  .lbl { color: #55655e; font-size: 10px; text-transform: uppercase; letter-spacing: .03em; }
  .val { font-size: 16px; font-weight: bold; margin-top: 2px; }
  .note { color: #55655e; font-size: 10px; margin-top: 2px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border-bottom: 1px solid #e3ebe6; padding: 5px 6px; text-align: left; vertical-align: top; }
  th { background: #e8f1ec; font-size: 10px; text-transform: uppercase; letter-spacing: .03em; }
  tr { break-inside: avoid; }
  tfoot td { font-weight: bold; border-top: 2px solid #10211b; }
  .r { text-align: right; white-space: nowrap; }
  .empty { color: #55655e; font-style: italic; }
  .foot { margin-top: 24px; color: #55655e; font-size: 9px; }
</style></head><body>
<h1>${esc(data.orgName)}</h1>
<p class="sub">Relatório financeiro — ${esc(period.label)} (${esc(range)}) · gerado em ${esc(generatedAt)}</p>

<h2>Resumo do período</h2>
<div class="grid">
  ${card('Recebido', formatBRL(n.received), `${n.paymentsCount} recebimento(s)`)}
  ${card('Lucro realizado', formatBRL(n.profit), 'juros contidos nos recebimentos')}
  ${card('Novos empréstimos', String(n.newLoansCount), `${formatBRL(n.newLoansPrincipal)} emprestados`)}
  ${card('Empréstimos quitados', String(n.paidOffCount))}
</div>

<h2>Posição da carteira em ${esc(formatDate(today))}</h2>
<div class="grid">
  ${card('Capital na rua', formatBRL(pos.capitalOut), 'emprestado e ainda não devolvido')}
  ${card('A receber', formatBRL(pos.toReceive), `${pos.activeCount} empréstimo(s) ativo(s)`)}
  ${card('Em atraso', formatBRL(pos.lateAmount), `${pos.lateCount} parcela(s)`)}
  ${card('Lucro previsto', formatBRL(pos.expectedProfit), 'dos empréstimos ativos')}
</div>

<h2>Recebimentos do período</h2>
${paysTable}

<h2>Empréstimos feitos no período</h2>
${newLoansTable}

<h2>Parcelas em atraso (hoje)</h2>
${lateTable}

<h2>Próximos vencimentos (30 dias)</h2>
${upcomingTable}

<h2>Carteira ativa</h2>
${portfolioTable}

<p class="foot">Valores calculados a partir dos dados registrados no aplicativo. "Lucro realizado" considera a parte de juros de cada parcela recebida.</p>
</body></html>`;
}
