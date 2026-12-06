import { Pressable, View } from 'react-native';

import { formatBRL, formatDate } from '@/lib/format';
import { remainingOf } from '@/lib/loans';
import type { InstallmentWithLoan } from '@/lib/types';
import { Button, fonts, T, tabular, useTheme } from './ui';

function daysBetween(a: string, b: string): number {
  const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((d(b) - d(a)) / 86400000);
}

/** Linha de parcela (Painel): cliente, parcela, vencimento, valor e ações Receber / Cobrar. */
export function InstallmentRow({
  inst,
  today,
  onOpen,
  onReceive,
  onCharge,
}: {
  inst: InstallmentWithLoan;
  today: string;
  onOpen: () => void;
  onReceive: () => void;
  onCharge: () => void;
}) {
  const { c } = useTheme();
  const diff = daysBetween(today, inst.due_date);
  const when =
    diff < 0 ? `${-diff} ${diff === -1 ? 'dia' : 'dias'} de atraso` : diff === 0 ? 'vence hoje' : diff === 1 ? 'vence amanhã' : `em ${diff} dias`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border, flexWrap: 'wrap' }}>
      <Pressable onPress={onOpen} style={{ flex: 1, minWidth: 160, gap: 2 }}>
        <T style={{ fontFamily: fonts.textSemi }} numberOfLines={1}>
          {inst.loans.people?.name ?? '—'}
        </T>
        <T variant="muted">
          Parcela {inst.number}/{inst.loans.installments_count} · {formatDate(inst.due_date)} ·{' '}
          <T variant="muted" color={diff < 0 ? c.red : undefined}>
            {when}
          </T>
        </T>
      </Pressable>
      <T style={[tabular, { fontFamily: fonts.monoBold, color: diff < 0 ? c.red : c.text }]}>{formatBRL(remainingOf(inst))}</T>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Button title="Receber" small onPress={onReceive} />
        <Button title="Cobrar" variant="whatsapp" small onPress={onCharge} />
      </View>
    </View>
  );
}
