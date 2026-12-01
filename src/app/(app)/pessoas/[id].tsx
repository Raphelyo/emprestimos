import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  confirmAsync,
  Empty,
  ErrorText,
  ListItem,
  Loading,
  Muted,
  notify,
  Screen,
  SectionTitle,
  StatCard,
  Title,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/data';
import { formatBRL, formatDate, formatDateTime } from '@/lib/format';
import { supabase, translateError } from '@/lib/supabase';
import { LOAN_STATUS_LABEL, type Installment, type Loan, type MessageLog, type Payment, type Person } from '@/lib/types';

interface PersonDetail {
  person: Person;
  loans: (Loan & { installments: Pick<Installment, 'amount' | 'paid_amount' | 'status' | 'due_date'>[] })[];
  payments: (Payment & { loans: { direction: string } })[];
  messages: MessageLog[];
}

async function loadPerson(id: string): Promise<PersonDetail> {
  const [p, l, pay, msg] = await Promise.all([
    supabase.from('people').select('*').eq('id', id).single(),
    supabase
      .from('loans')
      .select('*, installments(amount, paid_amount, status, due_date)')
      .eq('person_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('payments')
      .select('*, loans!inner(direction, person_id)')
      .eq('loans.person_id', id)
      .order('paid_at', { ascending: false })
      .limit(100),
    supabase.from('message_log').select('*').eq('person_id', id).order('created_at', { ascending: false }).limit(30),
  ]);
  for (const r of [p, l, pay, msg]) if (r.error) throw new Error(r.error.message);
  return {
    person: p.data as Person,
    loans: (l.data ?? []) as PersonDetail['loans'],
    payments: (pay.data ?? []) as PersonDetail['payments'],
    messages: (msg.data ?? []) as MessageLog[],
  };
}

export default function PessoaDetalhe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isOwner } = useAuth();
  const { data, loading, error, reload } = useLoad(() => loadPerson(id), [id]);

  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorText>{error ?? 'Pessoa não encontrada.'}</ErrorText>
      </Screen>
    );

  const { person, loans, payments, messages } = data;
  const open = (dir: 'lent' | 'borrowed') =>
    loans
      .filter((l) => l.direction === dir && l.status === 'active')
      .flatMap((l) => l.installments)
      .reduce((s, i) => s + Number(i.amount) - Number(i.paid_amount), 0);

  const remove = async () => {
    const ok = await confirmAsync('Excluir pessoa', `Excluir ${person.name}? Esta ação não pode ser desfeita.`, 'Excluir');
    if (!ok) return;
    const { error: err } = await supabase.from('people').delete().eq('id', person.id);
    if (err) return notify('Não foi possível excluir', translateError(err));
    router.replace('/pessoas');
  };

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title
        right={
          <>
            <Button title="Editar" variant="secondary" small onPress={() => router.push(`/pessoas/editar?id=${person.id}`)} />
            <Button title="+ Empréstimo" small onPress={() => router.push(`/emprestimos/novo?pessoa=${person.id}`)} />
          </>
        }
      >
        {person.name}
      </Title>
      <Card>
        <Text>Telefone: {person.phone || '—'}</Text>
        <Text>CPF/CNPJ: {person.document || '—'}</Text>
        <Text>E-mail: {person.email || '—'}</Text>
        <Text>Endereço: {person.address || '—'}</Text>
        {person.notes ? <Muted>{person.notes}</Muted> : null}
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <StatCard label="Me deve (em aberto)" value={formatBRL(open('lent'))} tone="success" />
        <StatCard label="Eu devo (em aberto)" value={formatBRL(open('borrowed'))} tone="info" />
        <StatCard label="Empréstimos" value={String(loans.length)} />
      </View>

      <Card>
        <SectionTitle>Empréstimos</SectionTitle>
        {loans.length === 0 ? (
          <Empty text="Nenhum empréstimo." />
        ) : (
          loans.map((l) => (
            <ListItem
              key={l.id}
              title={`${l.direction === 'lent' ? 'Emprestei' : 'Peguei'} ${formatBRL(l.principal)}`}
              subtitle={`${l.installments_count}x · total ${formatBRL(l.total_amount)} · início ${formatDate(l.start_date)}`}
              right={<Badge label={LOAN_STATUS_LABEL[l.status]} tone={l.status === 'paid' ? 'success' : l.status === 'active' ? 'info' : 'neutral'} />}
              onPress={() => router.push(`/emprestimos/${l.id}`)}
            />
          ))
        )}
      </Card>

      <Card>
        <SectionTitle>Histórico de pagamentos</SectionTitle>
        {payments.length === 0 ? (
          <Empty text="Nenhum pagamento registrado." />
        ) : (
          payments.map((p) => (
            <ListItem
              key={p.id}
              title={`${formatBRL(p.amount)} — ${p.loans.direction === 'lent' ? 'recebido' : 'pago'}`}
              subtitle={`${formatDate(p.paid_at)}${p.method ? ' · ' + p.method : ''}${p.notes ? ' · ' + p.notes : ''}`}
              onPress={() => router.push(`/emprestimos/${p.loan_id}`)}
            />
          ))
        )}
      </Card>

      <Card>
        <SectionTitle>Cobranças enviadas</SectionTitle>
        {messages.length === 0 ? (
          <Empty text="Nenhuma cobrança registrada." />
        ) : (
          messages.map((m) => (
            <ListItem
              key={m.id}
              title={`${m.channel === 'whatsapp_api' ? 'WhatsApp automático' : 'WhatsApp'} · ${formatDateTime(m.created_at)}`}
              subtitle={m.message}
            />
          ))
        )}
      </Card>

      {isOwner && (
        <Button title="Excluir pessoa" variant="danger" onPress={remove} style={{ alignSelf: 'flex-start' }} />
      )}
    </Screen>
  );
}
