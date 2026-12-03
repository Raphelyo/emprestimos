import { Redirect, Slot } from 'expo-router';
import { View } from 'react-native';

import { Shell, type NavItem } from '@/components/Shell';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

const ITEMS: NavItem[] = [
  { href: '/admin', label: 'Clientes', icon: '☰', exact: true },
  { href: '/admin/novo', label: 'Novo cliente', icon: '+' },
  { href: '/definir-senha', label: 'Trocar senha', icon: '⚿' },
];

export default function AdminLayout() {
  const { access } = useAuth();
  if (access === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading />
      </View>
    );
  }
  if (access === 'signed_out') return <Redirect href="/login" />;
  if (access !== 'super_admin') return <Redirect href="/" />;
  return (
    <Shell items={ITEMS} subtitle="Painel do administrador">
      <Slot />
    </Shell>
  );
}
