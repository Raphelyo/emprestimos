import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, useTheme, ErrorText, Field, Loading, Muted, Notice } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase, translateError } from '@/lib/supabase';

/**
 * "Defina sua nova senha".
 * - Obrigatória no primeiro acesso com senha temporária (e após o suporte gerar uma nova).
 * - Também usada por quem quer trocar a senha (Ajustes → Trocar senha).
 */
export default function DefinirSenha() {
  const { c: colors } = useTheme();
  const { session, access, mustChangePassword, refresh, signOut } = useAuth();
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
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) return setError(translateError(err));
      const { error: clearErr } = await supabase.rpc('clear_must_change_password');
      if (clearErr) return setError(translateError(clearErr));
      await refresh();
      router.replace('/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.sidebar, justifyContent: 'center', padding: 16 }}>
      <Card style={{ maxWidth: 420, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 22, fontFamily: 'Sora_700Bold', color: colors.text }}>
          {mustChangePassword || !session ? 'Defina sua nova senha' : 'Trocar senha'}
        </Text>
        {!session ? (
          <>
            <Muted>Você não está conectado. Entre com o e-mail e a senha temporária que recebeu.</Muted>
            <Button title="Ir para o login" onPress={() => router.replace('/login')} />
          </>
        ) : (
          <>
            {mustChangePassword ? (
              <Notice tone="info">
                Você entrou com uma senha temporária. Para sua segurança, crie agora a sua própria senha (mínimo 8 caracteres).
              </Notice>
            ) : null}
            <Muted>Conta: {session.user.email}</Muted>
            <Field label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
            <Field label="Repita a nova senha" value={confirm} onChangeText={setConfirm} secureTextEntry onSubmitEditing={save} />
            <ErrorText>{error}</ErrorText>
            <Button title="Salvar senha e continuar" onPress={save} loading={busy} />
            {mustChangePassword ? (
              <Button title="Sair" variant="ghost" onPress={signOut} disabled={busy} />
            ) : (
              <Button title="Voltar" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} disabled={busy} />
            )}
          </>
        )}
      </Card>
    </View>
  );
}
