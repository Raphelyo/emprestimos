import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { fetchChargeSettings, logWhatsappMessage } from '@/lib/data';
import { todayISO } from '@/lib/format';
import { CHARGE_KIND_LABEL, remainingOf } from '@/lib/loans';
import { translateError } from '@/lib/supabase';
import type { ChargeKind, InstallmentWithLoan } from '@/lib/types';
import { fillTemplate, normalizeBRPhone, whatsappLink } from '@/lib/whatsapp';
import { Button, ErrorText, Field, Muted, Notice, Sheet } from './ui';

export interface ChargeTarget {
  personId: string | null;
  personName: string;
  phone: string | null;
  loanId: string | null;
  installmentId: string | null;
  /** Valor em aberto da parcela. */
  amount: number;
  dueDate: string;
  parcela?: string;
  /** Quanto falta do empréstimo inteiro. */
  restante?: number;
  /** Se não informado: atraso quando vencida, senão lembrete. */
  kind?: ChargeKind;
}

export function chargeTargetFor(inst: InstallmentWithLoan, restante?: number, kind?: ChargeKind): ChargeTarget {
  return {
    personId: inst.loans.person_id,
    personName: inst.loans.people?.name ?? '',
    phone: inst.loans.people?.phone ?? null,
    loanId: inst.loan_id,
    installmentId: inst.id,
    amount: remainingOf(inst),
    dueDate: inst.due_date,
    parcela: `${inst.number}/${inst.loans.installments_count}`,
    restante,
    kind,
  };
}

/** "Cobrar/Enviar": abre o WhatsApp (wa.me) com a mensagem editável e registra no histórico. */
export function ChargeModal({ target, onClose, onSent }: { target: ChargeTarget | null; onClose: () => void; onSent?: () => void }) {
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const kind: ChargeKind = target?.kind ?? (target && target.dueDate < todayISO() ? 'atraso' : 'lembrete');

  useEffect(() => {
    if (!target) return;
    setError(null);
    setPhone(target.phone ?? '');
    setMessage('');
    fetchChargeSettings()
      .then((s) => {
        const tpl = kind === 'atraso' ? s.templateOverdue : s.templateReminder;
        setMessage(
          fillTemplate(tpl, {
            nome: target.personName,
            valor: target.amount,
            vencimento: target.dueDate,
            parcela: target.parcela,
            restante: target.restante,
          }),
        );
      })
      .catch((e) => setError(translateError(e)));
  }, [target, kind]);

  const send = async () => {
    if (!target) return;
    const link = whatsappLink(phone, message);
    if (!link) {
      setError('Telefone inválido. Use DDD + número, ex.: (11) 98765-4321.');
      return;
    }
    setBusy(true);
    try {
      // Abre primeiro (navegadores bloqueiam janelas abertas depois de uma espera).
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(link, '_blank', 'noopener');
      else await Linking.openURL(link);
      await logWhatsappMessage({
        person_id: target.personId,
        loan_id: target.loanId,
        installment_id: target.installmentId,
        phone: normalizeBRPhone(phone),
        message,
        kind,
      });
      onSent?.();
      onClose();
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={!!target} onClose={onClose} title={`Enviar pelo WhatsApp · ${CHARGE_KIND_LABEL[kind]}`}>
      <Muted>Revise a mensagem. O WhatsApp abre com o texto pronto e você confirma o envio lá. O envio fica registrado no histórico.</Muted>
      <Field label="WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="(11) 98765-4321" />
      <Field label="Mensagem" value={message} onChangeText={setMessage} multiline numberOfLines={6} />
      <Notice tone="neutral">
        Mantenha um tom educado. Cobrança vexatória, ameaça ou contato excessivo são proibidos (Código de Defesa do Consumidor, art. 42).
      </Notice>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button title="Cancelar" variant="secondary" onPress={onClose} />
        <Button title="Abrir WhatsApp" variant="whatsapp" onPress={send} loading={busy} disabled={!message} />
      </View>
    </Sheet>
  );
}
