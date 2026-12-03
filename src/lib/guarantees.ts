import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import type { Guarantee } from './types';

export const GUARANTEE_BUCKET = 'garantias';
export const MAX_GUARANTEE_BYTES = 20 * 1024 * 1024;
export const GUARANTEE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

/** Arquivo escolhido, pronto para enviar. */
export interface PickedFile {
  name: string;
  mime: string;
  size: number;
  /** Web: o próprio File. Celular: endereço local (file://). */
  file?: Blob;
  uri: string;
}

const EXT_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

export function mimeFromName(name: string, fallback?: string | null): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const m = (fallback && (GUARANTEE_MIMES as readonly string[]).includes(fallback) ? fallback : null) ?? EXT_MIME[ext] ?? null;
  return m;
}

/** Nome seguro para o caminho no Storage (sem acentos/espaços). */
export function safeFileName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return (base || 'arquivo').slice(-80);
}

export function uuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** <empresa>/<empréstimo>/<uuid>-<arquivo> */
export function guaranteePath(orgId: string, loanId: string, fileName: string): string {
  return `${orgId}/${loanId}/${uuid()}-${safeFileName(fileName)}`;
}

/** Valida tipo e tamanho; devolve a mensagem de erro ou null. */
export function validatePicked(f: { name: string; mime: string | null; size: number }): string | null {
  if (!f.mime) return `"${f.name}": tipo não permitido. Use JPG, PNG, WEBP ou PDF.`;
  if (f.size > MAX_GUARANTEE_BYTES) return `"${f.name}" passa de 20 MB.`;
  return null;
}

export async function pickDocuments(): Promise<PickedFile[]> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [...GUARANTEE_MIMES],
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (res.canceled) return [];
  return res.assets.map((a) => ({
    name: a.name,
    mime: mimeFromName(a.name, a.mimeType) ?? '',
    size: a.size ?? a.file?.size ?? 0,
    file: a.file,
    uri: a.uri,
  }));
}

/** Tira uma foto (somente celular). */
export async function takePhoto(): Promise<PickedFile[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Permissão da câmera negada.');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (res.canceled) return [];
  return res.assets.map((a) => {
    const name = a.fileName ?? `foto-${Date.now()}.jpg`;
    return { name, mime: mimeFromName(name, a.mimeType) ?? 'image/jpeg', size: a.fileSize ?? 0, uri: a.uri };
  });
}

/** Escolhe fotos da galeria (somente celular). */
export async function pickPhotos(): Promise<PickedFile[]> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.8 });
  if (res.canceled) return [];
  return res.assets.map((a) => {
    const name = a.fileName ?? `imagem-${Date.now()}.jpg`;
    return { name, mime: mimeFromName(name, a.mimeType) ?? '', size: a.fileSize ?? 0, file: a.file, uri: a.uri };
  });
}

async function bodyOf(f: PickedFile): Promise<Blob | ArrayBuffer> {
  if (f.file) return f.file;
  const resp = await fetch(f.uri);
  return resp.arrayBuffer();
}

export async function fetchGuarantees(loanId: string): Promise<Guarantee[]> {
  const { data, error } = await supabase.from('guarantees').select('*').eq('loan_id', loanId).order('created_at');
  if (error) throw new Error(error.message);
  return (data ?? []) as Guarantee[];
}

export async function uploadGuarantee(orgId: string, loanId: string, f: PickedFile, description: string): Promise<void> {
  const body = await bodyOf(f);
  const size = f.size || (body instanceof ArrayBuffer ? body.byteLength : (body as Blob).size);
  const problem = validatePicked({ name: f.name, mime: f.mime || null, size });
  if (problem) throw new Error(problem);
  const path = guaranteePath(orgId, loanId, f.name);
  const up = await supabase.storage.from(GUARANTEE_BUCKET).upload(path, body, { contentType: f.mime, upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { error } = await supabase.from('guarantees').insert({
    loan_id: loanId,
    path,
    name: f.name,
    mime: f.mime,
    size,
    description: description.trim() || null,
  });
  if (error) {
    await supabase.storage.from(GUARANTEE_BUCKET).remove([path]);
    throw new Error(error.message);
  }
}

/** Links temporários (1 hora) para ver os arquivos do bucket privado. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(GUARANTEE_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw new Error(error.message);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export async function openGuarantee(g: Guarantee) {
  const urls = await signedUrls([g.path]);
  const url = urls[g.path];
  if (!url) throw new Error('Não foi possível abrir o arquivo.');
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
  else await Linking.openURL(url);
}

export async function removeGuarantee(g: Guarantee) {
  const st = await supabase.storage.from(GUARANTEE_BUCKET).remove([g.path]);
  if (st.error) throw new Error(st.error.message);
  const { error } = await supabase.from('guarantees').delete().eq('id', g.id);
  if (error) throw new Error(error.message);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}
