import type { ReactNode } from 'react';
import { View } from 'react-native';

import { fonts, T, tabular, useTheme } from './ui';

export interface Column {
  label: string;
  /** Largura relativa. */
  flex?: number;
  align?: 'left' | 'right' | 'center';
  minWidth?: number;
}

/** Tabela simples com cabeçalho; números em fonte mono tabular. */
export function Table({ columns, rows }: { columns: Column[]; rows: { key: string; cells: ReactNode[]; muted?: boolean }[] }) {
  const { c } = useTheme();
  const cellStyle = (col: Column) => ({
    flex: col.flex ?? 1,
    minWidth: col.minWidth ?? 0,
    alignItems: (col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start') as 'flex-end' | 'center' | 'flex-start',
    justifyContent: 'center' as const,
  });
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border }}>
        {columns.map((col) => (
          <View key={col.label} style={cellStyle(col)}>
            <T variant="small" style={{ fontFamily: fonts.textSemi, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {col.label}
            </T>
          </View>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.key} style={{ flexDirection: 'row', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, opacity: r.muted ? 0.65 : 1 }}>
          {r.cells.map((cell, i) => (
            <View key={i} style={cellStyle(columns[i])}>
              {typeof cell === 'string' || typeof cell === 'number' ? <T style={[tabular, { fontSize: 14 }]}>{cell}</T> : cell}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
