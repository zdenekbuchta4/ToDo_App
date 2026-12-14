import { useSyncExternalStore } from 'react';

export interface Settings {
  /** OAuth Client ID z Google Cloud Console (typ „Webová aplikace“). */
  googleClientId: string;
  /** Kalendář, do kterého se zapisují úkoly s časem. */
  writeCalendarId: string;
  /** Kalendáře zobrazované v přehledu Dnes / Nadcházející. */
  showCalendarIds: string[];
  /** Zapisovat do kalendáře i úkoly jen s datem (jako celodenní). */
  syncDateOnly: boolean;
  /** Výchozí připomenutí (minuty před) pro úkoly s časem; -1 = žádné. */
  defaultReminderMin: number;
  /** Výchozí délka události v kalendáři (minuty). */
  defaultDurationMin: number;
  /** Volitelný API klíč pro Claude – zůstává jen v tomto zařízení. */
  anthropicKey: string;
  /** Pracovní doba pro plánování do volného času. */
  workStart: string;
  workEnd: string;
  /** Kolik dní dopředu ukazuje přehled Nadcházející. */
  upcomingDays: number;
  /** Nadcházející: skrýt dny, kdy nic není. */
  upcomingHideEmpty: boolean;
  /** Kdy se naposledy změnila nastavení společná pro všechna zařízení (SHARED_KEYS); 0 = nikdy. */
  sharedAt: number;
}

/** Nastavení, která se synchronizují přes Disk, aby všechna zařízení zapisovala do stejného kalendáře. */
export const SHARED_KEYS = ['writeCalendarId', 'syncDateOnly'] as const;

/** Volby časového okna přehledu Nadcházející (dny). */
export const UPCOMING_RANGES = [7, 14, 30, 60, 90] as const;

const DEFAULTS: Settings = {
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  writeCalendarId: 'primary',
  showCalendarIds: ['primary'],
  syncDateOnly: false,
  defaultReminderMin: 15,
  defaultDurationMin: 30,
  anthropicKey: '',
  workStart: '08:00',
  workEnd: '18:00',
  upcomingDays: 14,
  upcomingHideEmpty: false,
  sharedAt: 0,
};

const KEY = 'ukoly.settings';
let current: Settings = load();
const listeners = new Set<() => void>();
const sharedListeners = new Set<() => void>();

/** Změna společného nastavení v tomto zařízení (spouští synchronizaci). */
export function onSharedSettingsChange(fn: () => void): () => void {
  sharedListeners.add(fn);
  return () => sharedListeners.delete(fn);
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const s = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
    if (!s.googleClientId) s.googleClientId = DEFAULTS.googleClientId;
    // Starší nastavení neznalo sharedAt: vlastní volba kalendáře má přednost před výchozí.
    if (raw && JSON.parse(raw).sharedAt === undefined && (s.writeCalendarId !== DEFAULTS.writeCalendarId || s.syncDateOnly)) {
      s.sharedAt = 1;
    }
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function getSettings(): Settings {
  return current;
}

export function saveSettings(patch: Partial<Settings>): void {
  const sharedChanged = SHARED_KEYS.some((k) => k in patch && patch[k] !== current[k]);
  current = { ...current, ...patch };
  if (sharedChanged && !('sharedAt' in patch)) {
    current.sharedAt = Date.now();
    queueMicrotask(() => sharedListeners.forEach((fn) => fn()));
  }
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((fn) => fn());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
}
