/**
 * Chaves de liga/desliga de recursos.
 *
 * WHATSAPP_AUTO_ENABLED — envio automático pela API oficial do WhatsApp (Meta).
 * É uma opção PAGA (cobrança por mensagem), por isso fica DESLIGADA.
 * Para ligar no futuro: variável EXPO_PUBLIC_WHATSAPP_AUTO=true no site/app,
 * segredo WHATSAPP_AUTO_ENABLED=true na Edge Function e o agendamento (veja o README).
 */
export const WHATSAPP_AUTO_ENABLED = process.env.EXPO_PUBLIC_WHATSAPP_AUTO === 'true';
