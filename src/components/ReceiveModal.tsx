import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { receiveInstallment } from '@/lib/data';
import { formatBRL, formatDate, numberToInput, parseBRL, parseDateBR, todayISO } from '@/lib/format';
import { translateError } from '@/lib/supabase';
import { DateField, MoneyField } from './fields';
import { Button, ErrorText, FormRow, Muted, Sheet } from './ui';

export interface ReceiveTarget {
  installmentId: string;
  personName: string;
  parcela: string;
  dueDate: string;
  /** Restante da parcela. */
  remaining: number;
}

/** Receber uma parcela (total ou parcial). Não aceita valor maior que o restante. */
export function ReceiveModal({ target, onClose, onSaved }: { target: ReceiveTarget | null; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(formatDate(todayISO()));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setAmount(numberToInput(target.remaining));
    setDate(formatDate(todayISO()));
    setError(null);
  }, [target]);

  const save = async () => {
    if (!target) return;
    setError(null);
    const value = Math.round(parseBRL(amount) * 100) / 100;
    const iso = parseDateBR(date);
    if (!(value > 0)) return setError('Informe um valor maior que zero.');
    if (value > target.remaining + 0.001) return setError(`O valor não pode passar do restante da parcela (${formatBRL(target.remaining)}).`);
    if (!iso) return setError('Data inválida.');
    setBusy(true);
    try {
      await receiveInstallment(target.installmentId, value, iso);
      onSaved();
      onClose();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={!!target} onClose={onClose} title="Receber parcela">
      {target ? (
        <Muted>
          {target.personName} · parcela {target.parcela} · vencimento {formatDate(target.dueDate)} · restante {formatBRL(target.remaining)}. Pode
          ser um valor parcial.
        </Muted>
      ) : null}
      <FormRow>
        <MoneyField label="Valor recebido" value={amount} onChange={setAmount} />
        <DateField label="Data" value={date} onChange={setDate} />
      </FormRow>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Cancelar" variant="secondary" onPress={onClose} />
        <Button title="Confirmar recebimento" onPress={save} loading={busy} />
      </View>
    </Sheet>
  );
}
