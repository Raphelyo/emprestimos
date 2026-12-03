import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatBRL, formatDate } from '@/lib/format';
import { colors } from './ui';

export interface ScheduleTableRow {
  key: string;
  number: number;
  dueDate: string;
  amount: number;
  interestPart?: number;
  principalPart?: number;
  paid?: number;
  statusLabel?: string;
  statusColor?: string;
}

export function ScheduleTable({ rows, showPaid }: { rows: ScheduleTableRow[]; showPaid?: boolean }) {
  return (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ minWidth: showPaid ? 560 : 480, flex: 1 }}>
        <View style={[s.row, s.head]}>
          <Text style={[s.cell, s.n, s.headText]}>Nº</Text>
          <Text style={[s.cell, s.headText]}>Vencimento</Text>
          <Text style={[s.cell, s.headText, s.right]}>Parcela</Text>
          <Text style={[s.cell, s.headText, s.right]}>Juros</Text>
          <Text style={[s.cell, s.headText, s.right]}>Amortização</Text>
          {showPaid && <Text style={[s.cell, s.headText, s.right]}>Pago</Text>}
          {showPaid && <Text style={[s.cell, s.headText]}>Situação</Text>}
        </View>
        {rows.map((r) => (
          <View key={r.key} style={s.row}>
            <Text style={[s.cell, s.n]}>{r.number}</Text>
            <Text style={s.cell}>{formatDate(r.dueDate)}</Text>
            <Text style={[s.cell, s.right, { fontWeight: '600' }]}>{formatBRL(r.amount)}</Text>
            <Text style={[s.cell, s.right]}>{formatBRL(r.interestPart ?? 0)}</Text>
            <Text style={[s.cell, s.right]}>{formatBRL(r.principalPart ?? 0)}</Text>
            {showPaid && <Text style={[s.cell, s.right]}>{formatBRL(r.paid ?? 0)}</Text>}
            {showPaid && <Text style={[s.cell, { color: r.statusColor ?? colors.text, fontWeight: '600' }]}>{r.statusLabel}</Text>}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#EEF1F5', paddingVertical: 8 },
  head: { backgroundColor: '#F7F9FC' },
  headText: { fontWeight: '700', color: colors.muted, fontSize: 13 },
  cell: { flex: 1, paddingHorizontal: 6, fontSize: 14, color: colors.text },
  n: { flex: 0, width: 40 },
  right: { textAlign: 'right' },
});
