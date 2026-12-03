import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { ChargeModal, chargeTargetFor, type ChargeTarget } from '@/components/ChargeModal';
import { Badge, Button, Card, Chips, Empty, ErrorText, ListItem, Loading, Muted, Notice, Screen, SectionTitle, Title } from '@/components/ui';
import { fetchOpenInstallments, useLoad } from '@/lib/data';
import { addDaysISO, formatBRL, formatDate, todayISO } from '@/lib/format';
import { notificationsSupported, rescheduleReminders } from '@/lib/notifications';
import { installmentOpen, type InstallmentWithLoan } from '@/lib/types';

type Range = '7' | '15' | '30';

export default function Lembretes() {
  const { data, loading, error, reload } = useLoad(fetchOpenInstallments);
  const [range, setRange] = useState<Range>('7');
  const [charge, setCharge] = useState<ChargeTarget | null>(null);
  const [scheduled, setScheduled] = useState<number | null>(null);

  // No celular: agenda notificações locais para os próximos vencimentos.
  useEffect(() => {
    if (!data || !notificationsSupported) return;
    rescheduleReminders(data)
      .then(setScheduled)
      .catch(() => setScheduled(0));
  }, [data]);

  const groups = useMemo(() => {
    const today = todayISO();
    const limit = addDaysISO(today, Number(range));
    const list = data ?? [];
    return {
      late: list.filter((i) => i.due_date < today),
      today: list.filter((i) => i.due_date === today),
      soon: list.filter((i) => i.due_date > today && i.due_date <= limit),
    };
  }, [data, range]);

  const render = (i: InstallmentWithLoan, tone: 'danger' | 'warning' | 'info') => {
    const lent = i.loans.direction === 'lent';
    return (
      <ListItem
        key={i.id}
        title={`${lent ? 'Receber de' : 'Pagar a'} ${i.loans.people?.name ?? '—'}`}
        subtitle={`Parcela ${i.number}/${i.loans.installments_count} · vence ${formatDate(i.due_date)}`}
        onPress={() => router.push(`/emprestimos/${i.loan_id}`)}
        right={
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Badge label={formatBRL(installmentOpen(i))} tone={tone} />
            {lent && <Button title="Cobrar" variant="whatsapp" small onPress={() => setCharge(chargeTargetFor(i))} />}
          </View>
        }
      />
    );
  };

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title>Lembretes</Title>
      {notificationsSupported ? (
        <Muted>
          {scheduled === null
            ? 'Agendando avisos no celular...'
            : scheduled > 0
              ? `${scheduled} aviso(s) agendado(s) neste celular (às 9h do dia do vencimento).`
              : 'Nenhum aviso agendado. Verifique se as notificações estão permitidas para o app.'}
        </Muted>
      ) : (
        <Notice tone="info">No navegador os lembretes aparecem nesta lista. No aplicativo de celular, você também recebe avisos.</Notice>
      )}
      <Chips<Range>
        value={range}
        onChange={setRange}
        options={[
          { value: '7', label: 'Próximos 7 dias' },
          { value: '15', label: '15 dias' },
          { value: '30', label: '30 dias' },
        ]}
      />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <Card>
            <SectionTitle>Atrasados ({groups.late.length})</SectionTitle>
            {groups.late.length ? groups.late.map((i) => render(i, 'danger')) : <Empty text="Nada atrasado." />}
          </Card>
          <Card>
            <SectionTitle>Vencem hoje ({groups.today.length})</SectionTitle>
            {groups.today.length ? groups.today.map((i) => render(i, 'warning')) : <Empty text="Nada vence hoje." />}
          </Card>
          <Card>
            <SectionTitle>Em breve ({groups.soon.length})</SectionTitle>
            {groups.soon.length ? groups.soon.map((i) => render(i, 'info')) : <Empty text="Nada no período." />}
          </Card>
        </>
      )}
      <ChargeModal target={charge} onClose={() => setCharge(null)} />
    </Screen>
  );
}
