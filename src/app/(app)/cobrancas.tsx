import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Switch, TextInput, View } from 'react-native';

import { ChargeModal, chargeTargetFor, type ChargeTarget } from '@/components/ChargeModal';
import { Table } from '@/components/ScheduleTable';
import {
  Button,
  Card,
  Divider,
  Empty,
  ErrorText,
  Field,
  fonts,
  FormRow,
  inputStyle,
  Loading,
  Muted,
  Notice,
  Pill,
  Screen,
  SectionTitle,
  T,
  tabular,
  Title,
  useTheme,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  fetchChargeSettings,
  fetchMessageLog,
  fetchOpenInstallments,
  remainingByLoan,
  saveChargeSettings,
  useLoad,
  type ChargeSettings,
} from '@/lib/data';
import { addDaysISO, formatBRL, formatDate, formatDateTime, todayISO } from '@/lib/format';
import { buildChargeQueue, CHARGE_KIND_LABEL, remainingOf, type QueueItem } from '@/lib/loans';
import { translateError } from '@/lib/supabase';
import type { ChargeKind, InstallmentWithLoan } from '@/lib/types';
import { DEFAULT_OVERDUE_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, fillTemplate, TEMPLATE_VARIABLES } from '@/lib/whatsapp';

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function localDate(ts: string): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function load() {
  const [open, settings, log] = await Promise.all([fetchOpenInstallments(), fetchChargeSettings(), fetchMessageLog()]);
  return { open, settings, log };
}

const kindTone = (k: ChargeKind | null) => (k === 'atraso' ? 'danger' : k === 'vencimento' ? 'gold' : 'success');

