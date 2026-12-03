import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

/** Identidade visual (protótipo aprovado). */
export interface Palette {
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  gold: string;
  goldSoft: string;
  red: string;
  redSoft: string;
  sidebar: string;
  sidebarText: string;
  sidebarMuted: string;
  sidebarActive: string;
  whatsapp: string;
  input: string;
  overlay: string;
}

export const light: Palette = {
  bg: '#f3f5f3',
  card: '#ffffff',
  cardAlt: '#f7f9f7',
  border: '#e2e8e4',
  text: '#13201a',
  muted: '#5f6e67',
  accent: '#0d8a5d',
  accentText: '#ffffff',
  accentSoft: '#e2f3ec',
  gold: '#a87a12',
  goldSoft: '#f7efd9',
  red: '#c2410c',
  redSoft: '#fbe9e1',
  sidebar: '#10211b',
  sidebarText: '#e3ece8',
  sidebarMuted: '#8ea69b',
  sidebarActive: '#1d3a2f',
  whatsapp: '#1f9e57',
  input: '#ffffff',
  overlay: 'rgba(8,20,15,0.5)',
};

export const dark: Palette = {
  bg: '#0c1410',
  card: '#141f1a',
  cardAlt: '#18251f',
  border: '#24352d',
  text: '#e6eee9',
  muted: '#93a69c',
  accent: '#34c38a',
  accentText: '#06140e',
  accentSoft: '#173a2b',
  gold: '#d6a632',
  goldSoft: '#3a3015',
  red: '#f07a45',
  redSoft: '#3d2016',
  sidebar: '#0a1511',
  sidebarText: '#e3ece8',
  sidebarMuted: '#7f978c',
  sidebarActive: '#1a3328',
  whatsapp: '#25b866',
  input: '#101a15',
  overlay: 'rgba(0,0,0,0.6)',
};

/** Famílias carregadas em app/_layout.tsx (Sora, Inter, JetBrains Mono). */
export const fonts = {
  heading: 'Sora_700Bold',
  headingSemi: 'Sora_600SemiBold',
  text: 'Inter_400Regular',
  textMedium: 'Inter_500Medium',
  textSemi: 'Inter_600SemiBold',
  textBold: 'Inter_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
};

/** Números alinhados (colunas de valores). */
export const tabular = { fontFamily: fonts.mono, fontVariant: ['tabular-nums' as const] };

export type ThemeMode = 'light' | 'dark';

interface ThemeValue {
  c: Palette;
  mode: ThemeMode;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeValue>({ c: light, mode: 'light', toggle: () => undefined });
const KEY = 'tema';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [saved, setSaved] = useState<ThemeMode | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => (v === 'light' || v === 'dark' ? setSaved(v) : undefined))
      .catch(() => undefined);
  }, []);

  const mode: ThemeMode = saved ?? (system === 'dark' ? 'dark' : 'light');
  const toggle = useCallback(() => {
    const next: ThemeMode = mode === 'dark' ? 'light' : 'dark';
    setSaved(next);
    AsyncStorage.setItem(KEY, next).catch(() => undefined);
  }, [mode]);

  const value = useMemo(() => ({ c: mode === 'dark' ? dark : light, mode, toggle }), [mode, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}
