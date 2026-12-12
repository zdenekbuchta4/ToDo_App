/**
 * Pomodoro časovač. Stav je v localStorage (přežije obnovení stránky),
 * po skončení bloku se ukáže oznámení a soustředění se zapíše do statistik.
 */
import { useSyncExternalStore } from 'react';
import { logFocus } from './habits';

export interface FocusState {
  phase: 'idle' | 'focus' | 'break';
  taskId?: string;
  /** Konec běžící fáze (ms), nebo zbývající ms při pauze. */
  endsAt?: number;
  pausedLeft?: number;
  startedAt?: number;
  minutes: number;
  completed: number; // počet dokončených bloků v řadě
}

export const FOCUS_MIN = 25;
export const SHORT_BREAK = 5;
export const LONG_BREAK = 15;

const KEY = 'ukoly.focus';
let state: FocusState = load();
const listeners = new Set<() => void>();

function load(): FocusState {
  try {
    return { phase: 'idle', minutes: FOCUS_MIN, completed: 0, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { phase: 'idle', minutes: FOCUS_MIN, completed: 0 };
  }
}

function set(next: FocusState) {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((fn) => fn());
}

export function useFocus(): FocusState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );
}

export function startFocus(taskId?: string, minutes = FOCUS_MIN) {
  void Notification?.requestPermission?.();
  set({ ...state, phase: 'focus', taskId, minutes, startedAt: Date.now(), endsAt: Date.now() + minutes * 60_000, pausedLeft: undefined });
}

export function startBreak(minutes: number) {
  set({ ...state, phase: 'break', minutes, startedAt: Date.now(), endsAt: Date.now() + minutes * 60_000, pausedLeft: undefined });
}

export function pauseFocus() {
  if (state.phase === 'idle' || !state.endsAt) return;
  set({ ...state, pausedLeft: Math.max(0, state.endsAt - Date.now()), endsAt: undefined });
}

export function resumeFocus() {
  if (state.pausedLeft === undefined) return;
  set({ ...state, endsAt: Date.now() + state.pausedLeft, pausedLeft: undefined });
}

/** Zastaví časovač; odpracovaný čas soustředění (≥ 5 min) se zapíše. */
export async function stopFocus() {
  if (state.phase === 'focus' && state.startedAt) {
    const left = state.pausedLeft ?? (state.endsAt ? state.endsAt - Date.now() : 0);
    const done = Math.round((state.minutes * 60_000 - Math.max(0, left)) / 60_000);
    if (done >= 5) await logFocus(done, state.taskId);
  }
  set({ ...state, phase: 'idle', endsAt: undefined, pausedLeft: undefined, startedAt: undefined });
}

export function remainingMs(s: FocusState, now = Date.now()): number {
  if (s.pausedLeft !== undefined) return s.pausedLeft;
  return s.endsAt ? Math.max(0, s.endsAt - now) : 0;
}

async function notify(title: string, body: string) {
  try {
    if (Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag: 'focus', icon: '/pwa-192x192.png' });
    else new Notification(title, { body });
  } catch {
    /* oznámení nejsou k dispozici */
  }
}

async function tick() {
  if (state.phase === 'idle' || !state.endsAt || state.endsAt > Date.now()) return;
  if (state.phase === 'focus') {
    await logFocus(state.minutes, state.taskId, state.startedAt);
    const completed = state.completed + 1;
    const brk = completed % 4 === 0 ? LONG_BREAK : SHORT_BREAK;
    set({ ...state, completed });
    void notify('Blok soustředění hotový 🎉', `Dejte si ${brk} min pauzu.`);
    startBreak(brk);
  } else {
    set({ ...state, phase: 'idle', endsAt: undefined, startedAt: undefined });
    void notify('Pauza skončila', 'Připraveni na další blok?');
  }
}

export function startFocusTicker() {
  setInterval(() => void tick(), 1000);
}
