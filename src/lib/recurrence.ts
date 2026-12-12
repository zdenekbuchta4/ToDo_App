import { addDays, addMonths, fromISODate, weekdayMon0, WEEKDAYS } from './dates';
import type { ISODate, Recurrence } from './types';

function step(r: Recurrence, from: ISODate, monthDay?: number): ISODate {
  const n = Math.max(1, r.interval || 1);
  switch (r.freq) {
    case 'day':
      return addDays(from, n);
    case 'week': {
      const days = (r.weekdays ?? []).slice().sort((a, b) => a - b);
      if (days.length === 0) return addDays(from, 7 * n);
      const wd = weekdayMon0(from);
      const later = days.find((d) => d > wd);
      if (later !== undefined) return addDays(from, later - wd);
      // první vybraný den v týdnu o `n` týdnů později
      const weekStart = addDays(from, -wd);
      return addDays(weekStart, 7 * n + days[0]);
    }
    case 'month':
      return addMonths(from, n, monthDay);
    case 'year':
      return addMonths(from, 12 * n, monthDay);
  }
}

/**
 * Další termín opakovaného úkolu po jeho splnění.
 * Výsledek je vždy po dni splnění (u zpožděných úkolů se přeskočí zmeškané termíny).
 */
export function nextOccurrence(r: Recurrence, dueDate: ISODate | undefined, completedOn: ISODate): ISODate {
  const base = r.fromCompletion || !dueDate ? completedOn : dueDate;
  const monthDay = fromISODate(base).getDate();
  let next = step(r, base, monthDay);
  let guard = 0;
  while (next <= completedOn && guard++ < 1000) next = step(r, next, monthDay);
  return next;
}

export function describeRecurrence(r: Recurrence): string {
  const n = r.interval || 1;
  let s: string;
  switch (r.freq) {
    case 'day':
      s = n === 1 ? 'každý den' : `každé ${n} dny`;
      break;
    case 'week': {
      const days = r.weekdays ?? [];
      if (days.length === 5 && [0, 1, 2, 3, 4].every((d) => days.includes(d))) s = 'každý pracovní den';
      else if (days.length) s = (n === 1 ? 'každý ' : `každý ${n}. týden: `) + days.map((d) => WEEKDAYS[d]).join(', ');
      else s = n === 1 ? 'každý týden' : `každé ${n} týdny`;
      break;
    }
    case 'month':
      s = n === 1 ? 'každý měsíc' : `každé ${n} měsíce`;
      break;
    case 'year':
      s = n === 1 ? 'každý rok' : `každé ${n} roky`;
      break;
  }
  return r.fromCompletion ? `${s} (od splnění)` : s;
}
