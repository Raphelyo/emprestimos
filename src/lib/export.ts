import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import * as XLSX from 'xlsx';

export interface Table {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function tablesToHtml(docTitle: string, subtitle: string, tables: Table[]): string {
  const body = tables
    .map(
      (t) => `
      <h2>${escapeHtml(t.title)}</h2>
      <table>
        <thead><tr>${t.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
        <tbody>${
          t.rows.length
            ? t.rows.map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(String(v))}</td>`).join('')}</tr>`).join('')
            : `<tr><td colspan="${t.columns.length}">Sem dados</td></tr>`
        }</tbody>
      </table>`,
    )
    .join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(docTitle)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #18212F; margin: 24px; font-size: 12px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 15px; margin: 22px 0 8px; }
    p { color: #5F6B7A; margin: 0 0 12px; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #DDE3EC; padding: 6px 8px; text-align: left; }
    th { background: #F4F6FA; }
  </style></head><body>
  <h1>${escapeHtml(docTitle)}</h1><p>${escapeHtml(subtitle)}</p>${body}</body></html>`;
}

/** Gera PDF. No navegador abre a janela de impressão ("Salvar como PDF"); no celular, compartilha o arquivo. */
export async function exportPdf(docTitle: string, subtitle: string, tables: Table[]) {
  const html = tablesToHtml(docTitle, subtitle, tables);
  if (Platform.OS === 'web') {
    const w = window.open('', '_blank');
    if (!w) throw new Error('O navegador bloqueou a janela. Permita pop-ups para este site.');
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: docTitle });
}

/** Gera planilha Excel (.xlsx), uma aba por tabela. */
export async function exportExcel(fileBase: string, tables: Table[]) {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  tables.forEach((t, idx) => {
    const ws = XLSX.utils.aoa_to_sheet([t.columns, ...t.rows]);
    ws['!cols'] = t.columns.map((c) => ({ wch: Math.max(12, c.length + 2) }));
    // Nome de aba: máx. 31 caracteres, sem caracteres proibidos, únicos.
    let name = t.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || `Aba ${idx + 1}`;
    while (used.has(name)) name = `${name.slice(0, 26)} ${idx + 1}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  const fileName = `${fileBase}.xlsx`;
  if (Platform.OS === 'web') {
    XLSX.writeFile(wb, fileName);
    return;
  }
  const base64: string = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
    dialogTitle: fileName,
  });
}
