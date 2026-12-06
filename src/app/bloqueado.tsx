import { Redirect } from 'expo-router';
import * as Linking from 'expo-linking';
import { Text, View } from 'react-native';

import { Button, Card, useTheme, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { normalizeBRPhone } from '@/lib/whatsapp';

export default function Bloqueado() {
  const { c: colors } = useTheme();
  const { access, blockedReason, refresh, signOut, organization } = useAuth();
  const support = normalizeBRPhone(process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP);

  if (access === 'loading') return <Loading />;
  if (access === 'signed_out') return <Redirect href="/login" />;
  if (access !== 'blocked') return <Redirect href="/" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 16 }}>
      <Card style={{ maxWidth: 460, width: '100%', alignSelf: 'center', alignItems: 'stretch' }}>
        <Text style={{ fontSize: 40, textAlign: 'center' }}>🔒</Text>
        <Text style={{ fontSize: 22, fontFamily: 'Sora_700Bold', textAlign: 'center', color: colors.text }}>
          Acesso bloqueado — fale com o suporte
        </Text>
        {organization ? <Text style={{ textAlign: 'center', color: colors.muted }}>{organization.name}</Text> : null}
        {blockedReason ? <Text style={{ textAlign: 'center', color: colors.muted }}>{blockedReason}</Text> : null}
        {support ? (
          <Button
            title="Falar com o suporte no WhatsApp"
            variant="whatsapp"
            onPress={() =>
              Linking.openURL(
                `https://wa.me/${support}?text=${encodeURIComponent('Olá! Meu acesso ao sistema de empréstimos está bloqueado.')}`,
              )
            }
          />
        ) : null}
        <Button title="Tentar novamente" variant="secondary" onPress={refresh} />
        <Button title="Sair" variant="ghost" onPress={signOut} />
      </Card>
    </View>
  );
}
