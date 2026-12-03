import { Link, Redirect } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';

import { Button, Card, useTheme, ErrorText, Field, Loading, Muted, Notice } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured, supabase, translateError } from '@/lib/supabase';
import { normalizeBRPhone } from '@/lib/whatsapp';

export default function Login() {
  const { c: colors } = useTheme();
  const { access } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (access === 'loading') return <Loading />;
  if (access !== 'signed_out') return <Redirect href="/" />;

  const signIn = async () => {
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError('Informe e-mail e senha.');
      return;
    }
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(translateError(err));
  };

  // Sem e-mail automático (plano gratuito): a nova senha temporária é gerada
  // pelo suporte (dono da empresa → funcionários; administrador → donos).
  const support = normalizeBRPhone(process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP);
  const forgot = () => {
    setError(null);
    setInfo(
      'Peça uma nova senha temporária ao responsável da sua empresa ou ao suporte. Depois de entrar com ela, você cria a sua própria senha.',
    );
    if (support) {
      const text = `Olá! Esqueci minha senha do sistema de empréstimos.${email.trim() ? ` Meu e-mail: ${email.trim()}` : ''}`;
      Linking.openURL(`https://wa.me/${support}?text=${encodeURIComponent(text)}`);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: colors.sidebar, justifyContent: 'center', padding: 16 }}
    >
      <View style={{ maxWidth: 420, width: '100%', alignSelf: 'center', gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800' }}>Empréstimos</Text>
          <Text style={{ color: '#9FB0C8', fontSize: 15 }}>Controle de empréstimos e cobranças</Text>
        </View>
        <Card>
          {!isSupabaseConfigured && (
            <Notice tone="danger">
              O app ainda não foi ligado ao banco de dados. Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY (veja o
              README).
            </Notice>
          )}
          <Field
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="voce@exemplo.com"
          />
          <Field
            label="Senha"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            onSubmitEditing={signIn}
          />
          <ErrorText>{error}</ErrorText>
          {info ? <Notice tone="success">{info}</Notice> : null}
          <Button title="Entrar" onPress={signIn} loading={busy} />
          <Button title="Esqueci minha senha" variant="ghost" onPress={forgot} disabled={busy} />
          <Muted>Não tem acesso? Fale com quem lhe vendeu o sistema para receber seu e-mail e senha temporária.</Muted>
        </Card>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
          <Link href="/termos" style={{ color: '#9FB0C8' }}>
            Termos de Uso
          </Link>
          <Link href="/privacidade" style={{ color: '#9FB0C8' }}>
            Política de Privacidade
          </Link>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
