import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DateField, MoneyField } from '@/components/fields';
import { ScheduleTable } from '@/components/ScheduleTable';
import {
  Button,
  Card,
  Chips,
  colors,
  ErrorText,
  Field,
  FormRow,
  Muted,
  Notice,
  Screen,
  SectionTitle,
  StatCard,
  Title,
} from '@/components/ui';
import { fetchPeople, useLoad } from '@/lib/data';
import { addDaysISO, formatBRL, formatDate, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import {
  addMonths,
  type CalcMode,
  loanFieldsFromSimulation,
  MAX_MONTHLY_RATE_PERCENT,
  PERIOD_RATE_SUFFIX,
  type Periodicity,
  PERIODICITY_LABEL,
  type RateType,
  type Simulation,
  type SimulationInput,
  simulateLoan,
  validateSimulationInput,
} from '@/lib/loanMath';
import { supabase, translateError } from '@/lib/supabase';
import { DIRECTION_LABEL, type Direction } from '@/lib/types';

/** Percentual no padrão brasileiro: 8,14% */
function pct(value: number, decimals = 2): string {
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%`;
}

const PERIOD_UNIT: Record<Periodicity, string> = {
  monthly: 'mês',
  biweekly: 'quinzena',
  weekly: 'semana',
  daily: 'dia',
};

export default function NovoEmprestimo() {
  const { pessoa } = useLocalSearchParams<{ pessoa?: string }>();
  const { data: people } = useLoad(fetchPeople);
  const [personId, setPersonId] = useState<string | null>(pessoa ?? null);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<Direction>('lent');
  const [principal, setPrincipal] = useState('');
  const [count, setCount] = useState('1');
  const [periodicity, setPeriodicity] = useState<Periodicity>('monthly');
  const [mode, setMode] = useState<CalcMode>('rate');
  const [rateType, setRateType] = useState<RateType>('simple');
  const [rate, setRate] = useState('1');
  const [totalWanted, setTotalWanted] = useState('');
  const [startDate, setStartDate] = useState(formatDate(todayISO()));
  const [firstDue, setFirstDue] = useState(formatDate(addMonths(todayISO(), 1)));
  const [notes, setNotes] = useState('');
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pessoa) setPersonId(pessoa);
  }, [pessoa]);

  const selectedPerson = people?.find((p) => p.id === personId) ?? null;
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return (people ?? []).slice(0, 8);
    return (people ?? []).filter((p) => p.name.toLowerCase().includes(term)).slice(0, 8);
  }, [people, search]);

  const parsed = useMemo((): { input: SimulationInput | null; problem: string | null } => {
    if (!principal) return { input: null, problem: null };
    const p = parseBRL(principal);
    const n = Number(count);
    const due = parseDateBR(firstDue);
    if (!(p > 0)) return { input: null, problem: 'Valor emprestado inválido.' };
    if (!due) return { input: null, problem: 'Data do 1º vencimento inválida.' };
    const common = { principal: p, installments: n, firstDueDate: due, periodicity };
    let input: SimulationInput;
    if (mode === 'rate') {
      const r = rate.trim() === '' ? 0 : parseBRL(rate);
      if (!(r >= 0)) return { input: null, problem: 'Taxa de juros inválida.' };
      input = { ...common, mode: 'rate', rateType, ratePercent: r };
    } else {
      if (!totalWanted) return { input: null, problem: null };
      const t = parseBRL(totalWanted);
      if (!(t > 0)) return { input: null, problem: 'Valor total a receber inválido.' };
      input = { ...common, mode: 'total', totalToReceive: t };
    }
    return { input, problem: validateSimulationInput(input) };
  }, [principal, count, firstDue, periodicity, mode, rate, rateType, totalWanted]);

  const preview = useMemo((): Simulation | null => {
    if (!parsed.input || parsed.problem) return null;
    try {
      const sim = simulateLoan(parsed.input);
      return sim.referenceMonthlyRate > MAX_MONTHLY_RATE_PERCENT ? null : sim;
    } catch {
      return null;
    }
  }, [parsed]);

  const previewProblem =
    parsed.problem ??
    (parsed.input && !preview ? 'Taxa equivalente muito alta. Revise o valor total ou a taxa.' : null);

  /** Valida o formulário e abre a tela de simulação. */
  const simulate = () => {
    setError(null);
    if (!personId) return setError('Escolha a pessoa (devedor).');
    const start = parseDateBR(startDate);
    if (!start) return setError('Data do empréstimo inválida.');
    const due = parseDateBR(firstDue);
    if (!due) return setError('Data do 1º vencimento inválida.');
    if (due < start) return setError('O 1º vencimento não pode ser antes da data do empréstimo.');
    if (due > addDaysISO(start, 366)) return setError('O 1º vencimento deve ser em até 1 ano após o empréstimo.');
    if (!principal) return setError('Informe o valor emprestado.');
    if (mode === 'total' && !totalWanted) return setError('Informe o valor total a receber.');
    if (!preview) return setError(previewProblem ?? 'Revise os dados do empréstimo.');
    setSimulation(preview);
  };

  const save = async () => {
    if (!simulation || !personId) return;
    setError(null);
    const start = parseDateBR(startDate);
    if (!start) return setError('Data do empréstimo inválida.');
    setBusy(true);
    const { data, error: err } = await supabase.rpc('create_loan', {
      p_loan: {
        ...loanFieldsFromSimulation(simulation),
        person_id: personId,
        direction,
        start_date: start,
        notes: notes.trim(),
      },
      p_installments: simulation.rows.map((r) => ({
        number: r.number,
        due_date: r.dueDate,
        amount: r.amount,
        principal_part: r.principalPart,
        interest_part: r.interestPart,
      })),
    });
    setBusy(false);
    if (err) return setError(translateError(err));
    router.replace(`/emprestimos/${data as string}`);
  };

  if (simulation) {
    return (
      <SimulationView
        sim={simulation}
        personName={selectedPerson?.name ?? ''}
        direction={direction}
        startDate={startDate}
        busy={busy}
        error={error}
        onBack={() => {
          setError(null);
          setSimulation(null);
        }}
        onConfirm={save}
      />
    );
  }

  return (
    <Screen maxWidth={900}>
      <Title>Novo empréstimo</Title>
      <Card>
        <SectionTitle>Devedor</SectionTitle>
        {selectedPerson ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{selectedPerson.name}</Text>
            <Button title="Trocar" variant="secondary" small onPress={() => setPersonId(null)} />
          </View>
        ) : (
          <>
            <Field label="Buscar pessoa" value={search} onChangeText={setSearch} placeholder="Digite o nome" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {matches.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => setPersonId(p.id)}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text>{p.name}</Text>
                </Pressable>
              ))}
            </View>
            <Button title="+ Cadastrar nova pessoa" variant="ghost" small onPress={() => router.push('/pessoas/editar')} style={{ alignSelf: 'flex-start' }} />
          </>
        )}
      </Card>

      <Card>
        <Chips<Direction>
          label="Tipo"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'lent', label: 'Emprestei (vou receber)' },
            { value: 'borrowed', label: 'Peguei emprestado (vou pagar)' },
          ]}
        />
        <FormRow>
          <MoneyField label="Valor emprestado (R$) *" value={principal} onChange={setPrincipal} />
          <Field label="Nº de parcelas *" value={count} onChangeText={(t) => setCount(t.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" />
        </FormRow>
        <Chips<Periodicity>
          label="Periodicidade das parcelas"
          value={periodicity}
          onChange={setPeriodicity}
          options={(['monthly', 'biweekly', 'weekly', 'daily'] as const).map((v) => ({ value: v, label: PERIODICITY_LABEL[v] }))}
        />
        <FormRow>
          <DateField label="Data do empréstimo" value={startDate} onChange={setStartDate} />
          <DateField label="Data da 1ª parcela *" value={firstDue} onChange={setFirstDue} />
        </FormRow>
      </Card>

      <Card>
        <SectionTitle>Como calcular</SectionTitle>
        <Chips<CalcMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'rate', label: 'Informar taxa de juros (% por período)' },
            { value: 'total', label: 'Informar valor total a receber' },
          ]}
        />
        {mode === 'rate' ? (
          <>
            <Chips<RateType>
              label="Tipo de juros"
              value={rateType}
              onChange={setRateType}
              options={[
                { value: 'simple', label: 'Juros simples' },
                { value: 'compound', label: 'Compostos (Tabela Price)' },
              ]}
            />
            <Field
              label={`Taxa de juros (% por ${PERIOD_UNIT[periodicity]})`}
              value={rate}
              onChangeText={(t) => setRate(t.replace(/[^\d.,]/g, ''))}
              keyboardType="decimal-pad"
              hint={`Ex.: 1 = 1% por ${PERIOD_UNIT[periodicity]}. Use 0 para sem juros.`}
            />
          </>
        ) : (
          <MoneyField
            label="Valor total a receber (R$) *"
            value={totalWanted}
            onChange={setTotalWanted}
            hint="Soma de todas as parcelas. A parcela será o total dividido pelo nº de parcelas."
          />
        )}
        {preview ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Text>
              Parcela: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.installmentAmount)}</Text>
            </Text>
            <Text>
              Total: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.total)}</Text>
            </Text>
            <Text>
              Lucro: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.profit)}</Text>
            </Text>
          </View>
        ) : null}
        {previewProblem ? <ErrorText>{previewProblem}</ErrorText> : null}
        {preview?.usuryWarning ? <UsuryNotice monthly={preview.referenceMonthlyRate} /> : null}
        <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
      </Card>

      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Cancelar" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/emprestimos'))} />
        <Button title="Simular empréstimo" onPress={simulate} />
      </View>
    </Screen>
  );
}

function UsuryNotice({ monthly }: { monthly: number }) {
  return (
    <Notice tone="warning">
      Atenção: a taxa equivalente é de cerca de {pct(monthly)} ao mês, acima de 1% ao mês. Para empréstimos entre pessoas (fora de
      instituições financeiras autorizadas), a Lei da Usura (Decreto 22.626/1933) e o Código Civil (art. 591) limitam os juros. Cobrar
      acima do limite pode ser ilegal e os juros excedentes podem ser anulados na Justiça. Consulte um advogado. Este aviso não impede o
      cadastro.
    </Notice>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <Muted>{label}</Muted>
      <Text style={{ fontWeight: '600', color: colors.text }}>{value}</Text>
    </View>
  );
}

function SimulationView({
  sim,
  personName,
  direction,
  startDate,
  busy,
  error,
  onBack,
  onConfirm,
}: {
  sim: Simulation;
  personName: string;
  direction: Direction;
  startDate: string;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const { input } = sim;
  const per = input.periodicity;
  const suffix = PERIOD_RATE_SUFFIX[per];
  const monthlyNote = per !== 'monthly';
  const last = sim.rows[sim.rows.length - 1];
  const lastDiffers = sim.rows.length > 1 && last.amount !== sim.installmentAmount;

  const rateLines: { label: string; value: string }[] = [];
  if (input.mode === 'rate') {
    const r = input.rateType === 'simple' ? sim.simpleRate : sim.compoundRate;
    rateLines.push({
      label: `Taxa informada (${input.rateType === 'simple' ? 'juros simples' : 'Tabela Price'})`,
      value: `${pct(r.perPeriod)} ${suffix}`,
    });
    if (monthlyNote) rateLines.push({ label: 'Equivalente ao mês', value: `${pct(r.monthly)} a.m.` });
  } else {
    rateLines.push({ label: 'Taxa equivalente — juros simples', value: `${pct(sim.simpleRate.perPeriod)} ${suffix}` });
    if (monthlyNote) rateLines.push({ label: 'Juros simples, equivalente ao mês', value: `${pct(sim.simpleRate.monthly)} a.m.` });
    rateLines.push({ label: 'Taxa equivalente — Tabela Price (compostos)', value: `${pct(sim.compoundRate.perPeriod)} ${suffix}` });
    if (monthlyNote) rateLines.push({ label: 'Tabela Price, equivalente ao mês', value: `${pct(sim.compoundRate.monthly)} a.m.` });
  }

  return (
    <Screen maxWidth={900}>
      <Title>Simulação do empréstimo</Title>
      <Muted>
        {personName ? `${personName} · ` : ''}
        {DIRECTION_LABEL[direction]} · {sim.rows.length}x {PERIODICITY_LABEL[per].toLowerCase()} · empréstimo em {startDate}
      </Muted>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <StatCard label="Valor emprestado" value={formatBRL(sim.principal)} />
        <StatCard label={direction === 'lent' ? 'Total a receber' : 'Total a pagar'} value={formatBRL(sim.total)} tone="info" />
        <StatCard
          label={direction === 'lent' ? 'Lucro (juros)' : 'Custo (juros)'}
          value={formatBRL(sim.profit)}
          tone={sim.profit < 0 ? 'danger' : 'success'}
        />
        <StatCard
          label="Valor da parcela"
          value={formatBRL(sim.installmentAmount)}
          sub={lastDiffers ? `Última: ${formatBRL(last.amount)} (ajuste de centavos)` : undefined}
        />
      </View>

      <Card>
        <SectionTitle>Taxa equivalente</SectionTitle>
        {rateLines.map((l) => (
          <SummaryLine key={l.label} label={l.label} value={l.value} />
        ))}
        {input.mode === 'total' && sim.profit < 0 ? (
          <Notice tone="info">O total a receber é menor que o valor emprestado: a taxa equivalente é negativa.</Notice>
        ) : null}
        {monthlyNote ? <Muted>Conversão para mês considera 30 dias (quinzena = 15 dias, semana = 7 dias).</Muted> : null}
        {sim.usuryWarning ? <UsuryNotice monthly={sim.referenceMonthlyRate} /> : null}
      </Card>

      <Card>
        <SectionTitle>Parcelas</SectionTitle>
        <ScheduleTable
          showSplit={false}
          rows={sim.rows.map((r) => ({ key: String(r.number), number: r.number, dueDate: r.dueDate, amount: r.amount }))}
        />
      </Card>

      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Voltar e ajustar" variant="secondary" onPress={onBack} disabled={busy} />
        <Button title="Confirmar e salvar" onPress={onConfirm} loading={busy} />
      </View>
    </Screen>
  );
}
