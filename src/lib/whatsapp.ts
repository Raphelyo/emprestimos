import { formatBRL, formatDate } from './format';

export const DEFAULT_REMINDER_TEMPLATE =
  'Olá, {nome}! Passando para lembrar que a parcela {parcela} de {valor} vence em {vencimento}. ' +
  'Saldo restante: {restante}. Qualquer dúvida, estou à disposição.';

export const DEFAULT_OVERDUE_TEMPLATE =
  'Olá, {nome}. A parcela {parcela} de {valor}, com vencimento em {vencimento}, ainda está em aberto. ' +
  'Saldo restante: {restante}. Podemos combinar o pagamento?';

/** Compatibilidade: modelo único antigo. */
export const DEFAULT_MESSAGE_TEMPLATE = DEFAULT_REMINDER_TEMPLATE;

export const TEMPLATE_VARIABLES = ['{nome}', '{parcela}', '{valor}', '{vencimento}', '{restante}'] as const;

export interface TemplateData {
  nome: string;
  /** Valor em aberto da parcela. */
  valor: number;
  /** Vencimento (ISO). */
  vencimento: string;
  /** Ex.: "2/10". */
  parcela?: string;
  /** Quanto falta receber do empréstimo inteiro. */
  restante?: number;
}

export function fillTemplate(template: string, data: TemplateData): string {
  return template
    .replace(/\{nome\}/g, data.nome.trim().split(/\s+/)[0] || data.nome)
    .replace(/\{nome_completo\}/g, data.nome)
    .replace(/\{valor\}/g, formatBRL(data.valor))
    .replace(/\{vencimento\}/g, formatDate(data.vencimento))
    .replace(/\{parcela\}/g, data.parcela ?? '')
    .replace(/\{restante\}/g, formatBRL(data.restante ?? data.valor));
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

/** https://wa.me/55<dígitos>?text=... */
export function whatsappLink(phone: string, message: string): string | null {
  const normalized = normalizeBRPhone(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