export default function Cobrancas() {
  const { c } = useTheme();
  const { data, loading, error, reload } = useLoad(load);
  const [charge, setCharge] = useState<ChargeTarget | null>(null);

  const view = useMemo(() => {
    if (!data) return null;
    const today = todayISO();
    const sent = data.log.map((l) => ({ installment_id: l.installment_id, kind: l.kind, date: localDate(l.created_at) }));
    const queue = buildChargeQueue(data.open, sent, data.settings.rules, today, 7);
    const days = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i));
    const byDay = days.map((d) => ({ date: d, items: queue.filter((q) => q.date === d) }));
    return { today, byDay, remaining: remainingByLoan(data.open) };
  }, [data]);

  const send = (q: QueueItem<InstallmentWithLoan>) => setCharge(chargeTargetFor(q.installment, view?.remaining.get(q.installment.loan_id), q.kind));

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title subtitle="Lembretes e cobranças pelo WhatsApp">Cobranças</Title>

      <Notice tone="info" title="API do WhatsApp: modo manual">
        O botão &quot;Enviar&quot; abre o WhatsApp com a mensagem pronta e você confirma o envio. O envio automático exige a API oficial do WhatsApp
        Business (Meta), que é paga e precisa rodar num servidor — por isso fica desligado.
      </Notice>

      <ErrorText>{error}</ErrorText>
      {!data || !view ? (
        loading ? <Loading /> : null
      ) : (
        <>
          <Card>
            <SectionTitle>Fila de envios</SectionTitle>
            {view.byDay.map(({ date, items }, idx) => {
              const [y, m, d] = date.split('-').map(Number);
              const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
              return (
                <View key={date} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: idx ? 8 : 0 }}>
                    <T variant="h3" color={idx === 0 ? c.accent : undefined}>
                      {idx === 0 ? 'Hoje' : idx === 1 ? 'Amanhã' : wd[0].toUpperCase() + wd.slice(1)}
                    </T>
                    <T variant="small" style={tabular}>
                      {formatDate(date)} · {items.length === 0 ? 'nada' : items.length === 1 ? '1 envio' : `${items.length} envios`}
                    </T>
                  </View>
                  {items.map((q) => (
                    <View
                      key={`${q.kind}-${q.installment.id}-${q.date}`}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, flexWrap: 'wrap' }}
                    >
                      <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                          <T style={{ fontFamily: fonts.textSemi }} numberOfLines={1}>
                            {q.installment.loans.people?.name ?? '—'}
                          </T>
                          <Pill label={CHARGE_KIND_LABEL[q.kind]} tone={kindTone(q.kind)} />
                        </View>
                        <T variant="muted">
                          Parcela {q.installment.number}/{q.installment.loans.installments_count} · vence {formatDate(q.installment.due_date)}
                          {q.installment.loans.people?.phone ? '' : ' · sem WhatsApp'}
                        </T>
                      </View>
                      <T style={[tabular, { fontFamily: fonts.monoBold }]}>{formatBRL(remainingOf(q.installment))}</T>
                      <Button title="Enviar" variant="whatsapp" small onPress={() => send(q)} />
                    </View>
                  ))}
                </View>
              );
            })}
            <Muted>Parcela atrasada que nunca foi cobrada aparece hoje. Depois de enviar, ela volta a aparecer conforme as regras.</Muted>
          </Card>

          <RulesCard initial={data.settings} onSaved={reload} />

          <Card>
            <SectionTitle>Histórico de envios</SectionTitle>
            {data.log.length === 0 ? (
              <Empty text="Nenhum envio ainda." />
            ) : (
              <Table
                columns={[
                  { label: 'Data', flex: 1, minWidth: 110 },
                  { label: 'Cliente', flex: 1.2, minWidth: 90 },
                  { label: 'Tipo', flex: 0.8, minWidth: 80 },
                  { label: 'Mensagem', flex: 2.5 },
                ]}
                rows={data.log.slice(0, 100).map((l) => ({
                  key: l.id,
                  cells: [
                    formatDateTime(l.created_at),
                    <T key="n" numberOfLines={1} style={{ fontSize: 14 }}>
                      {l.people?.name ?? '—'}
                    </T>,
                    <Pill key="k" label={l.kind ? CHARGE_KIND_LABEL[l.kind] : 'Envio'} tone={kindTone(l.kind)} />,
                    <T key="m" variant="muted" numberOfLines={2}>
                      {l.message}
                    </T>,
                  ],
                }))}
              />
            )}
          </Card>
        </>
      )}
      <ChargeModal target={charge} onClose={() => setCharge(null)} onSent={reload} />
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Regras e modelos
// ---------------------------------------------------------------------------

const SAMPLE = { nome: 'Maria Silva', valor: 150, vencimento: todayISO(), parcela: '3/10', restante: 1050 };

