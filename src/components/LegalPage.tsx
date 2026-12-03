import { router } from 'expo-router';
import { Text } from 'react-native';

import { Button, Card, useTheme, Notice, Screen, Title } from './ui';

export interface LegalSection {
  title: string;
  body: string;
}

export function LegalPage({ title, sections }: { title: string; sections: LegalSection[] }) {
  const { c: colors } = useTheme();
  return (
    <Screen maxWidth={820}>
      <Button
        title="← Voltar"
        variant="ghost"
        small
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={{ alignSelf: 'flex-start' }}
      />
      <Title>{title}</Title>
      <Notice tone="warning">
        Modelo de referência. Antes de vender o sistema, revise este texto com um advogado e preencha os dados da sua empresa (nome,
        CNPJ, e-mail de contato).
      </Notice>
      <Card>
        {sections.map((s) => (
          <Text key={s.title} style={{ color: colors.text, lineHeight: 22 }}>
            <Text style={{ fontFamily: 'Sora_700Bold' }}>{s.title + '\n'}</Text>
            {s.body}
          </Text>
        ))}
      </Card>
    </Screen>
  );
}
