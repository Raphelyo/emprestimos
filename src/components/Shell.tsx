import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { fonts, useTheme } from '@/lib/theme';
import { Icon, type IconName } from './Icon';

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Só marca como ativo no endereço exato. */
  exact?: boolean;
}

export const DESKTOP_BREAKPOINT = 900;

/** Menu: Painel, Simular, Empréstimos, Cobranças (+ Clientes para o administrador). */
export function useNavItems(): NavItem[] {
  const { access, isSuperAdmin } = useAuth();
  const items: NavItem[] = [];
  if (access === 'active') {
    items.push(
      { href: '/painel', label: 'Painel', icon: 'painel' },
      { href: '/simular', label: 'Simular', icon: 'simular' },
      { href: '/emprestimos', label: 'Empréstimos', icon: 'emprestimos' },
      { href: '/cobrancas', label: 'Cobranças', icon: 'cobrancas' },
    );
  }
  if (isSuperAdmin) items.push({ href: '/admin', label: 'Clientes', icon: 'clientes' });
  return items;
}

export function Shell({ children }: { children: ReactNode }) {
  const items = useNavItems();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { profile, organization, signOut } = useAuth();
  const { c, mode, toggle } = useTheme();
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  const settingsHref = organization ? '/configuracoes' : '/definir-senha';

  const isActive = (it: { href: string; exact?: boolean }) =>
    pathname === it.href || (!it.exact && pathname.startsWith(it.href + '/'));

  if (isDesktop) {
    const side = (it: { href: string; label: string; icon: IconName; exact?: boolean }, onPress?: () => void) => {
      const active = isActive(it);
      return (
        <Pressable
          key={it.href}
          accessibilityRole="link"
          onPress={onPress ?? (() => router.navigate(it.href as never))}
          style={(state) => [
            { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
            active && { backgroundColor: c.sidebarActive },
            (state as { hovered?: boolean }).hovered && !active ? { backgroundColor: c.sidebarActive + '99' } : null,
          ]}
        >
          <Icon name={it.icon} size={18} color={active ? '#34c38a' : c.sidebarMuted} />
          <Text style={{ fontFamily: active ? fonts.textSemi : fonts.textMedium, fontSize: 14, color: active ? '#fff' : c.sidebarText }}>
            {it.label}
          </Text>
        </Pressable>
      );
    };
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        <View style={{ width: 236, backgroundColor: c.sidebar, paddingHorizontal: 14, paddingVertical: 22 }}>
          <Brand />
          <Text style={{ color: c.sidebarMuted, fontSize: 12, fontFamily: fonts.text, paddingHorizontal: 12, marginTop: 4 }} numberOfLines={2}>
            {organization?.name ?? 'Administrador'}
          </Text>
          <View style={{ gap: 2, marginTop: 24 }}>{items.map((it) => side(it))}</View>
          <View style={{ flex: 1 }} />
          <View style={{ gap: 2 }}>
            {side({ href: '/tema', label: mode === 'dark' ? 'Tema claro' : 'Tema escuro', icon: mode === 'dark' ? 'sol' : 'lua' }, toggle)}
            {side({ href: settingsHref, label: 'Ajustes', icon: 'ajustes' })}
            {side({ href: '/sair', label: 'Sair', icon: 'sair' }, signOut)}
          </View>
          <Text style={{ color: c.sidebarMuted, fontSize: 12, fontFamily: fonts.text, paddingHorizontal: 12, marginTop: 10 }} numberOfLines={1}>
            {profile?.full_name || profile?.email}
          </Text>
        </View>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View
        style={{
          backgroundColor: c.sidebar,
          paddingTop: insets.top + 10,
          paddingBottom: 10,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <View style={{ flex: 1 }}>
          <Brand small />
        </View>
        <TopButton icon={mode === 'dark' ? 'sol' : 'lua'} label="Trocar tema" onPress={toggle} />
        <TopButton icon="ajustes" label="Ajustes" onPress={() => router.navigate(settingsHref as never)} />
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: c.card,
          borderTopWidth: 1,
          borderTopColor: c.border,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 6),
        }}
      >
        {items.map((it) => {
          const active = isActive(it);
          return (
            <Pressable
              key={it.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => router.navigate(it.href as never)}
              style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
            >
              <Icon name={it.icon} size={21} color={active ? c.accent : c.muted} />
              <Text
                style={{ fontSize: 11, fontFamily: active ? fonts.textSemi : fonts.text, color: active ? c.accent : c.muted }}
                numberOfLines={1}
              >
                {it.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Brand({ small }: { small?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: small ? 0 : 12 }}>
      <View style={{ width: small ? 26 : 30, height: small ? 26 : 30, borderRadius: 8, backgroundColor: '#0d8a5d', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontFamily: fonts.heading, fontSize: small ? 14 : 16 }}>R$</Text>
      </View>
      <Text style={{ color: '#fff', fontFamily: fonts.heading, fontSize: small ? 16 : 18 }}>Empréstimos</Text>
    </View>
  );
}

function TopButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{ padding: 6 }}>
      <Icon name={icon} size={20} color="#e3ece8" />
    </Pressable>
  );
}
