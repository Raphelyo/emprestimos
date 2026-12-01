import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Button, Card, Empty, ErrorText, Field, ListItem, Loading, Screen, Title } from '@/components/ui';
import { fetchPeople, useLoad } from '@/lib/data';

export default function Pessoas() {
  const { data, loading, error, reload } = useLoad(fetchPeople);
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return (data ?? []).filter(
      (p) =>
        !term ||
        p.name.toLowerCase().includes(term) ||
        (digits.length >= 3 && (p.phone ?? '').replace(/\D/g, '').includes(digits)) ||
        (digits.length >= 3 && (p.document ?? '').replace(/\D/g, '').includes(digits)),
    );
  }, [data, q]);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title right={<Button title="+ Nova pessoa" small onPress={() => router.push('/pessoas/editar')} />}>Pessoas</Title>
      <Field label="Buscar" value={q} onChangeText={setQ} placeholder="Nome, telefone ou CPF" />
      <ErrorText>{error}</ErrorText>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty text={q ? 'Nenhuma pessoa encontrada.' : 'Nenhuma pessoa cadastrada ainda. Toque em "+ Nova pessoa".'} />
        ) : (
          filtered.map((p) => (
            <ListItem
              key={p.id}
              title={p.name}
              subtitle={[p.phone, p.document].filter(Boolean).join(' · ') || 'Sem telefone'}
              onPress={() => router.push(`/pessoas/${p.id}`)}
            />
          ))
        )}
      </Card>
    </Screen>
  );
}
