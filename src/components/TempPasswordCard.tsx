import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, useTheme, Muted, Notice, SectionTitle } from '@/components/ui';
import { siteUrl } from '@/lib/supabase';
import { normalizeBRPhone } from '@/lib/whatsapp';

export interface TempPasswordInfo {
  name: string | null;
  email: string;
  password: string;
  phone?: string | null;
}

/** Texto pronto para mandar pelo WhatsApp com os dados de acesso. */
export function accessMessage(info: TempPasswordInfo): string {
  const first = (info.name ?? '').trim().split(' ')[0];
  const site = siteUrl();
  return [
    `Olá${first ? `, ${first}` : ''}! Seu acesso ao sistema de empréstimos está pronto.`,
    '',
    site ? `Endereço: ${site}` : null,
    `E-mail: ${info.email}`,
    `Senha temporária: ${info.password}`,
    '',
    'No primeiro acesso o sistema vai pedir para você criar a sua própria senha.',
    site ? 'No iPhone: abra o endereço no Safari → Compartilhar → "Adicionar à Tela de Início".' : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/**
 * Mostra a senha temporária UMA vez (ela não fica salva em lugar nenhum),
 * com botões para copiar e para enviar pelo WhatsApp.
 */
export function TempPasswordCard({ info, onClose, closeLabel = 'Concluir' }: { info: TempPasswordInfo; onClose: () => void; closeLabel?: string }) {
  const { c: colors } = useTheme();
  const [copied, setCopied] = useState<string | null>(null);
  const message = accessMessage(info);
  const phone = normalizeBRPhone(info.phone);

  const copy = async (text: string, what: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(what);
  };

  const sendWhatsApp = () => {
    const base = phone ? `https://wa.me/${phone}` : 'https://wa.me/';
    Linking.openURL(`${base}?text=${encodeURIComponent(message)}`);
  };

  return (
    <Card>
      <SectionTitle>Dados de acesso</SectionTitle>
      <Notice tone="warning">
        Anote ou envie agora: a senha temporária aparece só esta vez. Se perder, gere uma nova pelo botão &quot;Gerar nova senha&quot;.
      </Notice>
      <Muted>E-mail</Muted>
      <Text selectable style={{ fontSize: 16, color: colors.text }}>
        {info.email}
      </Text>
      <Muted>Senha temporária</Muted>
      <Text selectable style={{ fontSize: 24, letterSpacing: 1, color: colors.text, fontFamily: 'JetBrainsMono_700Bold' }}>
        {info.password}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button title="Copiar senha" variant="secondary" small onPress={() => copy(info.password, 'Senha copiada.')} />
        <Button title="Copiar mensagem" variant="secondary" small onPress={() => copy(message, 'Mensagem copiada.')} />
      </View>
      {copied ? <Muted>{copied}</Muted> : null}

      <Muted>Mensagem pronta para o WhatsApp</Muted>
      <View style={{ backgroundColor: colors.bg, borderRadius: 8, padding: 12, borderWidth: 1, borderColor: colors.border }}>
        <Text selectable style={{ color: colors.text, lineHeight: 20 }}>
          {message}
        </Text>
      </View>
      <Button title={phone ? 'Enviar no WhatsApp' : 'Enviar no WhatsApp (escolher contato)'} variant="whatsapp" onPress={sendWhatsApp} />
      <Button title={closeLabel} variant="ghost" onPress={onClose} />
    </Card>
  );
}
