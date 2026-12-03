import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';

import { ChargeModal, type ChargeTarget } from '@/components/ChargeModal';
import { DateField, MoneyField } from '@/components/fields';
import { ScheduleTable } from '@/components/ScheduleTable';
import {
  Badge,
  Button,
  Card,
  Chips,
  colors,
  confirmAsync,
  Empty,
  ErrorText,
  Field,
  FormRow,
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
import { formatBRL, formatDate, formatPercent, numberToInput, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import { supabase, translateError } from '@/lib/supabase';
import {
  DIRECTION_LABEL,
  INTEREST_LABEL,
  installmentOpen,
  LOAN_STATUS_LABEL,
  type Installment,
  type Loan,
  type Payment,
} from '@/lib/types';
import { PERIOD_RATE_SUFFIX, PERIODICITY_LABEL } from '@/lib/loanMath';

interface LoanDetail {
  loan: Loan;
  installments: Installment[];
  payments: Payment[];
}

async function loadLoan(id: string): Promise<LoanDetail> {
  const [l, i, p] = await Promise.all([
    supabase.from('loans').select('*, people(id, name, phone)').eq('id', id).single(),
    supabase.from('installments').select('*').eq('loan_id', id).order('number'),
    supabase.from('payments').select('*').eq('loan_id', id).order('paid_at', { ascending: false }),
  ]);
  for (const r of [l, i, p]) if (r.error) throw new Error(r.error.message);
  return { loan: l.data as Loan, installments: (i.data ?? []) as Installment[], payments: (p.data ?? []) as Payment[] };
}

type Method = 'pix' | 'dinheiro' | 'transferencia' | 'outro';
const METHOD_LABEL: Record<Method, string> = { pix: 'Pix', dinheiro: 'Dinheiro', transferencia: 'Transferência', outro: 'Outro' };

export default function EmprestimoDetalhe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isOwner } = useAuth();
  const { data, loading, error, reload } = useLoad(() => loadLoan(id), [id]);
  const [payOpen, setPayOpen] = useState(false);
  const [charge, setCharge] = useState<ChargeTarget | null>(null);

  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorText>{error ?? 'Empréstimo não encontrado.'}</ErrorText>
      </Screen>
    );

  const { loan, installments, payments } = data;
  const today = todayISO();
  const outstanding = installments.reduce((s, i) => s + installmentOpen(i), 0);
  const paidTotal = payments.reduce((s, p) => s + Number(p.amount), 0);
  const nextOpen = installments.find((i) => i.status !== 'paid') ?? null;
  const lateCount = installments.filter((i) => i.status !== 'paid' && i.due_date < today).length;
  const isLent = loan.direction === 'lent';

  const statusOf = (i: Installment) => {
    if (i.status === 'paid') return { label: `Pago ${formatDate(i.paid_at)}`, color: colors.success };
    if (loan.status === 'cancelled') return { label: 'Cancelado', color: colors.muted };
    if (i.due_date < today) return { label: i.status === 'partial' ? 'Parcial · atrasado' : 'Atrasado', color: colors.danger };
    if (i.status === 'partial') return { label: 'Parcial', color: colors.warning };
    return { label: 'Em aberto', color: colors.muted };
  };

  const deletePayment = async (p: Payment) => {
    const ok = await confirmAsync('Excluir pagamento', `Excluir o pagamento de ${formatBRL(p.amount)} de ${formatDate(p.paid_at)}?`, 'Excluir');
    if (!ok) return;
    const { error: err } = await supabase.from('payments').delete().eq('id', p.id);
    if (err) return notify('Erro', translateError(err));
    reload();
  };

  const setCancelled = async (cancel: boolean) => {
    const ok = await confirmAsync(
      cancel ? 'Cancelar empréstimo' : 'Reativar empréstimo',
      cancel ? 'O empréstimo deixa de aparecer nos valores a receber/pagar. Deseja continuar?' : 'Reativar este empréstimo?',
    );
    if (!ok) return;
    const newStatus = cancel ? 'cancelled' : installments.every((i) => i.status === 'paid') ? 'paid' : 'active';
    const { error: err } = await supabase.from('loans').update({ status: newStatus }).eq('id', loan.id);
    if (err) return notify('Erro', translateError(err));
    reload();
  };

  const deleteLoan = async () => {
    const ok = await confirmAsync('Excluir empréstimo', 'Excluir definitivamente este empréstimo, parcelas e pagamentos?', 'Excluir');
    if (!ok) return;
    const { error: err } = await supabase.from('loans').delete().eq('id', loan.id);
    if (err) return notify('Erro', translateError(err));
    router.replace('/emprestimos');
  };

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title
        right={
          loan.status === 'active' ? (
            <>
              {isLent && nextOpen && (
                <Button
                  title="Cobrar no WhatsApp"
                  variant="whatsapp"
                  small
                  onPress={() =>
                    setCharge({
                      personId: loan.person_id,
                      personName: loan.people?.name ?? '',
                      phone: loan.people?.phone ?? null,
                      loanId: loan.id,
                      installmentId: nextOpen.id,
                      amount: installmentOpen(nextOpen),
                      dueDate: nextOpen.due_date,
                      parcela: `${nextOpen.number}/${loan.installments_count}`,
                    })
                  }
                />
              )}
              <Button title={isLent ? 'Registrar recebimento' : 'Registrar pagamento'} small onPress={() => setPayOpen(true)} />
            </>
          ) : undefined
        }
      >
        {loan.people?.name ?? 'Empréstimo'}
      </Title>

      <Card>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Badge label={LOAN_STATUS_LABEL[loan.status]} tone={loan.status === 'paid' ? 'success' : loan.status === 'active' ? 'info' : 'neutral'} />
          <Badge label={DIRECTION_LABEL[loan.direction]} tone={isLent ? 'success' : 'info'} />
          {lateCount > 0 && loan.status === 'active' && <Badge label={`${lateCount} parcela(s) atrasada(s)`} tone="danger" />}
        </View>
        <Text>
          {formatBRL(loan.principal)} em {loan.installments_count}x{' '}
          {PERIODICITY_LABEL[loan.periodicity ?? 'monthly'].toLowerCase()}
          {loan.calc_mode === 'total'
            ? ` · total combinado ${formatBRL(loan.total_amount)}`
            : ` · ${INTEREST_LABEL[loan.interest_type]}`}
          {loan.calc_mode !== 'total' && loan.period_rate != null && loan.periodicity && loan.periodicity !== 'monthly'
            ? ` · ${formatPercent(loan.period_rate)} ${PERIOD_RATE_SUFFIX[loan.periodicity]}`
            : ''}
          {loan.interest_type !== 'none'
            ? ` · ${loan.calc_mode === 'total' || (loan.periodicity ?? 'monthly') !== 'monthly' ? '≈ ' : ''}${formatPercent(loan.monthly_rate)} a.m.`
            : ''}
        </Text>
        <Muted>
          Data do empréstimo: {formatDate(loan.start_date)} · 1º vencimento: {formatDate(loan.first_due_date)}
        </Muted>
        {loan.notes ? <Muted>{loan.notes}</Muted> : null}
        <Button title="Ver pessoa" variant="ghost" small onPress={() => router.push(`/pessoas/${loan.person_id}`)} style={{ alignSelf: 'flex-start' }} />
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <StatCard label="Total" value={formatBRL(loan.total_amount)} />
        <StatCard label={isLent ? 'Recebido' : 'Pago'} value={formatBRL(paidTotal)} tone="success" />
        <StatCard label="Saldo em aberto" value={formatBRL(outstanding)} tone={outstanding > 0 ? 'warning' : 'neutral'} />
      </View>

      <Card>
        <SectionTitle>Parcelas</SectionTitle>
        <ScheduleTable
          showPaid
          rows={installments.map((i) => {
            const st = statusOf(i);
            return {
              key: i.id,
              number: i.number,
              dueDate: i.due_date,
              amount: Number(i.amount),
              interestPart: Number(i.interest_part),
              principalPart: Number(i.principal_part),
              paid: Number(i.paid_amount),
              statusLabel: st.label,
              statusColor: st.color,
            };
          })}
        />
      </Card>

      <Card>
        <SectionTitle>Pagamentos</SectionTitle>
        {payments.length === 0 ? (
          <Empty text="Nenhum pagamento registrado." />
        ) : (
          payments.map((p) => (
            <ListItem
              key={p.id}
              title={`${formatBRL(p.amount)} em ${formatDate(p.paid_at)}`}
              subtitle={[p.method ? METHOD_LABEL[p.method as Method] ?? p.method : null, p.notes].filter(Boolean).join(' · ') || undefined}
              right={isOwner ? <Button title="Excluir" variant="danger" small onPress={() => deletePayment(p)} /> : undefined}
            />
          ))
        )}
      </Card>

      {isOwner && (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {loan.status !== 'cancelled' ? (
            <Button title="Cancelar empréstimo" variant="danger" onPress={() => setCancelled(true)} />
          ) : (
            <Button title="Reativar empréstimo" variant="secondary" onPress={() => setCancelled(false)} />
          )}
          <Button title="Excluir empréstimo" variant="danger" onPress={deleteLoan} />
        </View>
      )}

      <PaymentModal
        visible={payOpen}
        onClose={() => setPayOpen(false)}
        loanId={loan.id}
        isLent={isLent}
        suggested={nextOpen ? installmentOpen(nextOpen) : 0}
        outstanding={outstanding}
        onSaved={() => {
          setPayOpen(false);
          reload();
        }}
      />
      <ChargeModal target={charge} onClose={() => setCharge(null)} />
    </Screen>
  );
}