function RulesCard({ initial, onSaved }: { initial: ChargeSettings; onSaved: () => void }) {
  const { organization, isOwner } = useAuth();
  const { c } = useTheme();
  const [daysBefore, setDaysBefore] = useState(String(initial.rules.daysBefore));
  const [onDue, setOnDue] = useState(initial.rules.onDueDate);
  const [every, setEvery] = useState(String(initial.rules.overdueEvery));
  const [tplReminder, setTplReminder] = useState(initial.templateReminder);
  const [tplOverdue, setTplOverdue] = useState(initial.templateOverdue);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setDaysBefore(String(initial.rules.daysBefore));
    setOnDue(initial.rules.onDueDate);
    setEvery(String(initial.rules.overdueEvery));
    setTplReminder(initial.templateReminder);
    setTplOverdue(initial.templateOverdue);
  }, [initial]);

  const save = async () => {
    if (!organization) return;
    const d = Number(daysBefore);
    const y = Number(every);
    if (!Number.isInteger(d) || d < 0 || d > 30) return setMsg('Lembrete: de 0 a 30 dias antes (0 = sem lembrete antes).');
    if (!Number.isInteger(y) || y < 1 || y > 60) return setMsg('Atraso: repetir a cada 1 a 60 dias.');
    setBusy(true);
    setMsg(null);
    try {
      await saveChargeSettings(organization.id, {
        rules: { daysBefore: d, onDueDate: onDue, overdueEvery: y },
        templateReminder: tplReminder,
        templateOverdue: tplOverdue,
      });
      setMsg('Regras salvas.');
      onSaved();
    } catch (e) {
      setMsg(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  const num = (v: string) => v.replace(/\D/g, '').slice(0, 2);

  return (
    <Card>
      <SectionTitle>Regras de cobrança</SectionTitle>
      {!isOwner ? <Muted>Somente o dono da empresa pode alterar as regras e as mensagens.</Muted> : null}
      <FormRow basis={180}>
        <Field
          label="Lembrete (dias antes)"
          value={daysBefore}
          onChangeText={(t) => setDaysBefore(num(t))}
          keyboardType="number-pad"
          editable={isOwner}
          hint="0 = sem lembrete antes"
          mono
        />
        <View style={{ gap: 6 }}>
          <T variant="label">No dia do vencimento</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Switch value={onDue} onValueChange={setOnDue} disabled={!isOwner} trackColor={{ true: c.accent, false: c.border }} />
            <T>{onDue ? 'Enviar lembrete' : 'Não enviar'}</T>
          </View>
        </View>
        <Field
          label="Atraso: repetir a cada (dias)"
          value={every}
          onChangeText={(t) => setEvery(num(t))}
          keyboardType="number-pad"
          editable={isOwner}
          mono
        />
      </FormRow>
      <Divider />
      <TemplateEditor
        label="Mensagem de lembrete (antes e no dia)"
        value={tplReminder}
        onChange={setTplReminder}
        defaultValue={DEFAULT_REMINDER_TEMPLATE}
        editable={isOwner}
      />
      <TemplateEditor label="Mensagem de atraso" value={tplOverdue} onChange={setTplOverdue} defaultValue={DEFAULT_OVERDUE_TEMPLATE} editable={isOwner} />
      {msg ? <Muted>{msg}</Muted> : null}
      {isOwner ? <Button title="Salvar regras e mensagens" onPress={save} loading={busy} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

function TemplateEditor({
  label,
  value,
  onChange,
  defaultValue,
  editable,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  defaultValue: string;
  editable: boolean;
}) {
  const { c } = useTheme();
  const sel = useRef({ start: value.length, end: value.length });
  const ref = useRef<ComponentRef<typeof TextInput>>(null);

  const insert = (v: string) => {
    const { start, end } = sel.current;
    const s = Math.min(start, value.length);
    const e = Math.min(end, value.length);
    const next = value.slice(0, s) + v + value.slice(e);
    onChange(next);
    sel.current = { start: s + v.length, end: s + v.length };
    ref.current?.focus();
  };

  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{label}</T>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChange}
        onSelectionChange={(e) => (sel.current = e.nativeEvent.selection)}
        editable={editable}
        multiline
        style={[inputStyle(c), { minHeight: 96, textAlignVertical: 'top' }]}
      />
      {editable ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <T variant="small">Inserir:</T>
          {TEMPLATE_VARIABLES.map((v) => (
            <Pressable
              key={v}
              onPress={() => insert(v)}
              accessibilityRole="button"
              style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.cardAlt }}
            >
              <T style={[tabular, { fontSize: 12, color: c.accent }]}>{v}</T>
            </Pressable>
          ))}
          <Button title="Restaurar padrão" variant="ghost" small onPress={() => onChange(defaultValue)} />
        </View>
      ) : null}
      <View style={{ borderRadius: 12, padding: 12, backgroundColor: c.accentSoft, gap: 4 }}>
        <T variant="small" style={{ fontFamily: fonts.textSemi, color: c.accent }}>
          Prévia
        </T>
        <T style={{ fontSize: 14 }}>{fillTemplate(value || defaultValue, SAMPLE)}</T>
      </View>
    </View>
  );
}
