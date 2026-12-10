import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { payoffLoan, renegotiateLoan, updateLoanInfo } from '@/lib/data';
import { formatBRL, formatDate, maskPhone, numberToInput, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import { addDays, addMonths, MAX_INSTALLMENTS, PERIODICITY_LABEL, type InterestMode, type Periodicity, type RateType } from '@/lib/loanMath';
import { keptCount, openBalance, paidTotal, payoffSummary, planRenegotiation, renegotiationSummary } from '@/lib/renegotiate';
import { translateError } from '@/lib/supabase';
import type { Installment, Loan } from '@/lib/types';
import { DateField, MoneyField, PhoneField } from './fields';
import { Table } from './ScheduleTable';
import { Button, confirmAsync, Divider, ErrorText, Fact, Field, fonts, FormRow, Muted, Notice, Segmented, Sheet, T, tabular, useTheme } from './ui';

function nextDue(p: Periodicity): string {
  const t = todayISO();
  return formatDate(p === 'monthly' ? addMonths(t, 1) : addDays(t, p === 'biweekly' ? 15 : p === 'weekly' ? 7 : 1));
}

function Actions({ onClose, onSave, busy, title }: { onClose: () => void; onSave: () => void; busy: boolean; title: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      <Button title="Cancelar" variant="secondary" onPress={onClose} disabled={busy} />
      <Button title={title} onPress={onSave} loading={busy} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Editar dados
// ---------------------------------------------------------------------------

export function EditInfoModal({ visible, loan, onClose, onSaved }: { visible: boolean; loan: Loan; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [start, setStart] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(loan.people?.name ?? '');
    setPhone(maskPhone(loan.people?.phone ?? ''));
    setStart(formatDate(loan.start_date));
    setNotes(loan.notes ?? '');
    setError(null);
  }, [visible, loan]);

  const save = async () => {
    setError(null);
    const iso = parseDateBR(start);
    if (!name.trim()) return setError('Informe o nome do cliente.');
    if (!iso) return setError('Data do empréstimo inválida.');
    setBusy(true);
    try {
      await updateLoanInfo(loan.id, { name, phone, notes, startDate: iso });
      onSaved();
      onClose();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Editar dados">
      <Muted>Nome e WhatsApp ficam no cadastro do cliente: a mudança vale para todos os empréstimos dele.</Muted>
      <FormRow>
        <Field label="Cliente" value={name} onChangeText={setName} />
        <PhoneField label="WhatsApp" value={phone} onChange={setPhone} />
      </FormRow>
      <DateField label="Data do empréstimo" value={start} onChange={setStart} />
      <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
      <Muted>Para mudar valores, parcelas ou vencimentos, use &quot;Renegociar&quot;.</Muted>
      <ErrorText>{error}</ErrorText>
      <Actions onClose={onClose} onSave={save} busy={busy} title="Salvar" />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Renegociar / refinanciar / aumentar valor
// ---------------------------------------------------------------------------

export function RenegotiateModal({
  visible,
  topUp,
  loan,
  installments,
  onClose,
  onSaved,
}: {
  visible: boolean;
  /** true = aumentar o valor emprestado (dinheiro novo). */
  topUp: boolean;
  loan: Loan;
  installments: Installment[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { c } = useTheme();
  const balance = openBalance(installments);
  const paid = paidTotal(installments);
  const kept = keptCount(installments);
  const openCount = installments.filter((i) => i.status !== 'paid').length;

  const [extra, setExtra] = useState('');
  const [count, setCount] = useState('');
  const [periodicity, setPeriodicity] = useState<Periodicity>('monthly');
  const [firstDue, setFirstDue] = useState('');
  const [mode, setMode] = useState<InterestMode>('percent');
  const [rate, setRate] = useState('0');
  const [rateType, setRateType] = useState<RateType>('simple');
  const [fixed, setFixed] = useState('0,00');
  const [total, setTotal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const per = (loan.periodicity ?? 'monthly') as Periodicity;
    setExtra('');
    setCount(String(Math.max(1, openCount || loan.installments_count)));
    setPeriodicity(per);
    setFirstDue(nextDue(per));
    setMode(loan.calc_mode === 'fixed' ? 'fixed' : 'percent');
    setRate(numberToInput(Number(loan.period_rate ?? loan.monthly_rate ?? 0)).replace(/,00$/, ''));
    setRateType(loan.rate_type === 'compound' ? 'compound' : 'simple');
    setFixed(numberToInput(Number(loan.monthly_interest_amount ?? 0)));
    setTotal(numberToInput(balance));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const extraValue = topUp ? parseBRL(extra) || 0 : 0;
  const plan = useMemo(
    () =>
      planRenegotiation(balance, extraValue, {
        installments: Number(count.replace(/\D/g, '')),
        periodicity,
        firstDueDate: parseDateBR(firstDue) ?? '',
        mode,
        monthlyRatePercent: parseBRL(rate),
        rateType,
        monthlyInterest: parseBRL(fixed),
        total: parseBRL(total),
      }),
    [balance, extraValue, count, periodicity, firstDue, mode, rate, rateType, fixed, total],
  );
  const sim = plan.sim;

  const save = async () => {
    setError(null);
    if (topUp && !(extraValue > 0)) return setError('Informe quanto a mais você está emprestando.');
    if (!sim) return setError(plan.error);
    const summary = renegotiationSummary(balance, extraValue, sim);
    const ok = await confirmAsync(
      topUp ? 'Aumentar valor' : 'Renegociar',
      `${summary}.\n\nAs parcelas em aberto serão substituídas pelas novas. O que já foi pago continua no histórico.`,
      'Confirmar',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await renegotiateLoan(loan.id, sim, extraValue, summary);
      onSaved();
      onClose();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={topUp ? 'Aumentar valor emprestado' : 'Renegociar / refinanciar'} maxWidth={640}>
      <Muted>
        {topUp
          ? 'O valor a mais é somado ao que o cliente ainda deve, e tudo é dividido em novas parcelas.'
          : 'Pega o que o cliente ainda deve e divide em novas parcelas. Dá para mudar quantidade, datas, juros ou o total.'}{' '}
        {kept > 0 ? `As ${kept} parcela(s) já pagas (${formatBRL(paid)}) ficam no histórico.` : ''}
      </Muted>
      <View>
        <Fact label="Saldo em aberto" value={formatBRL(balance)} strong />
      </View>
      {topUp ? <MoneyField label="Valor a mais (dinheiro novo)" value={extra} onChange={setExtra} /> : null}
      <FormRow>
        <Field
          label="Nº de novas parcelas"
          value={count}
          onChangeText={(t) => setCount(t.replace(/\D/g, '').slice(0, 3))}
          keyboardType="number-pad"
          hint={`1 a ${MAX_INSTALLMENTS}`}
          mono
        />
        <DateField label="1º novo vencimento" value={firstDue} onChange={setFirstDue} />
      </FormRow>
      <Segmented<Periodicity>
        label="Pagamento"
        value={periodicity}
        onChange={(p) => {
          setPeriodicity(p);
          setFirstDue(nextDue(p));
        }}
        options={(['monthly', 'biweekly', 'weekly', 'daily'] as Periodicity[]).map((p) => ({
          value: p,
          label: PERIODICITY_LABEL[p][0].toUpperCase() + PERIODICITY_LABEL[p].slice(1),
        }))}
      />
      <Segmented<InterestMode>
        label="Juros sobre o novo valor"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'percent', label: '% ao mês' },
          { value: 'fixed', label: 'R$ por mês' },
          { value: 'total', label: 'Total a receber' },
        ]}
      />
      {mode === 'percent' ? (
        <>
          <Field
            label="Taxa de juros (% ao mês)"
            value={rate}
            onChangeText={(t) => setRate(t.replace(/[^\d.,]/g, ''))}
            keyboardType="decimal-pad"
            mono
            prefix="%"
            hint="0 = sem juros novos"
          />
          <Segmented<RateType>
            value={rateType}
            onChange={setRateType}
            options={[
              { value: 'simple', label: 'Juros simples' },
              { value: 'compound', label: 'Compostos (Tabela Price)' },
            ]}
          />
        </>
      ) : mode === 'fixed' ? (
        <MoneyField label="Juros por mês" value={fixed} onChange={setFixed} />
      ) : (
        <MoneyField label="Total a receber nas novas parcelas" value={total} onChange={setTotal} hint="pode ser menor que o saldo (desconto)" />
      )}

      <Divider />
      {!sim ? (
        <Muted>{plan.error}</Muted>
      ) : (
        <>
          <T style={[tabular, { fontFamily: fonts.monoBold, fontSize: 22, color: c.accent }]}>
            {sim.rows.length}x de {formatBRL(sim.installmentAmount)}
          </T>
          <View>
            {topUp ? <Fact label="Saldo + valor a mais" value={formatBRL(plan.base)} /> : null}
            <Fact label="Total das novas parcelas" value={formatBRL(sim.total)} strong />
            <Fact
              label={sim.total >= plan.base ? 'Juros desta renegociação' : 'Desconto concedido'}
              value={formatBRL(Math.abs(sim.total - plan.base))}
              color={c.gold}
            />
            <Fact label="Novo total do empréstimo" value={formatBRL(paid + sim.total)} />
            <Fact label="Novo valor emprestado" value={formatBRL(Number(loan.principal) + extraValue)} />
          </View>
          {sim.usuryWarning && sim.total > plan.base ? (
            <Notice tone="gold" title="Atenção: acima de 1% ao mês">
              Entre particulares, a Lei da Usura limita os juros a 1% ao mês. Você pode salvar mesmo assim.
            </Notice>
          ) : null}
          <Table
            columns={[
              { label: 'Parcela', flex: 0.8 },
              { label: 'Vencimento', flex: 1.1 },
              { label: 'Valor', flex: 1.1, align: 'right' },
            ]}
            rows={sim.rows.map((r) => ({
              key: String(r.number),
              cells: [`${kept + r.number}/${kept + sim.rows.length}`, formatDate(r.dueDate), formatBRL(r.amount)],
            }))}
          />
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <Actions onClose={onClose} onSave={save} busy={busy} title={topUp ? 'Aumentar valor' : 'Renegociar'} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Quitação antecipada
// ---------------------------------------------------------------------------

export function PayoffModal({
  visible,
  loan,
  installments,
  onClose,
  onSaved,
}: {
  visible: boolean;
  loan: Loan;
  installments: Installment[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { c } = useTheme();
  const balance = openBalance(installments);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setAmount(numberToInput(balance));
    setDate(formatDate(todayISO()));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const value = Math.round((parseBRL(amount) || 0) * 100) / 100;
  const discount = Math.round((balance - value) * 100) / 100;

  const save = async () => {
    setError(null);
    const iso = parseDateBR(date);
    if (!(value > 0)) return setError('Informe o valor recebido.');
    if (value > balance + 0.001) return setError(`O valor não pode passar do saldo em aberto (${formatBRL(balance)}).`);
    if (!iso) return setError('Data inválida.');
    const summary = payoffSummary(balance, value);
    const ok = await confirmAsync('Quitar empréstimo', `${summary}.\n\nO empréstimo ficará como quitado.`, 'Quitar');
    if (!ok) return;
    setBusy(true);
    try {
      await payoffLoan(loan.id, value, iso, summary);
      onSaved();
      onClose();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Quitar antecipado">
      <Muted>
        O cliente paga tudo de uma vez. Se você der desconto (por exemplo, tirando os juros das parcelas futuras), informe só o valor que recebeu. Para
        adiantar apenas uma parcela, use o botão &quot;Receber&quot; dela.
      </Muted>
      <View>
        <Fact label="Saldo em aberto" value={formatBRL(balance)} strong />
      </View>
      <FormRow>
        <MoneyField label="Valor recebido" value={amount} onChange={setAmount} />
        <DateField label="Data" value={date} onChange={setDate} />
      </FormRow>
      {discount > 0.004 && value > 0 ? (
        <View>
          <Fact label="Desconto" value={formatBRL(discount)} color={c.gold} />
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Actions onClose={onClose} onSave={save} busy={busy} title="Quitar empréstimo" />
    </Sheet>
  );
}
