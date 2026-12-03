import { useCallback, useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import {
  fetchGuarantees,
  formatSize,
  openGuarantee,
  pickDocuments,
  pickPhotos,
  removeGuarantee,
  signedUrls,
  takePhoto,
  uploadGuarantee,
  validatePicked,
  type PickedFile,
} from '@/lib/guarantees';
import { translateError } from '@/lib/supabase';
import type { Guarantee } from '@/lib/types';
import { Icon } from './Icon';
import { Button, confirmAsync, Empty, ErrorText, Field, fonts, Muted, notify, SectionTitle, T, useTheme } from './ui';

/** Garantias do empréstimo: fotos (JPG/PNG/WEBP) e PDFs de até 20 MB, no bucket privado "garantias". */
export function Guarantees({ loanId }: { loanId: string }) {
  const { c } = useTheme();
  const { organization } = useAuth();
  const [items, setItems] = useState<Guarantee[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<PickedFile[]>([]);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchGuarantees(loanId);
      setItems(list);
      const imgs = list.filter((g) => g.mime.startsWith('image/')).map((g) => g.path);
      setUrls(await signedUrls(imgs));
    } catch (e) {
      setError(translateError(e));
    }
  }, [loanId]);

  useEffect(() => {
    load();
  }, [load]);

  const choose = async (fn: () => Promise<PickedFile[]>) => {
    setError(null);
    try {
      const files = await fn();
      const problems = files.map((f) => validatePicked({ name: f.name, mime: f.mime || null, size: f.size })).filter(Boolean);
      if (problems.length) setError(problems.join('\n'));
      setPending((p) => [...p, ...files.filter((f) => !validatePicked({ name: f.name, mime: f.mime || null, size: f.size }))]);
    } catch (e) {
      setError(translateError(e));
    }
  };

  const upload = async () => {
    if (!organization || !pending.length) return;
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    for (const f of pending) {
      try {
        await uploadGuarantee(organization.id, loanId, f, description);
      } catch (e) {
        failed.push(`${f.name}: ${translateError(e)}`);
      }
    }
    setBusy(false);
    setPending([]);
    setDescription('');
    if (failed.length) setError(failed.join('\n'));
    load();
  };

  const remove = async (g: Guarantee) => {
    const ok = await confirmAsync('Remover garantia', `Remover "${g.name}"? O arquivo será apagado.`, 'Remover');
    if (!ok) return;
    try {
      await removeGuarantee(g);
      load();
    } catch (e) {
      notify('Erro', translateError(e));
    }
  };

  const open = (g: Guarantee) => openGuarantee(g).catch((e) => notify('Erro', translateError(e)));

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>Garantias</SectionTitle>
      <Muted>Fotos (JPG, PNG, WEBP) ou PDF de até 20 MB cada. Os arquivos ficam privados: só a sua empresa vê.</Muted>

      {items.length === 0 ? (
        <Empty text="Nenhuma garantia anexada." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {items.map((g) => {
            const isPdf = g.mime === 'application/pdf';
            return (
              <View key={g.id} style={{ width: 150, gap: 6 }}>
                <Pressable
                  onPress={() => open(g)}
                  accessibilityRole="link"
                  accessibilityLabel={`Abrir ${g.name}`}
                  style={{
                    width: 150,
                    height: 110,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.cardAlt,
                    overflow: 'hidden',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {!isPdf && urls[g.path] ? (
                    <Image source={{ uri: urls[g.path] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  ) : (
                    <Icon name="arquivo" size={34} color={c.muted} />
                  )}
                  {isPdf ? (
                    <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: c.red, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
                      <T style={{ color: '#fff', fontSize: 10, fontFamily: fonts.textBold }}>PDF</T>
                    </View>
                  ) : null}
                  <Pressable
                    onPress={() => remove(g)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${g.name}`}
                    hitSlop={6}
                    style={{ position: 'absolute', top: 6, right: 6, backgroundColor: c.card, borderRadius: 999, padding: 5, borderWidth: 1, borderColor: c.border }}
                  >
                    <Icon name="lixo" size={14} color={c.red} />
                  </Pressable>
                </Pressable>
                <T variant="small" numberOfLines={1} style={{ color: c.text, fontFamily: fonts.textMedium }}>
                  {g.description || g.name}
                </T>
                <T variant="small" numberOfLines={1}>
                  {g.description ? `${g.name} · ` : ''}
                  {formatSize(g.size)}
                </T>
              </View>
            );
          })}
        </View>
      )}

      {pending.length > 0 ? (
        <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.cardAlt }}>
          <T variant="label">Para enviar ({pending.length})</T>
          {pending.map((f, i) => (
            <View key={`${f.uri}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <T variant="muted" numberOfLines={1} style={{ flex: 1 }}>
                {f.name} · {formatSize(f.size)}
              </T>
              <Button title="Tirar" variant="ghost" small onPress={() => setPending((p) => p.filter((_, j) => j !== i))} />
            </View>
          ))}
          <Field label="Descrição (opcional)" value={description} onChangeText={setDescription} placeholder="Ex.: documento do carro" />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button title="Enviar arquivos" onPress={upload} loading={busy} />
            <Button title="Cancelar" variant="secondary" onPress={() => setPending([])} disabled={busy} />
          </View>
        </View>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button title="Anexar arquivo" icon="+" variant="secondary" small onPress={() => choose(pickDocuments)} disabled={busy} />
        {Platform.OS !== 'web' ? (
          <>
            <Button title="Galeria" variant="secondary" small onPress={() => choose(pickPhotos)} disabled={busy} />
            <Button title="Câmera" variant="secondary" small onPress={() => choose(takePhoto)} disabled={busy} />
          </>
        ) : null}
      </View>
    </View>
  );
}
