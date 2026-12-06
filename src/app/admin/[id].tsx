import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { DateField } from '@/components/fields';
import { TempPasswordCard, type TempPasswordInfo } from '@/components/TempPasswordCard';
import {
  Badge,
  Button,
  Card,
  Chips,
  confirmAsync,
  Empty,
  ErrorText,
  Field,
  ListItem,
  Loading,
  Muted,
  Screen,
  SectionTitle,
  Title,
} from '@/components/ui';
import { clientState, fetchAdminClients, PLAN_OPTIONS, type AdminClient } from '@/lib/admin';
import { useLoad } from '@/lib/data';
import { addDaysISO, formatDate, formatDateTime, parseDateBR, todayISO } from '@/lib/format';
import { addMonths as addMonthsISO } from '@/lib/loanMath';
import { callFunction, supabase, translateError } from '@/lib/supabase';

interface AuditRow {
  id: number;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

const ACTION_LABEL: Record<string, string> = {
  create_client: 'Cliente criado',
  block: 'Bloqueado',
  unblock: 'Desbloqueado',
  update: 'Dados alterados',
  reset_password: 'Nova senha temporária gerada',
};

async function load(id: string) {
  const [clients, audit] = await Promise.all([
    fetchAdminClients(),
    supabase.from('admin_audit').select('id, action, details, created_at').eq('organization_id', id).order('created_at', { ascending: false }).limit(50),
  ]);
  if (audit.error) throw new Error(audit.error.message);
  return { client: clients.find((c) => c.id === id) ?? null, audit: (audit.data ?? []) as AuditRow[] };
}

export default function AdminCliente() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error, reload } = useLoad(() => load(id), [id]);

  if (loading && !data) return <Loading />;
  if (!data?.client)
    return (
      <Screen>
        <ErrorText>{error ?? 'Cliente não encontrado.'}</ErrorText>
      </Screen>
    );

  return <ClientEditor client={data.client} audit={data.audit} reload={reload} />;
}

