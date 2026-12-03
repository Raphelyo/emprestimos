import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DateField, PhoneField } from '@/components/fields';
import { TempPasswordCard, type TempPasswordInfo } from '@/components/TempPasswordCard';
import { Button, Card, Chips, ErrorText, Field, FormRow, Muted, Screen, Title } from '@/components/ui';
import { PLAN_OPTIONS } from '@/lib/admin';
import { addDaysISO, formatDate, parseDateBR, todayISO } from '@/lib/format';
import { callFunction, translateError } from '@/lib/supabase';

export default function NovoCliente() {
  const [orgName, setOrgName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [plan, setPlan] = useState('mensal');
  const [until, setUntil] = useState(formatDate(addDaysISO(todayISO(), 30)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ orgId: string; info: TempPasswordInfo } | null>(null);

  const save = async () => {
    setError(null);
    if (!orgName.trim() || !ownerName.trim() || !email.trim()) return setError('Preencha empresa, responsável e e-mail.');
    const untilIso = until.trim() ? parseDateBR(until) : null;
    if (until.trim() && !untilIso) return setError('Data de validade inválida.');
    setBusy(true);
    try {
      const res = await callFunction<{ organization_id: string; email: string; temp_password: string }>('admin-create-client', {
        organization_name: orgName.trim(),
        owner_name: ownerName.trim(),
        owner_email: email.trim(),
        owner_phone: phone.trim(),
        plan,
        access_until: untilIso,
      });
      setCreated({
        orgId: res.organization_id,
        info: { name: ownerName.trim(), email: res.email, password: res.temp_password, phone: phone.trim() || null },
      });
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <Screen maxWidth={800}>
        <Title>Cliente criado</Title>
        <TempPasswordCard info={created.info} closeLabel="Abrir o cadastro do cliente" onClose={() => router.replace(`/admin/${created.orgId}`)} />
      </Screen>
    );
  }

  return (
    <Screen maxWidth={800}>
      <Title>Novo cliente</Title>
      <Card>
        <Field label="Nome da empresa / cliente *" value={orgName} onChangeText={setOrgName} />
        <FormRow>
          <Field label="Nome do responsável *" value={ownerName} onChangeText={setOwnerName} />
          <PhoneField label="Telefone" value={phone} onChange={setPhone} />
        </FormRow>
        <Field label="E-mail do responsável *" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Chips label="Plano" value={plan} onChange={setPlan} options={PLAN_OPTIONS} />
        <DateField label="Acesso válido até" value={until} onChange={setUntil} hint="Deixe em branco para acesso sem data de expiração." />
        <Muted>
          Será gerada uma senha temporária para você enviar ao cliente pelo WhatsApp. No primeiro acesso ele cria a própria senha.
        </Muted>
        <ErrorText>{error}</ErrorText>
        <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
          <Button title="Cancelar" variant="secondary" onPress={() => router.replace('/admin')} />
          <Button title="Criar cliente" onPress={save} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}
