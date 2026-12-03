import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { DateField, MoneyField, PhoneField } from '@/components/fields';
import { Table } from '@/components/ScheduleTable';
import {
  Button,
  Card,
  Divider,
  ErrorText,
  Fact,
  Field,
  fonts,
  FormRow,
  Muted,
  Notice,
  Screen,
  SectionTitle,
  Segmented,
  T,
  tabular,
  Title,
  useTheme,
} from '@/components/ui';
import { saveSimulatedLoan } from '@/lib/data';
import { formatBRL, formatDate, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import {
  addDays,
  addMonths,
  MAX_INSTALLMENTS,
  PERIODICITY_LABEL,
  trySimulate,
  type InterestMode,
  type Periodicity,
  type RateType,
} from '@/lib/loanMath';
import { translateError } from '@/lib/supabase';

const pct = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function firstDueDefault(p: Periodicity): string {
  const t = todayISO();
  return formatDate(p === 'monthly' ? addMonths(t, 1) : addDays(t, p === 'biweekly' ? 15 : p === 'weekly' ? 7 : 1));
}

export default function Simular() {
  const { c } = useTheme();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [principal, setPrincipal] = useState('1000,00');
  const [count, setCount] = useState('10');
  const [periodicity, setPeriodicity] = useState<Periodicity>('monthly');
  const [firstDue, setFirstDue] = useState(firstDueDefault('monthly'));
  const [mode, setMode] = useState<InterestMode>('percent');
  const [rate, setRate] = useState('5');
  const [rateType, setRateType] = useState<RateType>('simple');
  const [fixed, setFixed] = useState('50,00');
  const [total, setTotal] = useState('1500,00');
  const [notes, setNotes] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Recalcula a cada tecla.
  const { sim, error } = useMemo(
    () =>
      trySimulate({
        principal: parseBRL(principal),
        installments: Number(count.replace(/\D/g, '')),
        periodicity,
        firstDueDate: parseDateBR(firstDue) ?? '',
        mode,
        monthlyRatePercent: parseBRL(rate),
        rateType,
        monthlyInterest: parseBRL(fixed),
        total: parseBRL(total),
      }),
    [principal, count, periodicity, firstDue, mode, rate, rateType, fixed, total],
  );

  const changePeriodicity = (p: Periodicity) => {
    setPeriodicity(p);
    setFirstDue(firstDueDefault(p));
  };

  const save = async () => {
    setSaveError(null);
    if (!name.trim()) {
      setNameError('Informe o nome do cliente para salvar.');
      return;
    }
    setNameError(null);
    if (!sim) return;
    setBusy(true);
    try {
      const id = await saveSimulatedLoan(sim, { name, phone, notes });
      router.replace(`/emprestimos/${id}`);
    } catch (e) {
      setSaveError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title subtitle="O resultado é recalculado enquanto você digita">Simular empréstimo</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        {/* Formulário */}
        <Card style={{ flexGrow: 1, flexBasis: 380, minWidth: 0 }}>
          <SectionTitle>Dados</SectionTitle>
          <FormRow>
            <Field label="Cliente" value={name} onChangeText={(t) => { setName(t); setNameError(null); }} placeholder="Nome do cliente" error={nameError} />
            <PhoneField label="WhatsApp" value={phone} onChange={setPhone} />
          </FormRow>
          <FormRow>
            <MoneyField label="Valor emprestado" value={principal} onChange={setPrincipal} />
            <Field
              label="Nº de parcelas"
              value={count}
              onChangeText={(t) => setCount(t.replace(/\D/g, '').slice(0, 3))}
              keyboardType="number-pad"
              hint={`1 a ${MAX_INSTALLMENTS}`}
              mono
            />
          </FormRow>
          <Segmented<Periodicity>
            label="Pagamento"
            value={periodicity}
            onChange={changePeriodicity}
            options={(['monthly', 'biweekly', 'weekly', 'daily'] as Periodicity[]).map((p) => ({
              value: p,
              label: PERIODICITY_LABEL[p][0].toUpperCase() + PERIODICITY_LABEL[p].slice(1),
            }))}
          />
          <DateField label="1º vencimento" value={firstDue} onChange={setFirstDue} />
          <Divider />
          <Segmented<InterestMode>
            label="Como cobrar os juros"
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
            <MoneyField label="Juros por mês" value={fixed} onChange={setFixed} hint="total = emprestado + juros por mês × meses" />
          ) : (
            <MoneyField label="Total a receber" value={total} onChange={setTotal} hint="soma de todas as parcelas" />
          )}
          <Field label="Observações (opcional)" value={notes} onChangeText={setNotes} multiline />
        </Card>

        {/* Resultado */}
        <Card style={{ flexGrow: 1, flexBasis: 380, minWidth: 0 }}>
          <SectionTitle>Resultado</SectionTitle>
          {!sim ? (
            <Muted>{error}</Muted>
          ) : (
            <>
              <View style={{ gap: 4 }}>
                <T style={[tabular, { fontFamily: fonts.monoBold, fontSize: 28, color: c.accent }]}>
                  {sim.rows.length}x de {formatBRL(sim.installmentAmount)}
                </T>
                <Muted>
                  {PERIODICITY_LABEL[periodicity]} · de {formatDate(sim.firstDueDate)} a {formatDate(sim.lastDueDate)}
                  {sim.rows[sim.rows.length - 1].amount !== sim.installmentAmount
                    ? ` · última de ${formatBRL(sim.rows[sim.rows.length - 1].amount)}`
                    : ''}
                </Muted>
              </View>
              <Divider />
              <View>
                <Fact label="Emprestado" value={formatBRL(sim.principal)} />
                <Fact label="Total a receber" value={formatBRL(sim.total)} strong />
                <Fact label="Lucro" value={formatBRL(sim.profit)} color={c.gold} strong />
                <Fact label="Juros por mês" value={formatBRL(sim.interestPerMonth)} />
                <Fact label="Taxa simples equivalente" value={`${pct(sim.simpleMonthlyRate)} a.m.`} />
                <Fact label="Taxa composta equivalente (Price)" value={`${pct(sim.compoundMonthlyRate)} a.m.`} />
              </View>
              {sim.usuryWarning ? (
                <Notice tone="gold" title="Atenção: acima de 1% ao mês">
                  A taxa simples equivalente é {pct(sim.simpleMonthlyRate)} ao mês. Entre particulares, a Lei da Usura (Decreto 22.626/33) limita os
                  juros a 1% ao mês. Você pode salvar mesmo assim.
                </Notice>
              ) : null}
              <ErrorText>{saveError}</ErrorText>
              <Button title="Salvar empréstimo" onPress={save} loading={busy} />
              <Divider />
              <T variant="h3">Parcelas</T>
              <Table
                columns={[
                  { label: 'Parcela', flex: 0.7 },
                  { label: 'Vencimento', flex: 1.1 },
                  { label: 'Valor', flex: 1.1, align: 'right' },
                  { label: 'Saldo', flex: 1.1, align: 'right' },
                ]}
                rows={sim.rows.map((r) => ({
                  key: String(r.number),
                  cells: [`${r.number}/${sim.rows.length}`, formatDate(r.dueDate), formatBRL(r.amount), formatBRL(r.balance)],
                }))}
              />
            </>
          )}
        </Card>
      </View>
    </Screen>
  );
}
