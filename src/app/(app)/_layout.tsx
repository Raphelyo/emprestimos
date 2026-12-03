import { Redirect, Slot } from 'expo-router';
import { View } from 'react-native';

import { Shell, type NavItem } from '@/components/Shell';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

const ITEMS: NavItem[] = [
  { href: '/painel', label: 'Painel', icon: '◧' },
  { href: '/pessoas', label: 'Pessoas', icon: '☺' },
  { href: '/emprestimos', label: 'Empréstimos', icon: '$' },
  { href: '/relatorios', label: 'Relatórios', icon: '▤' },
  { href: '/lembretes', label: 'Lembretes', icon: '⏰', mobile: false },
  { href: '/configuracoes', label: 'Ajustes', icon: '⚙' },
];

export default function AppLayout() {
  const { access } = useAuth();
  if (access === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading />
      </View>
    );
  }
  if (access === 'signed_out') return <Redirect href="/login" />;
  if (access === 'super_admin') return <Redirect href="/admin" />;
  if (access === 'blocked') return <Redirect href="/bloqueado" />;

  return (
    <Shell items={ITEMS}>
      <Slot />
    </Shell>
  );
}
