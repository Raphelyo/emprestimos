import { formatBRL, formatDate } from './format';

export const DEFAULT_MESSAGE_TEMPLATE =
  'Olá, {nome}! Tudo bem? Passando para lembrar da parcela {parcela} no valor de {valor}, ' +
  'com vencimento em {vencimento}. Qualquer dúvida, fico à disposição.';

export interface TemplateData {
  nome: string;
  valor: number;
  vencimento: string; // ISO
  parcela?: string; // ex.: "2/10"
}

export function fillTemplate(template: string, data: TemplateData): string {
  return template
    .replace(/\{nome\}/g, data.nome.split(' ')[0] || data.nome)
    .replace(/\{nome_completo\}/g, data.nome)
    .replace(/\{valor\}/g, formatBRL(data.valor))
    .replace(/\{vencimento\}/g, formatDate(data.vencimento))
    .replace(/\{parcela\}/g, data.parcela ?? '');
}

/** Normaliza um telefone brasileiro para o formato internacional sem "+" (ex.: 5511987654321). */
export function normalizeBRPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return null;
}

export function whatsappLink(phone: string, message: string): string | null {
  const normalized = normalizeBRPhone(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
