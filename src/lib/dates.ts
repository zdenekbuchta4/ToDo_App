import type { HHMM, ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = fromISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Přičte měsíce; den se ořízne na poslední den měsíce (31. 1. + 1 měsíc = 28./29. 2.). */
export function addMonths(s: ISODate, n: number, preferredDay?: number): ISODate {
  const d = fromISODate(s);
  const day = preferredDay ?? d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return toISODate(target);
}

/** Den v týdnu: 0 = pondělí … 6 = neděle. */
export function weekdayMon0(s: ISODate): number {
  return (fromISODate(s).getDay() + 6) % 7;
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((fromISODate(b).getTime() - fromISODate(a).getTime()) / 86400000);
}

export function combine(date: ISODate, time?: HHMM): Date {
  const d = fromISODate(date);
  if (time) {
    const [h, m] = time.split(':').map(Number);
    d.setHours(h, m, 0, 0);
  }
  return d;
}

export function timeOf(d: Date): HHMM {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const WEEKDAYS = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];
export const WEEKDAYS_SHORT = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];
const MONTHS_GEN = [
  'ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince',
];

/** Lidsky čitelné datum: „Dnes“, „Zítra“, „pátek 19. 12.“ … */
export function formatDate(s: ISODate, today = todayISO()): string {
  const diff = diffDays(today, s);
  if (diff === 0) return 'Dnes';
  if (diff === 1) return 'Zítra';
  if (diff === 2) return 'Pozítří';
  if (diff === -1) return 'Včera';
  const d = fromISODate(s);
  const wd = WEEKDAYS[weekdayMon0(s)];
  const sameYear = d.getFullYear() === fromISODate(today).getFullYear();
  if (diff > 0 && diff < 7) return wd.charAt(0).toUpperCase() + wd.slice(1);
  return `${WEEKDAYS_SHORT[weekdayMon0(s)]} ${d.getDate()}. ${d.getMonth() + 1}.${sameYear ? '' : ' ' + d.getFullYear()}`;
}

export function formatLongDate(s: ISODate): string {
  const d = fromISODate(s);
  const wd = WEEKDAYS[weekdayMon0(s)];
  return `${wd.charAt(0).toUpperCase() + wd.slice(1)} ${d.getDate()}. ${MONTHS_GEN[d.getMonth()]}`;
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
