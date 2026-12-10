import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ChargeModal, type ChargeTarget } from '@/components/ChargeModal';
import { Guarantees } from '@/components/Guarantees';
import { EditInfoModal, PayoffModal, RenegotiateModal } from '@/components/LoanEditModals';
import { ReceiveModal, type ReceiveTarget } from '@/components/ReceiveModal';
import {
  Button,
  Card,
  confirmAsync,
  ErrorText,
  Fact,
  fonts,
  Loading,
  Muted,
  Notice,
  notify,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
  T,
  tabular,
  Title,
  useTheme,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deleteLoan, fetchLoanDetail, undoInstallment, useLoad } from '@/lib/data';
import { formatBRL, formatDate, formatDateTime, todayISO } from '@/lib/format';
import { describeLoan, remainingOf, statusPill, summarizeLoan } from '@/lib/loans';
import { translateError } from '@/lib/supabase';
import type { Installment, LoanEventKind } from '@/lib/types';

const EVENT_LABEL: Record<LoanEventKind, string> = {
  edit: 'Dados',
  renegotiate: 'Renegociação',
  topup: 'Aumento',
  payoff: 'Quitação',
};

export default function EmprestimoDetalhe() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isOwner } = useAuth();
  const { data, loading, error, reload } = useLoad(() => fetchLoanDetail(id), [id]);
  const [receive, setReceive] = useState<ReceiveTarget | null>(null);
  const [charge, setCharge] = useState<ChargeTarget | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [editing, setEditing] = useState<null | 'info' | 'renegotiate' | 'topup' | 'payoff'>(null);

  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorText>{error ?? 'Empréstimo não encontrado.'}</ErrorText>
        <Button title="Voltar" variant="secondary" onPress={() => router.replace('/emprestimos')} style={{ alignSelf: 'flex-start' }} />
      </Screen>
    );

  const { loan, installments, events } = data;
  const today = todayISO();
  const s = summarizeLoan(loan, installments, today);
  const pill = statusPill(s);
  const name = loan.people?.name ?? '';
  const n = loan.installments_count;

  const instStatus = (i: Installment): { label: string; tone: 'success' | 'danger' | 'gold' | 'neutral' } => {
    if (i.status === 'paid') return { label: `Pago ${formatDate(i.paid_at)}`, tone: 'success' };
    const late = i.due_date < today;
    if (i.status === 'partial') return { label: late ? 'Parcial · atrasada' : 'Parcial', tone: late ? 'danger' : 'gold' };
    if (late) return { label: 'Atrasada', tone: 'danger' };
    if (i.due_date === today) return { label: 'Vence hoje', tone: 'gold' };
    return { label: 'Em aberto', tone: 'neutral' };
  };

  const undo = async (i: Installment) => {
    const ok = await confirmAsync('Desfazer recebimento', `Apagar os recebimentos da parcela ${i.number}/${n}?`, 'Desfazer');
    if (!ok) return;
    setUndoing(i.id);
    try {
      await undoInstallment(i.id);
      reload();
    } catch (e) {
      notify('Erro', translateError(e));
    } finally {
      setUndoing(null);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteLoan(loan.id);
      router.replace('/emprestimos');
    } catch (e) {
      notify('Erro', translateError(e));
      setDeleting(false);
    }
  };

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Button title="‹ Empréstimos" variant="ghost" small onPress={() => router.navigate('/emprestimos')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      <Title subtitle={describeLoan(loan)} right={<Pill label={pill.label} tone={pill.tone} />}>
        {name || 'Empréstimo'}
      </Title>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Card style={{ flexGrow: 1, flexBasis: 300, minWidth: 0 }}>
          <SectionTitle>Resumo</SectionTitle>
          <View>
            <Fact label="Emprestado" value={formatBRL(loan.principal)} />
            <Fact label="Total" value={formatBRL(s.total)} />
            <Fact label="Lucro" value={formatBRL(Number(s.total) - Number(loan.principal))} color={c.gold} />
            <Fact label="Recebido" value={formatBRL(s.received)} color={c.accent} />
            <Fact label="Falta" value={formatBRL(s.remaining)} color={s.state === 'late' ? c.red : undefined} strong />
            <Fact label="Parcelas pagas" value={`${s.paidCount} de ${installments.length}`} />
          </View>
          <ProgressBar value={s.progress} />
          <Muted>
            Emprestado em {formatDate(loan.start_date)}
            {loan.people?.phone ? ` · WhatsApp ${loan.people.phone}` : ''}
          </Muted>
          {loan.notes ? (
            <View style={{ gap: 4 }}>
              <T variant="label">Observações</T>
              <T variant="body">{loan.notes}</T>
            </View>
          ) : null}
        </Card>

        <Card style={{ flexGrow: 2, flexBasis: 460, minWidth: 0 }}>
          <SectionTitle>Parcelas</SectionTitle>
          {installments.map((i) => {
            const st = instStatus(i);
            const open = remainingOf(i);
            return (
              <View
                key={i.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border, flexWrap: 'wrap' }}
              >
                <View style={{ width: 54 }}>
                  <T style={[tabular, { fontSize: 14 }]}>
                    {i.number}/{n}
                  </T>
                </View>
                <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
                  <T style={[tabular, { fontSize: 14 }]}>{formatDate(i.due_date)}</T>
                  <Pill label={st.label} tone={st.tone} />
                </View>
                <View style={{ alignItems: 'flex-end', minWidth: 110 }}>
                  <T style={[tabular, { fontFamily: fonts.monoBold }]}>{formatBRL(i.amount)}</T>
                  {i.status === 'partial' ? (
                    <T variant="small" style={tabular}>
                      falta {formatBRL(open)}
                    </T>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {i.status !== 'paid' ? (
                    <>
                      <Button
                        title="Receber"
                        small
                        onPress={() =>
                          setReceive({ installmentId: i.id, personName: name, parcela: `${i.number}/${n}`, dueDate: i.due_date, remaining: open })
                        }
                      />
                      <Button
                        title="Cobrar"
                        variant="whatsapp"
                        small
                        onPress={() =>
                          setCharge({
                            personId: loan.person_id,
                            personName: name,
                            phone: loan.people?.phone ?? null,
                            loanId: loan.id,
                            installmentId: i.id,
                            amount: open,
                            dueDate: i.due_date,
                            parcela: `${i.number}/${n}`,
                            restante: s.remaining,
                          })
                        }
                      />
                    </>
                  ) : null}
                  {i.status !== 'pending' ? (
                    <Button title="Desfazer" variant="secondary" small onPress={() => undo(i)} loading={undoing === i.id} />
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>
      </View>

      <Card>
        <SectionTitle>Alterar empréstimo</SectionTitle>
        <Muted>
          {isOwner
            ? 'Corrija dados, renegocie o saldo em novas parcelas, empreste mais para o mesmo cliente ou registre a quitação antecipada. O que já foi pago fica no histórico.'
            : 'Corrija nome, WhatsApp, data ou observações. Renegociar, aumentar valor e quitar antecipado são feitos pelo dono da empresa.'}
        </Muted>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="Editar dados" variant="secondary" onPress={() => setEditing('info')} />
          {isOwner && loan.status !== 'cancelled' ? (
            <>
              {s.remaining > 0 ? <Button title="Renegociar / refinanciar" variant="secondary" onPress={() => setEditing('renegotiate')} /> : null}
              <Button title="Aumentar valor" variant="secondary" onPress={() => setEditing('topup')} />
              {s.remaining > 0 ? <Button title="Quitar antecipado" variant="secondary" onPress={() => setEditing('payoff')} /> : null}
            </>
          ) : null}
        </View>
        {events.length ? (
          <View style={{ gap: 2, marginTop: 4 }}>
            <T variant="label">Histórico de alterações</T>
            {events.map((e) => (
              <View key={e.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, gap: 4 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Pill label={EVENT_LABEL[e.kind] ?? e.kind} tone={e.kind === 'payoff' ? 'success' : e.kind === 'edit' ? 'neutral' : 'gold'} />
                  <T variant="small">{formatDateTime(e.created_at)}</T>
                </View>
                <T variant="body">{e.summary}</T>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <Card>
        <Guarantees loanId={loan.id} />
      </Card>

      {isOwner ? (
        <Card>
          <SectionTitle>Excluir empréstimo</SectionTitle>
          {!confirmDelete ? (
            <>
              <Muted>Apaga o empréstimo, as parcelas, os recebimentos e os arquivos de garantia. Não dá para desfazer.</Muted>
              <Button title="Excluir empréstimo" variant="danger" onPress={() => setConfirmDelete(true)} style={{ alignSelf: 'flex-start' }} />
            </>
          ) : (
            <>
              <Notice tone="danger" title="Tem certeza?">
                O empréstimo de {name} ({formatBRL(loan.principal)}) e todas as garantias serão apagados definitivamente.
              </Notice>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <Button title="Sim, excluir definitivamente" variant="dangerSolid" onPress={remove} loading={deleting} />
                <Button title="Cancelar" variant="secondary" onPress={() => setConfirmDelete(false)} disabled={deleting} />
              </View>
            </>
          )}
        </Card>
      ) : null}

      <EditInfoModal visible={editing === 'info'} loan={loan} onClose={() => setEditing(null)} onSaved={reload} />
      <RenegotiateModal
        visible={editing === 'renegotiate' || editing === 'topup'}
        topUp={editing === 'topup'}
        loan={loan}
        installments={installments}
        onClose={() => setEditing(null)}
        onSaved={reload}
      />
      <PayoffModal visible={editing === 'payoff'} loan={loan} installments={installments} onClose={() => setEditing(null)} onSaved={reload} />
      <ReceiveModal target={receive} onClose={() => setReceive(null)} onSaved={reload} />
      <ChargeModal target={charge} onClose={() => setCharge(null)} />
    </Screen>
  );
}
