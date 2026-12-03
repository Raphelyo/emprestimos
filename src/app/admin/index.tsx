import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chips, Empty, ErrorText, Field, ListItem, Loading, Screen, StatCard, Title } from '@/components/ui';
import { clientState, fetchAdminClients } from '@/lib/admin';
import { useLoad } from '@/lib/data';
import { formatDate, formatDateTime } from '@/lib/format';

type Filter = 'all' | 'active' | 'blocked' | 'expiring';

export default function AdminClientes() {
  const { data, loading, error, reload } = useLoad(fetchAdminClients);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((c) => {
      if (
        term &&
        !c.name.toLowerCase().includes(term) &&
        !(c.owner_email ?? '').toLowerCase().includes(term) &&
        !(c.owner_name ?? '').toLowerCase().includes(term)
      )
        return false;
      const st = clientState(c).label;
      if (filter === 'active') return st === 'Ativo' || st === 'Vence em breve';
      if (filter === 'blocked') return st === 'Bloqueado' || st === 'Expirado';
      if (filter === 'expiring') return st === 'Vence em breve';
      return true;
    });
  }, [data, q, filter]);

  const counts = useMemo(() => {
    const list = data ?? [];
    return {
      total: list.length,
      active: list.filter((c) => ['Ativo', 'Vence em breve'].includes(clientState(c).label)).length,
      blocked: list.filter((c) => ['Bloqueado', 'Expirado'].includes(clientState(c).label)).length,
    };
  }, [data]);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Title right={<Button title="+ Novo cliente" small onPress={() => router.push('/admin/novo')} />}>Clientes</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <StatCard label="Clientes" value={String(counts.total)} />
        <StatCard label="Ativos" value={String(counts.active)} tone="success" />
        <StatCard label="Bloqueados / expirados" value={String(counts.blocked)} tone="danger" />
      </View>
      <Field label="Buscar" value={q} onChangeText={setQ} placeholder="Empresa, responsável ou e-mail" />
      <Chips<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'active', label: 'Ativos' },
          { value: 'expiring', label: 'Vencendo (7 dias)' },
          { value: 'blocked', label: 'Bloqueados/expirados' },
        ]}
      />
      <ErrorText>{error}</ErrorText>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty text="Nenhum cliente encontrado." />
        ) : (
          filtered.map((c) => {
            const st = clientState(c);
            return (
              <ListItem
                key={c.id}
                title={c.name}
                subtitle={`${c.owner_name ?? '—'} · ${c.owner_email ?? ''}\nPlano ${c.plan} · válido até ${c.access_until ? formatDate(c.access_until) : 'sem data'} · último acesso ${formatDateTime(c.last_seen_at)}`}
                right={<Badge label={st.label} tone={st.tone} />}
                onPress={() => router.push(`/admin/${c.id}`)}
              />
            );
          })
        )}
      </Card>
    </Screen>
  );
}
