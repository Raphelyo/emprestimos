import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { colors } from './ui';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Exibir na barra inferior do celular. */
  mobile?: boolean;
  /** Só marca como ativo no endereço exato. */
  exact?: boolean;
}

export const DESKTOP_BREAKPOINT = 900;

export function Shell({ items, children, subtitle }: { items: NavItem[]; children: ReactNode; subtitle?: string }) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { profile, organization, signOut } = useAuth();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const isActive = (it: NavItem) => pathname === it.href || (!it.exact && pathname.startsWith(it.href + '/'));

  if (isDesktop) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
        <View style={styles.sidebar}>
          <Text style={styles.brand}>Empréstimos</Text>
          <Text style={styles.brandSub} numberOfLines={2}>
            {subtitle ?? organization?.name ?? ''}
          </Text>
          <View style={{ gap: 4, marginTop: 24 }}>
            {items.map((it) => {
              const active = isActive(it);
              return (
                <Pressable
                  key={it.href}
                  accessibilityRole="link"
                  onPress={() => router.navigate(it.href as never)}
                  style={(state) => [
                    styles.sideItem,
                    active && styles.sideItemActive,
                    // "hovered" existe apenas no navegador (react-native-web).
                    (state as { hovered?: boolean }).hovered && !active ? { backgroundColor: '#1B2D45' } : null,
                  ]}
                >
                  <Text style={styles.sideIcon}>{it.icon}</Text>
                  <Text style={[styles.sideText, active && { color: '#fff', fontWeight: '700' }]}>{it.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flex: 1 }} />
          <Text style={styles.userText} numberOfLines={1}>
            {profile?.full_name || profile?.email}
          </Text>
          <Pressable onPress={signOut} style={styles.sideItem} accessibilityRole="button">
            <Text style={styles.sideIcon}>⎋</Text>
            <Text style={styles.sideText}>Sair</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  }

  const mobileItems = items.filter((i) => i.mobile !== false).slice(0, 5);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <Text style={styles.topTitle} numberOfLines={1}>
          {subtitle ?? organization?.name ?? 'Empréstimos'}
        </Text>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
        {mobileItems.map((it) => {
          const active = isActive(it);
          return (
            <Pressable
              key={it.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => router.navigate(it.href as never)}
              style={styles.tabItem}
            >
              <Text style={[styles.tabIcon, active && { color: colors.primary }]}>{it.icon}</Text>
              <Text style={[styles.tabText, active && { color: colors.primary, fontWeight: '700' }]} numberOfLines={1}>
                {it.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: { width: 240, backgroundColor: colors.sidebar, paddingHorizontal: 14, paddingVertical: 22 },
  brand: { color: '#fff', fontSize: 20, fontWeight: '800', paddingHorizontal: 10 },
  brandSub: { color: '#9FB0C8', fontSize: 13, paddingHorizontal: 10, marginTop: 4 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 8 },
  sideItemActive: { backgroundColor: colors.primary },
  sideIcon: { color: '#C9D5E6', fontSize: 16, width: 22, textAlign: 'center' },
  sideText: { color: '#C9D5E6', fontSize: 15 },
  userText: { color: '#9FB0C8', fontSize: 13, paddingHorizontal: 10, marginBottom: 4 },
  topBar: { backgroundColor: colors.sidebar, paddingHorizontal: 16, paddingBottom: 12 },
  topTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 },
  tabIcon: { fontSize: 18, color: colors.muted },
  tabText: { fontSize: 11, color: colors.muted },
});
