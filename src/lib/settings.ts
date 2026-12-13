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
}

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
};

const KEY = 'ukoly.settings';
let current: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const s = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
    if (!s.googleClientId) s.googleClientId = DEFAULTS.googleClientId;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function getSettings(): Settings {
  return current;
}

export function saveSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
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
