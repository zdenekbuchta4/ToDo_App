/**
 * Připomínky podle místa. Hlídá polohu, dokud je aplikace otevřená (i v pozadí,
 * pokud ji prohlížeč nechá běžet). Při příchodu/odchodu z místa ukáže oznámení.
 * Úplně zavřená PWA polohu sledovat nemůže – to by vyžadovalo nativní aplikaci.
 */
import { useSyncExternalStore } from 'react';
import { db } from './db';
import { distanceM } from './habits';

type Status = 'off' | 'watching' | 'denied' | 'unsupported';
let status: Status = 'off';
const listeners = new Set<() => void>();
const setStatus = (s: Status) => {
  status = s;
  listeners.forEach((fn) => fn());
};
export function useLocationStatus(): Status {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => status,
  );
}

let watchId: number | null = null;
/** Poslední známý stav „uvnitř“ pro každé místo (undefined = zatím nevíme). */
const inside = new Map<string, boolean>();

async function notify(title: string, body: string, tag: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) await reg.showNotification(title, { body, tag, icon: '/pwa-192x192.png' });
  else new Notification(title, { body, tag });
}

async function onPosition(pos: GeolocationPosition) {
  const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
  const places = await db.places.filter((p) => !p.deleted).toArray();
  for (const p of places) {
    // tolerance kvůli nepřesnosti GPS
    const d = distanceM(here, p);
    const was = inside.get(p.id);
    const now = was ? d < p.radiusM + 50 : d < p.radiusM;
    inside.set(p.id, now);
    if (was === undefined || was === now) continue;
    const trigger = now ? 'arrive' : 'leave';
    const tasks = await db.tasks.filter((t) => !t.deleted && !t.done && t.placeId === p.id && (t.placeTrigger ?? 'arrive') === trigger).toArray();
    if (!tasks.length) continue;
    await notify(
      `${now ? 'Jste u' : 'Odcházíte z'}: ${p.name}`,
      tasks.map((t) => '• ' + t.title).join('\n'),
      `place-${p.id}-${trigger}`,
    );
  }
}

/** Zapne/vypne sledování podle toho, zda existují úkoly s připomínkou na místě. */
export async function updateLocationWatch(): Promise<void> {
  if (!('geolocation' in navigator)) return setStatus('unsupported');
  const needed = (await db.tasks.filter((t) => !t.deleted && !t.done && !!t.placeId).count()) > 0;
  if (needed && watchId === null) {
    watchId = navigator.geolocation.watchPosition(
      (p) => void onPosition(p),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          watchId = null;
          setStatus('denied');
        }
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 60_000 },
    );
    setStatus('watching');
  } else if (!needed && watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    inside.clear();
    setStatus('off');
  }
}

/** Aktuální poloha (pro uložení nového místa). */
export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Zařízení neumí zjistit polohu.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'Přístup k poloze byl zamítnut.' : 'Polohu se nepodařilo zjistit.')),
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  });
}
