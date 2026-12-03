import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { PhoneField } from '@/components/fields';
import { Button, Card, ErrorText, Field, FormRow, Loading, Screen, Title } from '@/components/ui';
import { supabase, translateError } from '@/lib/supabase';
import type { Person } from '@/lib/types';

/** Cadastro e edição de pessoa. Sem ?id = nova pessoa. */
export default function EditarPessoa() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [loading, setLoading] = useState(!!id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', document: '', phone: '', email: '', address: '', notes: '' });

  useEffect(() => {
    if (!id) return;
    supabase
      .from('people')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error: err }) => {
        if (err) setError(translateError(err));
        if (data) {
          const p = data as Person;
          setForm({
            name: p.name,
            document: p.document ?? '',
            phone: p.phone ?? '',
            email: p.email ?? '',
            address: p.address ?? '',
            notes: p.notes ?? '',
          });
        }
        setLoading(false);
      });
  }, [id]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setError(null);
    if (!form.name.trim()) return setError('Informe o nome.');
    const digits = form.phone.replace(/\D/g, '');
    if (digits && digits.length < 10) return setError('Telefone incompleto. Use DDD + número.');
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      document: form.document.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      notes: form.notes.trim() || null,
    };
    const res = id
      ? await supabase.from('people').update(payload).eq('id', id).select('id').single()
      : await supabase.from('people').insert(payload).select('id').single();
    setBusy(false);
    if (res.error) return setError(translateError(res.error));
    router.replace(`/pessoas/${res.data.id}`);
  };

  if (loading) return <Loading />;

  return (
    <Screen maxWidth={800}>
      <Title>{id ? 'Editar pessoa' : 'Nova pessoa'}</Title>
      <Card>
        <Field label="Nome completo *" value={form.name} onChangeText={set('name')} />
        <FormRow>
          <PhoneField label="Telefone / WhatsApp" value={form.phone} onChange={set('phone')} />
          <Field label="CPF / CNPJ" value={form.document} onChangeText={set('document')} keyboardType="number-pad" />
        </FormRow>
        <FormRow>
          <Field label="E-mail" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Endereço" value={form.address} onChangeText={set('address')} />
        </FormRow>
        <Field label="Observações" value={form.notes} onChangeText={set('notes')} multiline />
        <ErrorText>{error}</ErrorText>
        <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <Button title="Cancelar" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/pessoas'))} />
          <Button title="Salvar" onPress={save} loading={busy} />
        </View>
      </Card>
    </Screen>
  );
}
