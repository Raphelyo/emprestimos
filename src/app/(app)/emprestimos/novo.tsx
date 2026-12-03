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
  Title,
} from '@/components/ui';
import { fetchPeople, useLoad } from '@/lib/data';
import { addDaysISO, formatBRL, formatDate, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import { addMonthsISO, buildSchedule, type InterestType, type Schedule, USURY_LIMIT_PERCENT } from '@/lib/interest';
import { supabase, translateError } from '@/lib/supabase';
import type { Direction } from '@/lib/types';

export default function NovoEmprestimo() {
  const { pessoa } = useLocalSearchParams<{ pessoa?: string }>();
  const { data: people } = useLoad(fetchPeople);
  const [personId, setPersonId] = useState<string | null>(pessoa ?? null);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<Direction>('lent');
  const [principal, setPrincipal] = useState('');
  const [interestType, setInterestType] = useState<InterestType>('simple');
  const [rate, setRate] = useState('1');
  const [count, setCount] = useState('1');
  const [startDate, setStartDate] = useState(formatDate(todayISO()));
  const [firstDue, setFirstDue] = useState(formatDate(addMonthsISO(todayISO(), 1)));
  const [notes, setNotes] = useState('');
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

  const preview = useMemo((): { schedule: Schedule | null; problem: string | null } => {
    const p = parseBRL(principal);
    const r = interestType === 'none' ? 0 : parseBRL(rate);
    const n = Number(count);
    const due = parseDateBR(firstDue);
    if (!principal) return { schedule: null, problem: null };
    if (!(p > 0)) return { schedule: null, problem: 'Valor inválido.' };
    if (interestType !== 'none' && !(r >= 0)) return { schedule: null, problem: 'Taxa inválida.' };
    if (!due) return { schedule: null, problem: 'Data do 1º vencimento inválida.' };
    try {
      return {
        schedule: buildSchedule({ principal: p, interestType, monthlyRatePercent: r, installments: n, firstDueDate: due }),
        problem: null,
      };
    } catch (e) {
      return { schedule: null, problem: (e as Error).message };
    }
  }, [principal, interestType, rate, count, firstDue]);

  const save = async () => {
    setError(null);
    if (!personId) return setError('Escolha a pessoa.');
    const start = parseDateBR(startDate);
    if (!start) return setError('Data do empréstimo inválida.');
    const due = parseDateBR(firstDue);
    if (!due) return setError('Data do 1º vencimento inválida.');
    if (due < start) return setError('O 1º vencimento não pode ser antes da data do empréstimo.');
    if (due > addDaysISO(start, 366)) return setError('O 1º vencimento deve ser em até 1 ano após o empréstimo.');
    const { schedule, problem } = preview;
    if (!schedule) return setError(problem ?? 'Preencha o valor do empréstimo.');
    setBusy(true);
    const { data, error: err } = await supabase.rpc('create_loan', {
      p_loan: {
        person_id: personId,
        direction,
        principal: parseBRL(principal),
        interest_type: interestType,
        monthly_rate: interestType === 'none' ? 0 : parseBRL(rate),
        installments_count: schedule.rows.length,
        start_date: start,
        first_due_date: due,
        total_amount: schedule.total,
        notes: notes.trim(),
      },
      p_installments: schedule.rows.map((r) => ({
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

  const rateNum = parseBRL(rate);

  return (
    <Screen maxWidth={900}>
      <Title>Novo empréstimo</Title>
      <Card>
        <SectionTitle>Pessoa</SectionTitle>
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
        <Chips<InterestType>
          label="Juros"
          value={interestType}
          onChange={setInterestType}
          options={[
            { value: 'none', label: 'Sem juros' },
            { value: 'simple', label: 'Simples' },
            { value: 'compound', label: 'Compostos (Tabela Price)' },
          ]}
        />
        {interestType !== 'none' && (
          <Field
            label="Taxa de juros (% ao mês)"
            value={rate}
            onChangeText={(t) => setRate(t.replace(/[^\d.,]/g, ''))}
            keyboardType="decimal-pad"
            hint="Ex.: 1 = 1% ao mês"
          />
        )}
        {interestType !== 'none' && rateNum > USURY_LIMIT_PERCENT && (
          <Notice tone="warning">
            Atenção: taxa acima de 1% ao mês. Para empréstimos entre pessoas (fora de instituições financeiras autorizadas), a Lei da
            Usura (Decreto 22.626/1933) e o Código Civil (art. 591) limitam os juros. Cobrar acima do limite pode ser ilegal e os juros
            excedentes podem ser anulados na Justiça. Consulte um advogado.
          </Notice>
        )}
        <FormRow>
          <DateField label="Data do empréstimo" value={startDate} onChange={setStartDate} />
          <DateField label="1º vencimento *" value={firstDue} onChange={setFirstDue} />
        </FormRow>
        <Field label="Observações" value={notes} onChangeText={setNotes} multiline />
      </Card>

      <Card>
        <SectionTitle>Prévia das parcelas</SectionTitle>
        {preview.problem ? <ErrorText>{preview.problem}</ErrorText> : null}
        {!preview.schedule ? (
          <Muted>Preencha o valor para ver as parcelas.</Muted>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
              <Text>
                Total: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.schedule.total)}</Text>
              </Text>
              <Text>
                Juros: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.schedule.totalInterest)}</Text>
              </Text>
              <Text>
                Parcela: <Text style={{ fontWeight: '700' }}>{formatBRL(preview.schedule.rows[0].amount)}</Text>
              </Text>
            </View>
            <ScheduleTable
              rows={preview.schedule.rows.map((r) => ({
                key: String(r.number),
                number: r.number,
                dueDate: r.dueDate,
                amount: r.amount,
                interestPart: r.interestPart,
                principalPart: r.principalPart,
              }))}
            />
          </>
        )}
      </Card>

      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Cancelar" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/emprestimos'))} />
        <Button title="Salvar empréstimo" onPress={save} loading={busy} />
      </View>
    </Screen>
  );
}
