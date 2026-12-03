import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { PhoneField } from '@/components/fields';
import { TempPasswordCard, type TempPasswordInfo } from '@/components/TempPasswordCard';
import {
  Badge,
  Button,
  Card,
  colors,
  confirmAsync,
  ErrorText,
  Field,
  FormRow,
  ListItem,
  Muted,
  Notice,
  notify,
  Screen,
  SectionTitle,
  Title,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchSettings, useLoad } from '@/lib/data';
import { WHATSAPP_AUTO_ENABLED } from '@/lib/features';
import { formatDate, formatDateTime, todayISO } from '@/lib/format';
import { callFunction, supabase, translateError } from '@/lib/supabase';
import type { Profile } from '@/lib/types';
import { DEFAULT_MESSAGE_TEMPLATE, fillTemplate } from '@/lib/whatsapp';

export default function Configuracoes() {
  const { profile, organization, isOwner, refresh, signOut } = useAuth();

  return (
    <Screen maxWidth={900}>
      <Title>Ajustes</Title>
      <Card>
        <SectionTitle>Empresa</SectionTitle>
        <Text style={{ fontSize: 16, fontWeight: '600' }}>{organization?.name}</Text>
        <Muted>
          Plano: {organization?.plan} · Acesso válido até: {organization?.access_until ? formatDate(organization.access_until) : 'sem data'}
        </Muted>
        <Muted>Seu papel: {isOwner ? 'Dono(a)' : 'Funcionário(a)'}</Muted>
      </Card>

      <ProfileCard profile={profile} onSaved={refresh} />
      {isOwner ? <MessageSettingsCard /> : null}
      {isOwner ? <MembersCard /> : null}

      <Card>
        <SectionTitle>Mais</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button title="Lembretes" variant="secondary" onPress={() => router.push('/lembretes')} />
          <Button title="Termos de Uso" variant="secondary" onPress={() => router.push('/termos')} />
          <Button title="Política de Privacidade" variant="secondary" onPress={() => router.push('/privacidade')} />
          <Button title="Sair" variant="danger" onPress={signOut} />
        </View>
      </Card>
    </Screen>
  );
}

function ProfileCard({ profile, onSaved }: { profile: Profile | null; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('update_my_profile', { p_full_name: name, p_phone: phone });
    setBusy(false);
    if (error) return setMsg(translateError(error));
    setMsg('Dados salvos.');
    onSaved();
  };

  const changePassword = () => router.push('/definir-senha');

  return (
    <Card>
      <SectionTitle>Meus dados</SectionTitle>
      <Muted>E-mail: {profile?.email}</Muted>
      <FormRow>
        <Field label="Nome" value={name} onChangeText={setName} />
        <PhoneField label="Telefone" value={phone} onChange={setPhone} />
      </FormRow>
      {msg ? <Muted>{msg}</Muted> : null}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button title="Salvar" onPress={save} loading={busy} />
        <Button title="Trocar senha" variant="secondary" onPress={changePassword} />
      </View>
    </Card>
  );
}

