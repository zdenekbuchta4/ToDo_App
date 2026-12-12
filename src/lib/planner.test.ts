import { describe, expect, it } from 'vitest';
import { combine } from './dates';
import { busyIntervals, findNextSlot, freeSlots, planTasks, workWindow } from './planner';
import { distanceM, habitStreak } from './habits';
import type { CalEvent, Habit, Task } from './types';

const D = '2026-12-14'; // pondělí
const ev = (start: string, end: string, extra: Partial<CalEvent> = {}): CalEvent => ({
  id: start,
  calendarId: 'primary',
  eventId: start,
  title: 'ev',
  start: combine(D, start).getTime(),
  end: combine(D, end).getTime(),
  allDay: false,
  ...extra,
});
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  title: id,
  notes: '',
  done: false,
  priority: 4,
  labels: [],
  links: [],
  photoIds: [],
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});

describe('freeSlots', () => {
  it('najde mezery mezi událostmi', () => {
    const busy = busyIntervals(D, [ev('09:00', '10:00'), ev('12:00', '13:00')], [task('t', { dueDate: D, dueTime: '15:00', durationMin: 60 })], 30);
    expect(freeSlots(busy, 8 * 60, 18 * 60)).toEqual([
      { start: 480, end: 540 },
      { start: 600, end: 720 },
      { start: 780, end: 900 },
      { start: 960, end: 1080 },
    ]);
  });
  it('ignoruje celodenní události a události úkolů', () => {
    const busy = busyIntervals(D, [ev('00:00', '23:59', { allDay: true }), ev('09:00', '10:00', { todoTaskId: 'x' })], [], 30);
    expect(busy).toEqual([]);
  });
});

describe('planTasks', () => {
  it('rozvrhne podle priority a vrátí, co se nevešlo', () => {
    const slots = [{ start: 480, end: 540 }, { start: 600, end: 690 }];
    const { plan, unplaced } = planTasks(
      [task('a', { durationMin: 60 }), task('b', { priority: 1, durationMin: 45 }), task('c', { durationMin: 120 })],
      slots,
      30,
    );
    expect(plan).toEqual([
      { taskId: 'b', title: 'b', start: '08:00', durationMin: 45 },
      { taskId: 'a', title: 'a', start: '10:00', durationMin: 60 },
    ]);
    expect(unplaced.map((t) => t.id)).toEqual(['c']);
  });
});

describe('workWindow / findNextSlot', () => {
  it('dnes začíná až od teď (zaokrouhleno na 15 min)', () => {
    expect(workWindow(D, '08:00', '18:00', new Date(2026, 11, 14, 10, 7))).toEqual({ start: 615, end: 1080 });
    expect(workWindow(D, '08:00', '18:00', new Date(2026, 11, 14, 19, 0))).toBeNull();
  });
  it('najde první volné místo i další den', () => {
    const r = findNextSlot(D, 60, [ev('16:30', '18:00')], [], {
      workStart: '08:00',
      workEnd: '18:00',
      defaultDur: 30,
      now: new Date(2026, 11, 14, 15, 50),
    });
    expect(r).toEqual({ date: '2026-12-15', time: '08:00' });
  });
});

describe('distanceM', () => {
  it('Praha – Brno vzdušnou čarou ≈ 185 km', () => {
    const d = distanceM({ lat: 50.0755, lng: 14.4378 }, { lat: 49.1951, lng: 16.6068 });
    expect(Math.round(d / 1000)).toBeGreaterThan(180);
    expect(Math.round(d / 1000)).toBeLessThan(190);
  });
});

describe('habitStreak', () => {
  const h = (log: string[], weekdays: number[] = []): Habit => ({ id: 'h', name: 'x', color: '', weekdays, log, order: 0, updatedAt: 0 });
  it('počítá série a dnešek nepřerušuje', () => {
    expect(habitStreak(h(['2026-12-12', '2026-12-13']), '2026-12-14')).toBe(2);
    expect(habitStreak(h(['2026-12-12', '2026-12-13', '2026-12-14']), '2026-12-14')).toBe(3);
    expect(habitStreak(h(['2026-12-11', '2026-12-13']), '2026-12-14')).toBe(1);
  });
  it('dny mimo plán přeskakuje', () => {
    // jen pondělí (0) a pátek (4): 11. 12. pá, 7. 12. po
    expect(habitStreak(h(['2026-12-07', '2026-12-11'], [0, 4]), '2026-12-13')).toBe(2);
  });
});
