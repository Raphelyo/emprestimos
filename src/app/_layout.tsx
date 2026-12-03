import { Redirect, Slot, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/lib/auth';

/** Quem entrou com senha temporária só pode ver a tela "Defina sua nova senha". */
function PasswordGuard() {
  const { mustChangePassword } = useAuth();
  const segments = useSegments();
  const here = segments[0] as string | undefined;
  if (mustChangePassword && here !== 'definir-senha' && here !== 'termos' && here !== 'privacidade') {
    return <Redirect href="/definir-senha" />;
  }
  return <Slot />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <PasswordGuard />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