function MessageSettingsCard() {
  const { organization } = useAuth();
  const { data, loading } = useLoad(fetchSettings);
  const [template, setTemplate] = useState('');
  const [auto, setAuto] = useState(false);
  const [days, setDays] = useState('1');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    setTemplate(data?.message_template?.trim() || DEFAULT_MESSAGE_TEMPLATE);
    setAuto(data?.auto_whatsapp ?? false);
    setDays(String(data?.reminder_days_before ?? 1));
  }, [data, loading]);

  const save = async () => {
    if (!organization) return;
    const d = Number(days);
    if (!Number.isInteger(d) || d < 0 || d > 30) return setMsg('Dias de antecedência: de 0 a 30.');
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from('org_settings').upsert({
      organization_id: organization.id,
      message_template: template.trim() || null,
      auto_whatsapp: auto,
      reminder_days_before: d,
    });
    setBusy(false);
    setMsg(error ? translateError(error) : 'Configurações salvas.');
  };

  return (
    <Card>
      <SectionTitle>Mensagem de cobrança (WhatsApp)</SectionTitle>
      <Muted>
        Use os campos: {'{nome}'} (primeiro nome), {'{nome_completo}'}, {'{valor}'}, {'{vencimento}'} e {'{parcela}'}. A mensagem pode ser
        editada antes de cada envio.
      </Muted>
      <Field label="Modelo" value={template} onChangeText={setTemplate} multiline />
      <Notice tone="info">
        Prévia: {fillTemplate(template || DEFAULT_MESSAGE_TEMPLATE, { nome: 'Maria Silva', valor: 250, vencimento: todayISO(), parcela: '2/6' })}
      </Notice>
      <Button title="Restaurar modelo padrão" variant="ghost" small onPress={() => setTemplate(DEFAULT_MESSAGE_TEMPLATE)} style={{ alignSelf: 'flex-start' }} />

      {WHATSAPP_AUTO_ENABLED ? (
        <>
          <View style={{ height: 1, backgroundColor: colors.border }} />
          <SectionTitle>Envio automático (WhatsApp Business)</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Switch value={auto} onValueChange={setAuto} />
            <Text style={{ flex: 1 }}>Enviar lembrete automático antes do vencimento</Text>
          </View>
          <Field
            label="Dias de antecedência"
            value={days}
            onChangeText={(t) => setDays(t.replace(/\D/g, '').slice(0, 2))}
            keyboardType="number-pad"
            hint="0 = no dia do vencimento"
          />
          <Muted>
            Só funciona depois que o suporte configurar a conta oficial do WhatsApp Business. Até lá, nada é enviado automaticamente — use o botão
            &quot;Cobrar&quot;.
          </Muted>
        </>
      ) : null}
      {msg ? <Muted>{msg}</Muted> : null}
      <Button title="Salvar configurações" onPress={save} loading={busy} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

async function fetchMembers(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, organization_id, role, full_name, email, phone, status, last_seen_at')
    .order('full_name');
  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

function MembersCard() {
  const { profile } = useAuth();
  const { data, reload } = useLoad(fetchMembers);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<TempPasswordInfo | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);

  const invite = async () => {
    setError(null);
    if (!name.trim() || !email.trim()) return setError('Informe nome e e-mail.');
    setBusy(true);
    try {
      const res = await callFunction<{ email: string; temp_password: string }>('invite-member', {
        full_name: name.trim(),
        email: email.trim(),
      });
      setAccess({ name: name.trim(), email: res.email, password: res.temp_password });
      setName('');
      setEmail('');
      reload();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (m: Profile) => {
    const ok = await confirmAsync('Gerar nova senha', `Gerar uma nova senha temporária para ${m.full_name || m.email}? A senha atual deixa de funcionar.`);
    if (!ok) return;
    setResetting(m.user_id);
    try {
      const res = await callFunction<{ email: string; full_name: string | null; phone: string | null; temp_password: string }>(
        'reset-user-password',
        { user_id: m.user_id },
      );
      setAccess({ name: res.full_name, email: res.email, password: res.temp_password, phone: res.phone });
    } catch (e) {
      notify('Erro', translateError(e));
    } finally {
      setResetting(null);
    }
  };

  const toggle = async (m: Profile) => {
    const block = m.status === 'active';
    const ok = await confirmAsync(block ? 'Bloquear funcionário' : 'Desbloquear funcionário', `${block ? 'Bloquear' : 'Desbloquear'} ${m.full_name || m.email}?`);
    if (!ok) return;
    const { error: err } = await supabase.rpc('owner_set_member_status', { p_user_id: m.user_id, p_status: block ? 'blocked' : 'active' });
    if (err) return notify('Erro', translateError(err));
    reload();
  };

  return (
    <Card>
      <SectionTitle>Equipe</SectionTitle>
      {(data ?? []).map((m) => (
        <ListItem
          key={m.user_id}
          title={m.full_name || m.email || '—'}
          subtitle={`${m.role === 'owner' ? 'Dono(a)' : 'Funcionário(a)'} · ${m.email ?? ''} · último acesso ${formatDateTime(m.last_seen_at)}`}
          right={
            m.role === 'member' && m.user_id !== profile?.user_id ? (
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Badge label={m.status === 'active' ? 'Ativo' : 'Bloqueado'} tone={m.status === 'active' ? 'success' : 'danger'} />
                <Button title={m.status === 'active' ? 'Bloquear' : 'Desbloquear'} variant="secondary" small onPress={() => toggle(m)} />
                <Button title="Nova senha" variant="ghost" small onPress={() => resetPassword(m)} loading={resetting === m.user_id} />
              </View>
            ) : undefined
          }
        />
      ))}
      {access ? <TempPasswordCard info={access} onClose={() => setAccess(null)} /> : null}
      <Text style={{ fontWeight: '600', marginTop: 8 }}>Cadastrar funcionário</Text>
      <Muted>Será gerada uma senha temporária para você enviar pelo WhatsApp. No primeiro acesso a pessoa cria a própria senha.</Muted>
      <FormRow>
        <Field label="Nome" value={name} onChangeText={setName} />
        <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      </FormRow>
      <ErrorText>{error}</ErrorText>
      <Button title="Cadastrar e gerar senha" onPress={invite} loading={busy} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
