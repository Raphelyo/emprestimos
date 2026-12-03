import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Badge, Button, Card, Chips, Empty, ErrorText, Field, ListItem, Loading, Screen, Title } from '@/components/ui';
import { fetchLoans, useLoad } from '@/lib/data';
import { formatBRL, formatDate } from '@/lib/format';
import { LOAN_STATUS_LABEL, type LoanStatus } from '@/lib/types';

type Filter = 'active' | 'lent' | 'borrowed' | 'paid' | 'all';

export default function Emprestimos() {
  const { data, loading, error, reload } = useLoad(fetchLoans);
  const [filter, setFilter] = useState<Filter>('active');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((l) => {
      if (term && !(l.people?.name ?? '').toLowerCase().includes(term)) return false;
      switch (filter) {
        case 'active':
          return l.status === 'active';
        case 'lent':
          return l.status === 'active' && l.direction === 'lent';
        case 'borrowed':
          return l.status === 'active' && l.direction === 'borrowed';
        case 'paid':
          return l.status === 'paid';
        default:
          return true;
      }
    });
  }, [data, filter, q]);

  const tone = (s: LoanStatus) => (s === 'paid' ? 'success' : s === 'active' ? 'info' : 'neutral');

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title right={<Button title="+ Novo empréstimo" small onPress={() => router.push('/emprestimos/novo')} />}>Empréstimos</Title>
      <Chips<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'active', label: 'Em aberto' },
          { value: 'lent', label: 'A receber' },
          { value: 'borrowed', label: 'A pagar' },
          { value: 'paid', label: 'Quitados' },
          { value: 'all', label: 'Todos' },
        ]}
      />
      <Field label="Buscar por pessoa" value={q} onChangeText={setQ} placeholder="Nome" />
      <ErrorText>{error}</ErrorText>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty text="Nenhum empréstimo encontrado." />
        ) : (
          filtered.map((l) => (
            <ListItem
              key={l.id}
              title={`${l.people?.name ?? '—'} · ${formatBRL(l.principal)}`}
              subtitle={`${l.direction === 'lent' ? 'Emprestei' : 'Peguei emprestado'} · ${l.installments_count}x · total ${formatBRL(l.total_amount)} · 1º venc. ${formatDate(l.first_due_date)}`}
              right={<Badge label={LOAN_STATUS_LABEL[l.status]} tone={tone(l.status)} />}
              onPress={() => router.push(`/emprestimos/${l.id}`)}
            />
          ))
        )}
      </Card>
    </Screen>
  );
}
