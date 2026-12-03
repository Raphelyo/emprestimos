import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ChargeModal, chargeTargetFor, type ChargeTarget } from '@/components/ChargeModal';
import { InstallmentRow } from '@/components/InstallmentRow';
import { ReceiveModal, type ReceiveTarget } from '@/components/ReceiveModal';
import { Button, Card, Empty, ErrorText, Loading, Screen, SectionTitle, StatCard, Title } from '@/components/ui';
import { fetchDashboard, remainingByLoan, useLoad } from '@/lib/data';
import { addDaysISO, formatBRL } from '@/lib/format';
import { computeKpis, remainingOf } from '@/lib/loans';
import type { InstallmentWithLoan } from '@/lib/types';

export default function Painel() {
  const { data, loading, error, reload } = useLoad(fetchDashboard);
  const [charge, setCharge] = useState<ChargeTarget | null>(null);
  const [receive, setReceive] = useState<ReceiveTarget | null>(null);

  const view = useMemo(() => {
    if (!data) return null;
    const { today, open } = data;
    const kpis = computeKpis({ activeLoans: data.activeLoans, openInstallments: open, monthPayments: data.monthPayments, today });
    const in7 = addDaysISO(today, 7);
    return {
      kpis,
      today,
      late: open.filter((i) => i.due_date < today),
      upcoming: open.filter((i) => i.due_date >= today && i.due_date <= in7),
      remaining: remainingByLoan(open),
    };
  }, [data]);

  const row = (i: InstallmentWithLoan) => (
    <InstallmentRow
      key={i.id}
      inst={i}
      today={view!.today}
      onOpen={() => router.push(`/emprestimos/${i.loan_id}`)}
      onReceive={() =>
        setReceive({
          installmentId: i.id,
          personName: i.loans.people?.name ?? '',
          parcela: `${i.number}/${i.loans.installments_count}`,
          dueDate: i.due_date,
          remaining: remainingOf(i),
        })
      }
      onCharge={() => setCharge(chargeTargetFor(i, view!.remaining.get(i.loan_id)))}
    />
  );

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title subtitle="Resumo da carteira" right={<Button title="Simular empréstimo" icon="+" small onPress={() => router.push('/simular')} />}>
        Painel
      </Title>
      <ErrorText>{error}</ErrorText>
      {!view ? (
        loading ? <Loading /> : null
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <StatCard label="A receber" value={formatBRL(view.kpis.toReceive)} tone="success" sub="restante de todas as parcelas" />
            <StatCard label="Lucro previsto" value={formatBRL(view.kpis.expectedProfit)} tone="gold" sub="juros dos empréstimos ativos" />
            <StatCard label="Recebido no mês" value={formatBRL(view.kpis.receivedThisMonth)} sub="pagamentos deste mês" />
            <StatCard
              label="Em atraso"
              value={formatBRL(view.kpis.lateAmount)}
              tone={view.kpis.lateCount ? 'danger' : 'neutral'}
              sub={view.kpis.lateCount === 1 ? '1 parcela' : `${view.kpis.lateCount} parcelas`}
            />
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
            <Card style={{ flexGrow: 1, flexBasis: 420, minWidth: 0 }}>
              <SectionTitle>Parcelas atrasadas</SectionTitle>
              {view.late.length === 0 ? <Empty text="Nenhuma parcela atrasada." /> : view.late.slice(0, 50).map(row)}
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 420, minWidth: 0 }}>
              <SectionTitle>Vencem nos próximos 7 dias</SectionTitle>
              {view.upcoming.length === 0 ? <Empty text="Nada vence nos próximos 7 dias." /> : view.upcoming.slice(0, 50).map(row)}
            </Card>
          </View>
        </>
      )}
      <ReceiveModal target={receive} onClose={() => setReceive(null)} onSaved={reload} />
      <ChargeModal target={charge} onClose={() => setCharge(null)} />
    </Screen>
  );
}
