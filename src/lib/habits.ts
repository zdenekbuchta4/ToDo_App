import { addDays, weekdayMon0 } from './dates';
import { db, uid } from './db';
import { notifyChange } from './tasks';
import type { FocusSession, Habit, ISODate, Place } from './types';

const COLORS = ['#16a34a', '#0891b2', '#7c3aed', '#ea580c', '#db2777', '#ca8a04'];

// ---------- Návyky ----------

export async function createHabit(name: string, weekdays: number[] = []): Promise<Habit> {
  const count = await db.habits.count();
  const h: Habit = {
    id: uid(),
    name: name.trim(),
    color: COLORS[count % COLORS.length],
    weekdays,
    log: [],
    order: Date.now(),
    updatedAt: Date.now(),
  };
  await db.habits.add(h);
  notifyChange();
  return h;
}

export async function updateHabit(id: string, patch: Partial<Habit>): Promise<void> {
  await db.habits.update(id, { ...patch, updatedAt: Date.now() });
  notifyChange();
}

export async function toggleHabitDay(h: Habit, date: ISODate): Promise<void> {
  const log = h.log.includes(date) ? h.log.filter((d) => d !== date) : [...h.log, date].sort();
  await updateHabit(h.id, { log: log.slice(-800) });
}

export async function deleteHabit(id: string): Promise<void> {
  await updateHabit(id, { deleted: true });
}

/** Je návyk naplánovaný na daný den? */
export function habitDue(h: Habit, date: ISODate): boolean {
  return !h.weekdays.length || h.weekdays.includes(weekdayMon0(date));
}

/**
 * Série: počet po sobě jdoucích naplánovaných dnů se splněním, končící dneškem
 * (dnešek se nepočítá jako přerušení, pokud ještě není splněný).
 */
export function habitStreak(h: Habit, today: ISODate): number {
  const done = new Set(h.log);
  let streak = 0;
  let d = today;
  if (!done.has(d)) d = addDays(d, -1);
  for (let i = 0; i < 1000; i++) {
    if (habitDue(h, d)) {
      if (done.has(d)) streak++;
      else break;
    }
    d = addDays(d, -1);
  }
  return streak;
}

// ---------- Pomodoro ----------

export async function logFocus(minutes: number, taskId?: string, start = Date.now() - minutes * 60_000): Promise<void> {
  const s: FocusSession = { id: uid(), taskId, start, minutes, updatedAt: Date.now() };
  await db.focus.add(s);
  notifyChange();
}

// ---------- Místa ----------

export async function createPlace(name: string, lat: number, lng: number, radiusM = 150): Promise<Place> {
  const p: Place = { id: uid(), name: name.trim(), lat, lng, radiusM, updatedAt: Date.now() };
  await db.places.add(p);
  notifyChange();
  return p;
}

export async function updatePlace(id: string, patch: Partial<Place>): Promise<void> {
  await db.places.update(id, { ...patch, updatedAt: Date.now() });
  notifyChange();
}

/** Vzdálenost dvou bodů v metrech (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
