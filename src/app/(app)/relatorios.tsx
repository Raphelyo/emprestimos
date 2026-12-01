import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '@/components/BarChart';
import { Button, Card, Chips, colors, Empty, ErrorText, Loading, notify, Screen, SectionTitle, StatCard, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { exportExcel, exportPdf, type Table } from '@/lib/export';
import { formatBRL, formatDate, formatMonth, todayISO } from '@/lib/format';
import { addMonthsISO } from '@/lib/interest';
import { supabase } from '@/lib/supabase';
import type { Direction } from '@/lib/types';

type Period = '6' | '12' | 'year';

interface PayRow {
  amount: number;
  paid_at: string;
  loans: { direction: Direction; person_id: string; people: { name: string } | null };
}
interface InstRow {
  amount: number;
  paid_amount: number;
  due_date: string;
  status: string;
  loans: { direction: Direction; status: string; person_id: string; people: { name: string } | null };
}

function periodStart(p: Period): string {
  const today = todayISO();
  if (p === 'year') return `${today.slice(0, 4)}-01-01`;
  const start = addMonthsISO(today.slice(0, 7) + '-01', -(Number(p) - 1));
  return start;
}

async function loadReport(period: Period) {
  const start = periodStart(period);
  const [pay, inst] = await Promise.all([
    supabase
      .from('payments')
      .select('amount, paid_at, loans!inner(direction, person_id, people(name))')
      .gte('paid_at', start)
      .limit(10000),
    supabase
      .from('installments')
      .select('amount, paid_amount, due_date, status, loans!inner(direction, status, person_id, people(name))')
      .neq('loans.status', 'cancelled')
      .limit(20000),
  ]);
  if (pay.error) throw new Error(pay.error.message);
  if (inst.error) throw new Error(inst.error.message);
  return { start, payments: (pay.data ?? []) as unknown as PayRow[], installments: (inst.data ?? []) as unknown as InstRow[] };
}

export default function Relatorios() {
  const { organization } = useAuth();
  const [period, setPeriod] = useState<Period>('12');
  const { data, loading, error, reload } = useLoad(() => loadReport(period), [period]);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);

  const report = useMemo(() => {
    if (!data) return null;
    const today = todayISO();
    const months: string[] = [];
    let cursor = data.start.slice(0, 7) + '-01';
    while (cursor.slice(0, 7) <= today.slice(0, 7)) {
      months.push(cursor.slice(0, 7));
      cursor = addMonthsISO(cursor, 1);
    }
    const byMonth = new Map(months.map((m) => [m, { received: 0, paid: 0, expected: 0 }]));
    for (const p of data.payments) {
      const row = byMonth.get(p.paid_at.slice(0, 7));
      if (!row) continue;
      if (p.loans.direction === 'lent') row.received += Number(p.amount);
      else row.paid += Number(p.amount);
    }
    for (const i of data.installments) {
      const row = byMonth.get(i.due_date.slice(0, 7));
      if (row && i.loans.direction === 'lent') row.expected += Number(i.amount);
    }

    const byPerson = new Map<string, { name: string; received: number; open: number; late: number; owed: number }>();
    for (const i of data.installments) {
      const key = i.loans.person_id;
      const entry = byPerson.get(key) ?? { name: i.loans.people?.name ?? '—', received: 0, open: 0, late: 0, owed: 0 };
      const open = Math.max(0, Number(i.amount) - Number(i.paid_amount));
      if (i.loans.direction === 'lent') {
        if (i.loans.status === 'active') {
          entry.open += open;
          if (i.due_date < today) entry.late += open;
        }
      } else if (i.loans.status === 'active') {
        entry.owed += open;
      }
      byPerson.set(key, entry);
    }
    for (const p of data.payments) {
      const entry = byPerson.get(p.loans.person_id);
      if (entry && p.loans.direction === 'lent') entry.received += Number(p.amount);
    }
    const persons = [...byPerson.values()]
      .filter((e) => e.received || e.open || e.owed)
      .sort((a, b) => b.open - a.open);

    const totals = months.reduce(
      (acc, m) => {
        const r = byMonth.get(m)!;
        acc.received += r.received;
        acc.paid += r.paid;
        acc.expected += r.expected;
        return acc;
      },
      { received: 0, paid: 0, expected: 0 },
    );
    return { months, byMonth, persons, totals };
  }, [data]);

  const tables = (): Table[] => {
    if (!report) return [];
    return [
      {
        title: 'Por mês',
        columns: ['Mês', 'Previsto a receber', 'Recebido', 'Pago'],
        rows: report.months.map((m) => {
          const r = report.byMonth.get(m)!;
          return [formatMonth(m), formatBRL(r.expected), formatBRL(r.received), formatBRL(r.paid)];
        }),
      },
      {
        title: 'Por pessoa',
        columns: ['Pessoa', 'Recebido no período', 'A receber', 'Atrasado', 'A pagar'],
        rows: report.persons.map((p) => [p.name, formatBRL(p.received), formatBRL(p.open), formatBRL(p.late), formatBRL(p.owed)]),
      },
    ];
  };

  const subtitle = `${organization?.name ?? ''} · período de ${formatDate(data?.start)} a ${formatDate(todayISO())}`;

  const doExport = async (kind: 'pdf' | 'xlsx') => {
    setExporting(kind);
    try {
      if (kind === 'pdf') await exportPdf('Relatório de empréstimos', subtitle, tables());
      else await exportExcel(`relatorio-emprestimos-${todayISO()}`, tables());
    } catch (e) {
      notify('Não foi possível exportar', (e as Error).message);
    } finally {
      setExporting(null);
    }
  };

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title
        right={
          <>
            <Button title="PDF" variant="secondary" small onPress={() => doExport('pdf')} loading={exporting === 'pdf'} disabled={!report} />
            <Button title="Excel" variant="secondary" small onPress={() => doExport('xlsx')} loading={exporting === 'xlsx'} disabled={!report} />
          </>
        }
      >
        Relatórios
      </Title>
      <Chips<Period>
        value={period}
        onChange={setPeriod}
        options={[
          { value: '6', label: 'Últimos 6 meses' },
          { value: '12', label: 'Últimos 12 meses' },
          { value: 'year', label: 'Este ano' },
        ]}
      />
      <ErrorText>{error}</ErrorText>
      {loading && !report ? (
        <Loading />
      ) : report ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <StatCard label="Recebido no período" value={formatBRL(report.totals.received)} tone="success" />
            <StatCard label="Previsto no período" value={formatBRL(report.totals.expected)} />
            <StatCard label="Pago no período" value={formatBRL(report.totals.paid)} tone="info" />
          </View>
          <Card>
            <SectionTitle>Recebimentos por mês</SectionTitle>
            <BarChart
              labels={report.months.map(formatMonth)}
              series={[
                { label: 'Previsto', color: '#A9C1E8', values: report.months.map((m) => report.byMonth.get(m)!.expected) },
                { label: 'Recebido', color: colors.success, values: report.months.map((m) => report.byMonth.get(m)!.received) },
              ]}
            />
          </Card>
          <Card>
            <SectionTitle>Por mês</SectionTitle>
            <SimpleTable table={tables()[0]} />
          </Card>
          <Card>
            <SectionTitle>Por pessoa</SectionTitle>
            {report.persons.length === 0 ? <Empty text="Sem dados no período." /> : <SimpleTable table={tables()[1]} />}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function SimpleTable({ table }: { table: Table }) {
  return (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ minWidth: 120 * table.columns.length, flex: 1 }}>
        <View style={[t.row, { backgroundColor: '#F7F9FC' }]}>
          {table.columns.map((c, i) => (
            <Text key={c} style={[t.cell, i > 0 && t.right, { fontWeight: '700', color: colors.muted, fontSize: 13 }]}>
              {c}
            </Text>
          ))}
        </View>
        {table.rows.map((r, ri) => (
          <View key={ri} style={t.row}>
            {r.map((v, i) => (
              <Text key={i} style={[t.cell, i > 0 && t.right]}>
                {v}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const t = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#EEF1F5', paddingVertical: 8 },
  cell: { flex: 1, paddingHorizontal: 6, fontSize: 14, color: colors.text },
  right: { textAlign: 'right' },
});
