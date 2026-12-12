/**
 * Plánování do volného času: najde volná okna mezi událostmi a úkoly s časem
 * v rámci pracovní doby a rozvrhne do nich úkoly bez času.
 */
import { combine, toISODate } from './dates';
import type { CalEvent, HHMM, ISODate, Task } from './types';

export interface Interval {
  start: number; // minuty od půlnoci
  end: number;
}

export const toMin = (t: HHMM) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (min: number): HHMM => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Obsazené intervaly dne z událostí (bez celodenních) a úkolů s časem. */
export function busyIntervals(date: ISODate, events: CalEvent[], tasks: Task[], defaultDur: number, excludeTaskId?: string): Interval[] {
  const dayStart = combine(date).getTime();
  const dayEnd = dayStart + 86400_000;
  const out: Interval[] = [];
  for (const ev of events) {
    if (ev.allDay || ev.todoTaskId) continue; // úkoly z aplikace se počítají níže
    if (ev.end <= dayStart || ev.start >= dayEnd) continue;
    out.push({
      start: Math.max(0, Math.round((ev.start - dayStart) / 60_000)),
      end: Math.min(1440, Math.round((ev.end - dayStart) / 60_000)),
    });
  }
  for (const t of tasks) {
    if (t.deleted || t.done || t.dueDate !== date || !t.dueTime || t.id === excludeTaskId) continue;
    const s = toMin(t.dueTime);
    out.push({ start: s, end: Math.min(1440, s + (t.durationMin || defaultDur)) });
  }
  return out;
}

/** Volná okna v rámci [from, to] po odečtení obsazených intervalů. */
export function freeSlots(busy: Interval[], from: number, to: number): Interval[] {
  const sorted = busy.filter((b) => b.end > from && b.start < to).sort((a, b) => a.start - b.start);
  const slots: Interval[] = [];
  let cur = from;
  for (const b of sorted) {
    if (b.start > cur) slots.push({ start: cur, end: Math.min(b.start, to) });
    cur = Math.max(cur, b.end);
    if (cur >= to) break;
  }
  if (cur < to) slots.push({ start: cur, end: to });
  return slots.filter((s) => s.end - s.start >= 5);
}

const roundUp = (m: number, step = 15) => Math.ceil(m / step) * step;

export interface PlanItem {
  taskId: string;
  title: string;
  start: HHMM;
  durationMin: number;
}

/**
 * Rozvrhne úkoly do volných oken (priorita, pak pořadí). Úkoly, které se nevejdou, vrátí v `unplaced`.
 * Začátky se zaokrouhlují na 15 minut.
 */
export function planTasks(tasks: Task[], slots: Interval[], defaultDur: number): { plan: PlanItem[]; unplaced: Task[] } {
  const free = slots.map((s) => ({ ...s }));
  const plan: PlanItem[] = [];
  const unplaced: Task[] = [];
  const ordered = [...tasks].sort((a, b) => a.priority - b.priority || (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || a.order - b.order);
  for (const t of ordered) {
    const dur = t.durationMin || defaultDur;
    let placed = false;
    for (const s of free) {
      const start = roundUp(s.start);
      if (start + dur <= s.end) {
        plan.push({ taskId: t.id, title: t.title, start: toHHMM(start), durationMin: dur });
        s.start = start + dur;
        placed = true;
        break;
      }
    }
    if (!placed) unplaced.push(t);
  }
  plan.sort((a, b) => a.start.localeCompare(b.start));
  return { plan, unplaced };
}

/** Okno pracovní doby pro daný den (dnes začíná nejdřív teď). */
export function workWindow(date: ISODate, workStart: HHMM, workEnd: HHMM, now = new Date()): Interval | null {
  let from = toMin(workStart);
  const to = toMin(workEnd);
  if (date === toISODate(now)) from = Math.max(from, roundUp(now.getHours() * 60 + now.getMinutes()));
  return from < to ? { start: from, end: to } : null;
}

/** Nejbližší volný čas pro úkol dané délky v příštích `days` dnech. */
export function findNextSlot(
  fromDate: ISODate,
  durationMin: number,
  events: CalEvent[],
  tasks: Task[],
  opts: { workStart: HHMM; workEnd: HHMM; defaultDur: number; days?: number; excludeTaskId?: string; now?: Date },
): { date: ISODate; time: HHMM } | null {
  const now = opts.now ?? new Date();
  for (let i = 0; i < (opts.days ?? 14); i++) {
    const d = new Date(combine(fromDate));
    d.setDate(d.getDate() + i);
    const date = toISODate(d);
    const win = workWindow(date, opts.workStart, opts.workEnd, now);
    if (!win) continue;
    const slots = freeSlots(busyIntervals(date, events, tasks, opts.defaultDur, opts.excludeTaskId), win.start, win.end);
    for (const s of slots) {
      const start = roundUp(s.start);
      if (start + durationMin <= s.end) return { date, time: toHHMM(start) };
    }
  }
  return null;
}