function ClientEditor({ client, audit, reload }: { client: AdminClient; audit: AuditRow[]; reload: () => void }) {
  const [plan, setPlan] = useState(client.plan);
  const [until, setUntil] = useState(client.access_until ? formatDate(client.access_until) : '');
  const [notes, setNotes] = useState(client.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetInfo, setResetInfo] = useState<TempPasswordInfo | null>(null);

  useEffect(() => {
    setPlan(client.plan);
    setUntil(client.access_until ? formatDate(client.access_until) : '');
    setNotes(client.notes ?? '');
  }, [client]);

  const st = clientState(client);

  const update = async (status: 'active' | 'blocked', untilText = until) => {
    setError(null);
    setMsg(null);
    const iso = untilText.trim() ? parseDateBR(untilText) : null;
    if (untilText.trim() && !iso) return setError('Data inválida.');
    setBusy(true);
    const { error: err } = await supabase.rpc('admin_update_client', {
      p_org_id: client.id,
      p_status: status,
      p_plan: plan,
      p_access_until: iso,
      p_notes: notes.trim() || null,
    });
    setBusy(false);
    if (err) return setError(translateError(err));
    setMsg('Salvo.');
    reload();
  };

  const toggleBlock = async () => {
    const block = client.status === 'active';
    const ok = await confirmAsync(
      block ? 'Bloquear cliente' : 'Desbloquear cliente',
      block ? `Bloquear o acesso de ${client.name}? Todos os usuários da empresa perdem o acesso imediatamente.` : `Liberar o acesso de ${client.name}?`,
      block ? 'Bloquear' : 'Desbloquear',
    );
    if (ok) update(block ? 'blocked' : 'active');
  };

  const resetPassword = async () => {
    const ok = await confirmAsync(
      'Gerar nova senha',
      `Gerar uma nova senha temporária para ${client.owner_name ?? client.owner_email ?? 'o responsável'}? A senha atual deixa de funcionar.`,
      'Gerar nova senha',
    );
    if (!ok) return;
    setError(null);
    setResetBusy(true);
    try {
      const res = await callFunction<{ email: string; full_name: string | null; phone: string | null; temp_password: string }>(
        'reset-user-password',
        { organization_id: client.id },
      );
      setResetInfo({ name: res.full_name, email: res.email, password: res.temp_password, phone: res.phone });
      reload();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setResetBusy(false);
    }
  };

  const extend = (months: number) => {
    const today = todayISO();
    const current = parseDateBR(until);
    const base = current && current > today ? current : today;
    const next = formatDate(addMonthsISO(base, months));
    setUntil(next);
  };

  return (
    <Screen maxWidth={900}>
      <Title right={<Badge label={st.label} tone={st.tone} />}>{client.name}</Title>
      <Card>
        <Text>Responsável: {client.owner_name ?? '—'}</Text>
        <Text>E-mail: {client.owner_email ?? '—'}</Text>
        <Text>Telefone: {client.owner_phone ?? '—'}</Text>
        <Muted>
          Usuários: {client.users_count} · Cliente desde {formatDate(client.created_at.slice(0, 10))} · Último acesso {formatDateTime(client.last_seen_at)}
        </Muted>
        {client.owner_email && !resetInfo ? (
          <Button
            title="Gerar nova senha temporária"
            variant="secondary"
            small
            onPress={resetPassword}
            loading={resetBusy}
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </Card>
      {resetInfo ? <TempPasswordCard info={resetInfo} onClose={() => setResetInfo(null)} /> : null}

      <Card>
        <SectionTitle>Acesso</SectionTitle>
        <Chips label="Plano" value={plan} onChange={setPlan} options={PLAN_OPTIONS.some((p) => p.value === plan) ? PLAN_OPTIONS : [...PLAN_OPTIONS, { value: plan, label: plan }]} />
        <DateField label="Acesso válido até" value={until} onChange={setUntil} hint="Em branco = sem expiração" />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="+1 mês" variant="secondary" small onPress={() => extend(1)} />
          <Button title="+3 meses" variant="secondary" small onPress={() => extend(3)} />
          <Button title="+12 meses" variant="secondary" small onPress={() => extend(12)} />
          <Button title="7 dias de teste" variant="secondary" small onPress={() => setUntil(formatDate(addDaysISO(todayISO(), 7)))} />
          <Button title="Sem data" variant="ghost" small onPress={() => setUntil('')} />
        </View>
        <Field label="Anotações internas" value={notes} onChangeText={setNotes} multiline hint="Visível só para você." />
        <ErrorText>{error}</ErrorText>
        {msg ? <Muted>{msg}</Muted> : null}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button title="Salvar" onPress={() => update(client.status)} loading={busy} />
          <Button
            title={client.status === 'active' ? 'Bloquear acesso' : 'Desbloquear acesso'}
            variant={client.status === 'active' ? 'danger' : 'secondary'}
            onPress={toggleBlock}
            disabled={busy}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle>Histórico (auditoria)</SectionTitle>
        {audit.length === 0 ? (
          <Empty text="Sem registros." />
        ) : (
          audit.map((a) => (
            <ListItem key={a.id} title={`${ACTION_LABEL[a.action] ?? a.action} · ${formatDateTime(a.created_at)}`} subtitle={describe(a.details)} />
          ))
        )}
      </Card>
    </Screen>
  );
}

function describe(details: Record<string, unknown>): string {
  const after = details.after as Record<string, string | null> | undefined;
  const before = details.before as Record<string, string | null> | undefined;
  if (after && before) {
    const parts: string[] = [];
    if (before.status !== after.status) parts.push(`status: ${before.status} → ${after.status}`);
    if (before.plan !== after.plan) parts.push(`plano: ${before.plan} → ${after.plan}`);
    if (before.access_until !== after.access_until)
      parts.push(`validade: ${before.access_until ? formatDate(before.access_until) : 'sem data'} → ${after.access_until ? formatDate(after.access_until) : 'sem data'}`);
    return parts.join(' · ') || 'Sem alterações de acesso';
  }
  return Object.entries(details)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}
