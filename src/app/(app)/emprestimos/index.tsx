import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Empty, ErrorText, Field, fonts, Loading, Pill, ProgressBar, Screen, Segmented, T, tabular, Title, useTheme } from '@/components/ui';
import { fetchLoansWithInstallments, useLoad, type LoanWithInstallments } from '@/lib/data';
import { formatBRL, todayISO } from '@/lib/format';
import { describeLoan, statusPill, summarizeLoan, type LoanSummary } from '@/lib/loans';

type Filter = 'active' | 'late' | 'paid' | 'all';

export default function Emprestimos() {
  const { c } = useTheme();
  const { data, loading, error, reload } = useLoad(fetchLoansWithInstallments);
  const [filter, setFilter] = useState<Filter>('active');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const today = todayISO();
    const term = q.trim().toLowerCase();
    return (data ?? [])
      .map((l) => ({ loan: l, s: summarizeLoan(l, l.installments ?? [], today) }))
      .filter(({ loan, s }) => {
        if (term && !(loan.people?.name ?? '').toLowerCase().includes(term)) return false;
        switch (filter) {
          case 'active':
            return s.state === 'ok' || s.state === 'late';
          case 'late':
            return s.state === 'late';
          case 'paid':
            return s.state === 'paid';
          default:
            return true;
        }
      });
  }, [data, filter, q]);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title right={<Button title="Novo empréstimo" icon="+" small onPress={() => router.push('/simular')} />}>Empréstimos</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: 'Ativos' },
            { value: 'late', label: 'Atrasados' },
            { value: 'paid', label: 'Quitados' },
            { value: 'all', label: 'Todos' },
          ]}
        />
        <View style={{ flexGrow: 1, flexBasis: 220 }}>
          <Field label="Buscar" value={q} onChangeText={setQ} placeholder="Nome do cliente" />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Card>
          <Empty text={q ? 'Nenhum empréstimo encontrado.' : 'Nenhum empréstimo aqui. Use "Simular" para criar o primeiro.'} />
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4, gap: 0 }}>
          {rows.map(({ loan, s }, idx) => (
            <LoanRow key={loan.id} loan={loan} s={s} last={idx === rows.length - 1} borderColor={c.border} />
          ))}
        </Card>
      )}
    </Screen>
  );
}

function LoanRow({ loan, s, last, borderColor }: { loan: LoanWithInstallments; s: LoanSummary; last: boolean; borderColor: string }) {
  const { c } = useTheme();
  const pill = statusPill(s);
  const gCount = loan.guarantees?.[0]?.count ?? 0;
  return (
    <Pressable
      onPress={() => router.push(`/emprestimos/${loan.id}`)}
      style={({ pressed }) => [
        { paddingVertical: 14, gap: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: borderColor },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T style={{ fontFamily: fonts.textSemi, fontSize: 16, flexShrink: 1 }} numberOfLines={1}>
            {loan.people?.name ?? '—'}
          </T>
          <Pill label={pill.label} tone={pill.tone} />
          {gCount > 0 ? <Pill label={gCount === 1 ? '1 garantia' : `${gCount} garantias`} tone="gold" /> : null}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="small">Falta</T>
          <T style={[tabular, { fontFamily: fonts.monoBold, color: s.state === 'late' ? c.red : c.text }]}>{formatBRL(s.remaining)}</T>
        </View>
      </View>
      <T variant="muted">{describeLoan(loan)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <ProgressBar value={s.progress} />
        </View>
        <T variant="small" style={tabular}>
          {formatBRL(s.received)} / {formatBRL(s.total)}
        </T>
      </View>
    </Pressable>
  );
}
