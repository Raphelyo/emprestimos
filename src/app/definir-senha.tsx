import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, colors, ErrorText, Field, Loading, Muted } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase, translateError } from '@/lib/supabase';

/** Tela aberta pelo link do convite ou de "Esqueci minha senha". */
export default function DefinirSenha() {
  const { session, access, refresh } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (access === 'loading') return <Loading />;

  const save = async () => {
    setError(null);
    if (password.length < 8) return setError('A senha deve ter pelo menos 8 caracteres.');
    if (password !== confirm) return setError('As senhas não conferem.');
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(translateError(err));
    await refresh();
    router.replace('/');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.sidebar, justifyContent: 'center', padding: 16 }}>
      <Card style={{ maxWidth: 420, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>Criar senha</Text>
        {!session ? (
          <>
            <Muted>
              O link é inválido ou expirou. Peça um novo convite ao suporte ou use "Esqueci minha senha" na tela de login.
            </Muted>
            <Button title="Ir para o login" onPress={() => router.replace('/login')} />
          </>
        ) : (
          <>
            <Muted>Conta: {session.user.email}</Muted>
            <Field label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
            <Field label="Repita a senha" value={confirm} onChangeText={setConfirm} secureTextEntry onSubmitEditing={save} />
            <ErrorText>{error}</ErrorText>
            <Button title="Salvar senha e entrar" onPress={save} loading={busy} />
          </>
        )}
      </Card>
    </View>
  );
}