function PaymentModal({
  visible,
  onClose,
  loanId,
  isLent,
  suggested,
  outstanding,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  loanId: string;
  isLent: boolean;
  suggested: number;
  outstanding: number;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(formatDate(todayISO()));
  const [method, setMethod] = useState<Method>('pix');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastVisible, setLastVisible] = useState(false);

  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      setAmount(numberToInput(suggested));
      setDate(formatDate(todayISO()));
      setNotes('');
      setError(null);
    }
  }

  const save = async () => {
    setError(null);
    const value = parseBRL(amount);
    const iso = parseDateBR(date);
    if (!(value > 0)) return setError('Informe um valor válido.');
    if (value > outstanding + 0.009) return setError(`O valor é maior que o saldo em aberto (${formatBRL(outstanding)}).`);
    if (!iso) return setError('Data inválida.');
    setBusy(true);
    const { error: err } = await supabase
      .from('payments')
      .insert({ loan_id: loanId, amount: Math.round(value * 100) / 100, paid_at: iso, method, notes: notes.trim() || null });
    setBusy(false);
    if (err) return setError(translateError(err));
    onSaved();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(10,20,35,0.45)', justifyContent: 'center', padding: 16 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 18, width: '100%', maxWidth: 520, alignSelf: 'center', maxHeight: '90%' }}>
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text }}>
              {isLent ? 'Registrar recebimento' : 'Registrar pagamento'}
            </Text>
            <Muted>
              O valor é abatido das parcelas mais antigas primeiro. Pagamento parcial é permitido. Saldo em aberto: {formatBRL(outstanding)}.
            </Muted>
            <FormRow>
              <MoneyField label="Valor (R$)" value={amount} onChange={setAmount} />
              <DateField label="Data" value={date} onChange={setDate} />
            </FormRow>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button title="Valor da parcela" variant="secondary" small onPress={() => setAmount(numberToInput(suggested))} />
              <Button title="Quitar tudo" variant="secondary" small onPress={() => setAmount(numberToInput(outstanding))} />
            </View>
            <Chips<Method>
              label="Forma"
              value={method}
              onChange={setMethod}
              options={(Object.keys(METHOD_LABEL) as Method[]).map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
            />
            <Field label="Observação" value={notes} onChangeText={setNotes} />
            <ErrorText>{error}</ErrorText>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button title="Cancelar" variant="secondary" onPress={onClose} />
              <Button title="Salvar" onPress={save} loading={busy} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
