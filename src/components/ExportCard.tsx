import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Card, Chips, ErrorText, Muted, Notice, SectionTitle } from '@/components/ui';
import { fetchExportData } from '@/lib/data';
import { savePdf, saveXlsx, slugify } from '@/lib/exportFile';
import { formatDateTime, todayISO } from '@/lib/format';
import { buildReportHtml, buildWorkbookTables, periodFor, PERIOD_OPTIONS, type PeriodKind } from '@/lib/report';
import { translateError } from '@/lib/supabase';
import { buildXlsx } from '@/lib/xlsx';

/** Exportar a vida financeira da empresa: planilha completa e relatório em PDF. */
export function ExportCard({ orgName }: { orgName: string }) {
  const [period, setPeriod] = useState<PeriodKind>('month');
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    setError(null);
    setDone(null);
    try {
      const today = todayISO();
      const data = await fetchExportData(orgName);
      const base = `${slugify(orgName)}-${today}`;
      if (kind === 'xlsx') {
        await saveXlsx(buildXlsx(buildWorkbookTables(data, today)), `${base}.xlsx`);
        setDone(Platform.OS === 'web' ? 'Planilha baixada. Procure na pasta Downloads.' : 'Planilha gerada.');
      } else {
        const p = periodFor(period, today);
        await savePdf(buildReportHtml(data, p, today, formatDateTime(new Date().toISOString())), `relatorio-${base}.pdf`);
        setDone(Platform.OS === 'web' ? 'Na janela de impressão, escolha "Salvar como PDF".' : 'Relatório gerado.');
      }
    } catch (e) {
      setError(translateError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <SectionTitle>Exportar meus dados</SectionTitle>

      <Muted>
        Planilha Excel com tudo: resumo, empréstimos, parcelas, recebimentos, clientes e lista de garantias. Guarde uma cópia de vez em quando: ela
        também serve de cópia de segurança.
      </Muted>
      <Button
        title="Baixar planilha completa (Excel)"
        onPress={() => run('xlsx')}
        loading={busy === 'xlsx'}
        disabled={busy !== null}
        style={{ alignSelf: 'flex-start' }}
      />

      <View style={{ height: 8 }} />
      <Muted>Relatório em PDF: resumo do período, recebimentos, empréstimos feitos, atrasos, próximos vencimentos e carteira ativa.</Muted>
      <Chips label="Período do relatório" value={period} onChange={setPeriod} options={PERIOD_OPTIONS} />
      <Button
        title="Gerar relatório (PDF)"
        variant="secondary"
        onPress={() => run('pdf')}
        loading={busy === 'pdf'}
        disabled={busy !== null}
        style={{ alignSelf: 'flex-start' }}
      />

      {done ? <Notice tone="success">{done}</Notice> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  );
}
