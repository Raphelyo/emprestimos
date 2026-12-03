import { Children, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { fonts, tabular, useTheme, type Palette } from '@/lib/theme';

export { fonts, tabular, useTheme };

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

type TextVariant = 'body' | 'muted' | 'label' | 'h1' | 'h2' | 'h3' | 'mono' | 'small';

export function T({
  variant = 'body',
  style,
  color,
  ...props
}: TextProps & { variant?: TextVariant; color?: string; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  const base: Record<TextVariant, TextStyle> = {
    body: { fontFamily: fonts.text, fontSize: 15, color: c.text, lineHeight: 21 },
    muted: { fontFamily: fonts.text, fontSize: 13, color: c.muted, lineHeight: 18 },
    small: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
    label: { fontFamily: fonts.textSemi, fontSize: 13, color: c.text },
    h1: { fontFamily: fonts.heading, fontSize: 24, color: c.text },
    h2: { fontFamily: fonts.headingSemi, fontSize: 17, color: c.text },
    h3: { fontFamily: fonts.headingSemi, fontSize: 15, color: c.text },
    mono: { ...tabular, fontSize: 15, color: c.text },
  };
  return <Text {...props} style={[base[variant], color ? { color } : null, style]} />;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <T variant="muted" style={style}>
      {children}
    </T>
  );
}

// ---------------------------------------------------------------------------
// Estrutura
// ---------------------------------------------------------------------------

export function Screen({
  children,
  refreshing,
  onRefresh,
  maxWidth = 1120,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  maxWidth?: number;
}) {
  const { c } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 56 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
    >
      <View style={{ width: '100%', maxWidth, alignSelf: 'center', gap: 16 }}>{children}</View>
    </ScrollView>
  );
}

export function Title({ children, subtitle, right }: { children: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
      <View style={{ flexShrink: 1, gap: 2 }}>
        <T variant="h1" accessibilityRole="header">
          {children}
        </T>
        {subtitle ? <T variant="muted">{subtitle}</T> : null}
      </View>
      {right ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{right}</View> : null}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
      <T variant="h2">{children}</T>
      {right}
    </View>
  );
}

export function cardStyle(c: Palette): ViewStyle {
  return { backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12 };
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[cardStyle(c), style]}>{children}</View>;
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.border }} />;
}

/** Coloca campos lado a lado no computador e um embaixo do outro no celular. */
export function FormRow({ children, basis = 200 }: { children: ReactNode; basis?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {Children.map(children, (child) => (child ? <View style={{ flexGrow: 1, flexBasis: basis, minWidth: 0 }}>{child}</View> : null))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Botões e campos
// ---------------------------------------------------------------------------

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerSolid' | 'ghost' | 'whatsapp';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  small,
  style,
  icon,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: string;
}) {
  const { c } = useTheme();
  const v: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: c.accent, fg: c.accentText, border: c.accent },
    secondary: { bg: c.card, fg: c.text, border: c.border },
    danger: { bg: c.card, fg: c.red, border: c.red + '66' },
    dangerSolid: { bg: c.red, fg: '#fff', border: c.red },
    ghost: { bg: 'transparent', fg: c.accent, border: 'transparent' },
    whatsapp: { bg: c.whatsapp, fg: '#fff', border: c.whatsapp },
  };
  const s = v[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          minHeight: small ? 34 : 44,
          paddingHorizontal: small ? 12 : 18,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 6,
          borderWidth: 1,
          backgroundColor: s.bg,
          borderColor: s.border,
        },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={s.fg} />
      ) : (
        <Text style={{ fontFamily: fonts.textSemi, fontSize: small ? 13 : 15, color: s.fg }}>
          {icon ? `${icon} ` : ''}
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function inputStyle(c: Palette): TextStyle {
  return {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: fonts.text,
    backgroundColor: c.input,
    color: c.text,
    minHeight: 44,
  };
}

export function Field({
  label,
  error,
  hint,
  mono,
  prefix,
  style,
  ...props
}: TextInputProps & { label: string; error?: string | null; hint?: string; mono?: boolean; prefix?: string }) {
  const { c } = useTheme();
  const input = (
    <TextInput
      placeholderTextColor={c.muted + 'aa'}
      {...props}
      style={[
        inputStyle(c),
        mono && tabular,
        props.multiline && { minHeight: 96, textAlignVertical: 'top' },
        !!error && { borderColor: c.red },
        prefix ? { flex: 1, minWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 } : null,
        style,
      ]}
    />
  );
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      {prefix ? (
        <View style={{ flexDirection: 'row' }}>
          <View
            style={{
              borderWidth: 1,
              borderRightWidth: 0,
              borderColor: c.border,
              backgroundColor: c.cardAlt,
              borderTopLeftRadius: 10,
              borderBottomLeftRadius: 10,
              paddingHorizontal: 10,
              justifyContent: 'center',
            }}
          >
            <T variant="muted">{prefix}</T>
          </View>
          {input}
        </View>
      ) : (
        input
      )}
      {error ? (
        <T variant="small" color={c.red}>
          {error}
        </T>
      ) : hint ? (
        <T variant="small">{hint}</T>
      ) : null}
    </View>
  );
}

