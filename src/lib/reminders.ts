/**
 * Připomínky, když je aplikace otevřená (i na pozadí v záložce).
 * Spolehlivé připomínky i se zavřenou aplikací zajišťuje Google Kalendář (upozornění u události).
 */
import { db, getMeta, setMeta } from './db';
import { combine } from './dates';

const CHECK_MS = 30_000;

export function notificationsSupported(): boolean {
  return 'Notification' in window;
}

export async function requestNotifications(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  return Notification.requestPermission();
}

async function show(title: string, body: string, tag: string) {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) await reg.showNotification(title, { body, tag, icon: '/pwa-192x192.png', badge: '/pwa-64x64.png' });
  else new Notification(title, { body, tag, icon: '/pwa-192x192.png' });
}

async function check() {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const now = Date.now();
  const notified = new Set(await getMeta<string[]>('notified', []));
  const tasks = await db.tasks.filter((t) => !t.deleted && !t.done && !!t.dueDate && !!t.dueTime && (t.reminderMin ?? -1) >= 0).toArray();
  let changed = false;
  for (const t of tasks) {
    const at = combine(t.dueDate!, t.dueTime).getTime();
    const fireAt = at - (t.reminderMin ?? 0) * 60_000;
    const key = `${t.id}@${t.dueDate}T${t.dueTime}`;
    // jen připomínky z posledních 15 minut, ať se po otevření aplikace nespustí staré
    if (fireAt <= now && now - fireAt < 15 * 60_000 && !notified.has(key)) {
      notified.add(key);
      changed = true;
      const mins = Math.round((at - now) / 60_000);
      await show(t.title, mins > 0 ? `Za ${mins} min (${t.dueTime})` : `Teď – ${t.dueTime}`, key);
    }
  }
  if (changed) await setMeta('notified', [...notified].slice(-300));
}

export function startReminders(): void {
  void check();
  setInterval(() => void check(), CHECK_MS);
}
