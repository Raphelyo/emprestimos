/**
 * Salvar/compartilhar arquivos gerados no app.
 *  - Navegador: baixa o arquivo (planilha) ou abre a impressão ("Salvar como PDF").
 *  - Celular: grava na pasta temporária e abre o menu de compartilhar
 *    (WhatsApp, e-mail, Google Drive, salvar em Arquivos...).
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** "Empresa X" → "empresa-x" (para nome de arquivo). */
export function slugify(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'empresa'
  );
}

async function shareNative(uri: string, mimeType: string, uti: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este aparelho não permite compartilhar arquivos.');
  await Sharing.shareAsync(uri, { mimeType, UTI: uti, dialogTitle: title });
}

export async function saveXlsx(bytes: Uint8Array, fileName: string) {
  if (Platform.OS === 'web') {
    const copy = new Uint8Array(bytes); // garante um ArrayBuffer próprio para o Blob
    const blob = new Blob([copy.buffer], { type: XLSX_MIME });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  await shareNative(file.uri, XLSX_MIME, 'org.openxmlformats.spreadsheetml.sheet', fileName);
}

/** Navegador: imprime o HTML num quadro escondido (a pessoa escolhe "Salvar como PDF"). */
function printHtmlWeb(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      reject(new Error('Não foi possível abrir a impressão.'));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow!.focus();
        iframe.contentWindow!.print();
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        setTimeout(() => iframe.remove(), 60_000);
      }
    }, 300);
  });
}

export async function savePdf(html: string, fileName: string) {
  if (Platform.OS === 'web') {
    await printHtmlWeb(html);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  let shareUri = uri;
  try {
    // Dá um nome legível ao arquivo (o expo-print cria um nome aleatório).
    const named = new File(Paths.cache, fileName);
    if (named.exists) named.delete();
    await new File(uri).move(named);
    shareUri = named.uri;
  } catch {
    /* mantém o nome original */
  }
  await shareNative(shareUri, 'application/pdf', 'com.adobe.pdf', fileName);
}