/** Botões de opção (um selecionado). */
export function Segmented<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(o.value)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? c.accent : c.border,
                backgroundColor: active ? c.accentSoft : c.card,
              }}
            >
              <Text style={{ fontFamily: active ? fonts.textSemi : fonts.text, fontSize: 13, color: active ? c.accent : c.text }}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------

export type Tone = 'neutral' | 'success' | 'danger' | 'gold' | 'info';

export function toneColors(c: Palette, tone: Tone): { bg: string; fg: string } {
  switch (tone) {
    case 'success':
    case 'info':
      return { bg: c.accentSoft, fg: c.accent };
    case 'danger':
      return { bg: c.redSoft, fg: c.red };
    case 'gold':
      return { bg: c.goldSoft, fg: c.gold };
    default:
      return { bg: c.cardAlt, fg: c.muted };
  }
}

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const { c } = useTheme();
  const t = toneColors(c, tone);
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, alignSelf: 'flex-start', backgroundColor: t.bg }}>
      <Text style={{ fontFamily: fonts.textSemi, fontSize: 12, color: t.fg }}>{label}</Text>
    </View>
  );
}
/** Compatibilidade com telas antigas. */
export const Badge = ({ label, tone }: { label: string; tone?: Tone | 'warning' }) => (
  <Pill label={label} tone={tone === 'warning' ? 'gold' : tone} />
);

export function Notice({ children, tone = 'gold', title }: { children: ReactNode; tone?: Tone | 'warning'; title?: string }) {
  const { c } = useTheme();
  const t = toneColors(c, tone === 'warning' ? 'gold' : tone);
  return (
    <View style={{ borderWidth: 1, borderRadius: 12, padding: 12, gap: 4, backgroundColor: t.bg, borderColor: t.fg + '44' }}>
      {title ? <Text style={{ fontFamily: fonts.textSemi, color: t.fg, fontSize: 14 }}>{title}</Text> : null}
      <Text style={{ fontFamily: fonts.text, color: t.fg, fontSize: 13, lineHeight: 19 }}>{children}</Text>
    </View>
  );
}

export function StatCard({
  label,
  value,
  tone = 'neutral',
  sub,
}: {
  label: string;
  value: string;
  tone?: Tone | 'warning';
  sub?: string;
}) {
  const { c } = useTheme();
  const color = tone === 'neutral' ? c.text : toneColors(c, tone === 'warning' ? 'gold' : tone).fg;
  return (
    <View style={[cardStyle(c), { flexGrow: 1, flexBasis: 200, gap: 6 }]}>
      <T variant="small" style={{ textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: fonts.textSemi }}>
        {label}
      </T>
      <Text style={[tabular, { fontFamily: fonts.monoBold, fontSize: 22, color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? <T variant="small">{sub}</T> : null}
    </View>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const { c } = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: c.accent, borderRadius: 3 }} />
    </View>
  );
}

/** Linha "rótulo ........ valor" usada nos resumos. */
export function Fact({ label, value, color, strong }: { label: string; value: string; color?: string; strong?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 4 }}>
      <T variant="muted" style={{ flexShrink: 1 }}>
        {label}
      </T>
      <Text style={[tabular, { fontSize: strong ? 17 : 15, color: color ?? c.text }, strong && { fontFamily: fonts.monoBold }]}>
        {value}
      </Text>
    </View>
  );
}

export function Loading() {
  const { c } = useTheme();
  return (
    <View style={{ padding: 40, alignItems: 'center', backgroundColor: c.bg, flex: 1 }}>
      <ActivityIndicator size="large" color={c.accent} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <T variant="muted" style={{ textAlign: 'center', padding: 20 }}>{text}</T>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  if (!children) return null;
  return (
    <T variant="body" color={c.red} style={{ fontSize: 14 }}>
      {children}
    </T>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border },
        pressed && { backgroundColor: c.cardAlt },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body" style={{ fontFamily: fonts.textSemi }} numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T variant="muted" numberOfLines={2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

/** Janela sobreposta padrão (formulários curtos). */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  maxWidth = 520,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: number;
}) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: 16 }}>
        <View style={[cardStyle(c), { width: '100%', maxWidth, alignSelf: 'center', maxHeight: '92%', padding: 18 }]}>
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            <T variant="h2">{title}</T>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Diálogos
// ---------------------------------------------------------------------------

/** Confirmação que funciona no navegador e no celular. */
export function confirmAsync(title: string, message: string, confirmText = 'Confirmar'): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' ? window.confirm(`${title}\n\n${message}`) : false);
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
}

/** Nome antigo de Segmented. */
export const Chips = Segmented;
