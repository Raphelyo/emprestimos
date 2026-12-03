import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ChargeModal, chargeTargetFor, type ChargeTarget } from '@/components/ChargeModal';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
  ListItem,
  Loading,
  Screen,
  SectionTitle,
  StatCard,
  Title,
} from '@/components/ui';
import { fetchOpenInstallments, useLoad } from '@/lib/data';
import { addDaysISO, formatBRL, formatDate, todayISO } from '@/lib/format';
import { installmentOpen, type InstallmentWithLoan } from '@/lib/types';

export default function Painel() {
  const { data, loading, error, reload } = useLoad(fetchOpenInstallments);
  const [charge, setCharge] = useState<ChargeTarget | null>(null);

  const stats = useMemo(() => {
    const today = todayISO();
    const in30 = addDaysISO(today, 30);
    const list = data ?? [];
    const sum = (xs: InstallmentWithLoan[]) => xs.reduce((s, i) => s + installmentOpen(i), 0);
    const lent = list.filter((i) => i.loans.direction === 'lent');
    const borrowed = list.filter((i) => i.loans.direction === 'borrowed');
    const late = lent.filter((i) => i.due_date < today);
    const lateBorrowed = borrowed.filter((i) => i.due_date < today);
    const upcoming = list.filter((i) => i.due_date >= today && i.due_date <= in30);
    return { lent, borrowed, late, lateBorrowed, upcoming, sum, today };
  }, [data]);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title right={<Button title="+ Novo empréstimo" small onPress={() => router.push('/emprestimos/novo')} />}>Painel</Title>
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <StatCard label="A receber" value={formatBRL(stats.sum(stats.lent))} tone="success" sub={`${stats.lent.length} parcela(s)`} />
            <StatCard label="A pagar" value={formatBRL(stats.sum(stats.borrowed))} tone="info" sub={`${stats.borrowed.length} parcela(s)`} />
            <StatCard
              label="Atrasados (a receber)"
              value={formatBRL(stats.sum(stats.late))}
              tone={stats.late.length ? 'danger' : 'neutral'}
              sub={`${stats.late.length} parcela(s)`}
            />
            <StatCard
              label="Próx. 30 dias"
              value={formatBRL(stats.sum(stats.upcoming))}
              sub={`${stats.upcoming.length} vencimento(s)`}
            />
          </View>

          {stats.lateBorrowed.length > 0 && (
            <Card>
              <SectionTitle>Minhas contas atrasadas (a pagar)</SectionTitle>
              {stats.lateBorrowed.slice(0, 10).map((i) => (
                <ListItem
                  key={i.id}
                  title={i.loans.people?.name ?? '—'}
                  subtitle={`Parcela ${i.number}/${i.loans.installments_count} · venceu em ${formatDate(i.due_date)}`}
                  right={<Badge label={formatBRL(installmentOpen(i))} tone="danger" />}
                  onPress={() => router.push(`/emprestimos/${i.loan_id}`)}
                />
              ))}
            </Card>
          )}

          <Card>
            <SectionTitle>Atrasados — a receber</SectionTitle>
            {stats.late.length === 0 ? (
              <Empty text="Nenhuma parcela atrasada. 🎉" />
            ) : (
              stats.late.slice(0, 30).map((i) => (
                <ListItem
                  key={i.id}
                  title={i.loans.people?.name ?? '—'}
                  subtitle={`Parcela ${i.number}/${i.loans.installments_count} · venceu em ${formatDate(i.due_date)} · ${formatBRL(installmentOpen(i))}`}
                  onPress={() => router.push(`/emprestimos/${i.loan_id}`)}
                  right={<Button title="Cobrar" variant="whatsapp" small onPress={() => setCharge(chargeTargetFor(i))} />}
                />
              ))
            )}
          </Card>

          <Card>
            <SectionTitle>Próximos vencimentos (30 dias)</SectionTitle>
            {stats.upcoming.length === 0 ? (
              <Empty text="Nenhum vencimento nos próximos 30 dias." />
            ) : (
              stats.upcoming.slice(0, 40).map((i) => {
                const lent = i.loans.direction === 'lent';
                return (
                  <ListItem
                    key={i.id}
                    title={i.loans.people?.name ?? '—'}
                    subtitle={`${formatDate(i.due_date)}${i.due_date === stats.today ? ' (hoje)' : ''} · parcela ${i.number}/${i.loans.installments_count}`}
                    onPress={() => router.push(`/emprestimos/${i.loan_id}`)}
                    right={
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Badge label={`${lent ? 'Receber' : 'Pagar'} ${formatBRL(installmentOpen(i))}`} tone={lent ? 'success' : 'info'} />
                        {lent && <Button title="Cobrar" variant="whatsapp" small onPress={() => setCharge(chargeTargetFor(i))} />}
                      </View>
                    }
                  />
                );
              })
            )}
          </Card>
        </>
      )}
      <ChargeModal target={charge} onClose={() => setCharge(null)} />
    </Screen>
  );
}
