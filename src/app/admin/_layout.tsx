import { Redirect, Slot } from 'expo-router';
import { View } from 'react-native';

import { Shell } from '@/components/Shell';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function AdminLayout() {
  const { access, isSuperAdmin } = useAuth();
  if (access === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading />
      </View>
    );
  }
  if (access === 'signed_out') return <Redirect href="/login" />;
  if (!isSuperAdmin) return <Redirect href="/" />;
  return (
    <Shell>
      <Slot />
    </Shell>
  );
}
