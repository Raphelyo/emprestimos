import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, Text, View } from 'react-native';

import { fetchMessageTemplate, logWhatsappMessage } from '@/lib/data';
import { installmentOpen, type InstallmentWithLoan } from '@/lib/types';
import { fillTemplate, normalizeBRPhone, whatsappLink } from '@/lib/whatsapp';
import { Button, colors, ErrorText, Field, Muted, Notice } from './ui';

export interface ChargeTarget {
  personId: string | null;
  personName: string;
  phone: string | null;
  loanId: string | null;
  installmentId: string | null;
  amount: number;
  dueDate: string;
  parcela?: string;
}

/** "Cobrar no WhatsApp": abre o WhatsApp com uma mensagem editável e registra o envio. */
export function ChargeModal({ target, onClose }: { target: ChargeTarget | null; onClose: () => void }) {
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setError(null);
    setPhone(target.phone ?? '');
    fetchMessageTemplate().then((tpl) =>
      setMessage(
        fillTemplate(tpl, {
          nome: target.personName,
          valor: target.amount,
          vencimento: target.dueDate,
          parcela: target.parcela,
        }),
      ),
    );
  }, [target]);

  const send = async () => {
    if (!target) return;
    const link = whatsappLink(phone, message);
    if (!link) {
      setError('Telefone inválido. Use DDD + número, ex.: (11) 98765-4321.');
      return;
    }
    setBusy(true);
    try {
      await logWhatsappMessage({
        person_id: target.personId,
        loan_id: target.loanId,
        installment_id: target.installmentId,
        phone: normalizeBRPhone(phone),
        message,
      });
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(link, '_blank', 'noopener');
      } else {
        await Linking.openURL(link);
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={!!target} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(10,20,35,0.45)', justifyContent: 'center', padding: 16 }}>
        <View
          style={{
            backgroundColor: '#fff',
            borderRadius: 14,
            padding: 18,
            width: '100%',
            maxWidth: 520,
            alignSelf: 'center',
            maxHeight: '90%',
          }}
        >
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text }}>Cobrar no WhatsApp</Text>
            <Muted>Revise a mensagem antes de enviar. O WhatsApp será aberto com o texto pronto; você confirma o envio lá.</Muted>
            <Field label="Telefone (WhatsApp)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <Field label="Mensagem" value={message} onChangeText={setMessage} multiline numberOfLines={6} />
            <Notice tone="info">
              Mantenha um tom educado. Cobranças vexatórias, ameaças ou contato excessivo são proibidos pelo Código de Defesa do
              Consumidor (art. 42).
            </Notice>
            <ErrorText>{error}</ErrorText>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button title="Cancelar" variant="secondary" onPress={onClose} />
              <Button title="Abrir WhatsApp" variant="whatsapp" onPress={send} loading={busy} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function chargeTargetFor(inst: InstallmentWithLoan): ChargeTarget {
  return {
    personId: inst.loans.person_id,
    personName: inst.loans.people?.name ?? '',
    phone: inst.loans.people?.phone ?? null,
    loanId: inst.loan_id,
    installmentId: inst.id,
    amount: installmentOpen(inst),
    dueDate: inst.due_date,
    parcela: `${inst.number}/${inst.loans.installments_count}`,
  };
}
