import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { formatBRL, formatDate } from './format';
import type { InstallmentWithLoan } from './types';
import { installmentOpen } from './types';

/** Lembretes locais no celular (no navegador, a tela "Lembretes" mostra a lista). */
export const notificationsSupported = Platform.OS !== 'web';

let handlerSet = false;

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  if (!handlerSet) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    handlerSet = true;
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('lembretes', {
      name: 'Lembretes de vencimento',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

/**
 * Reagenda os lembretes: um aviso às 9h do dia do vencimento de cada parcela
 * em aberto (máximo 50, limite do sistema operacional).
 */
export async function rescheduleReminders(installments: InstallmentWithLoan[]): Promise<number> {
  if (!notificationsSupported) return 0;
  const ok = await ensureNotificationPermission();
  if (!ok) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  let count = 0;
  for (const inst of installments) {
    if (count >= 50) break;
    const [y, m, d] = inst.due_date.split('-').map(Number);
    const when = new Date(y, m - 1, d, 9, 0, 0);
    if (when.getTime() <= now) continue;
    const name = inst.loans.people?.name ?? '';
    const isLent = inst.loans.direction === 'lent';
    await Notifications.scheduleNotificationAsync({
      content: {
        title: isLent ? 'Parcela a receber hoje' : 'Parcela a pagar hoje',
        body: `${name} — ${formatBRL(installmentOpen(inst))} (venc. ${formatDate(inst.due_date)})`,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: 'lembretes',
      },
    });
    count++;
  }
  return count;
}
