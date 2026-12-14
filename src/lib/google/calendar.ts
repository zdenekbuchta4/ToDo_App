import { addDays, combine, timeOf, toISODate, todayISO } from '../dates';
import { db, getMeta, setMeta } from '../db';
import { getSettings } from '../settings';
import type { CalEvent, Task } from '../types';
import { GoogleApiError, gfetch, gjson } from './auth';

const API = 'https://www.googleapis.com/calendar/v3';
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export interface CalendarInfo {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole: string;
}

export async function listCalendars(): Promise<CalendarInfo[]> {
  const res = await gjson<{ items: CalendarInfo[] }>(`${API}/users/me/calendarList?minAccessRole=reader`);
  await setMeta('calendars', res.items);
  return res.items;
}

// ---------------------------------------------------------------------------
// Úkol → událost
// ---------------------------------------------------------------------------

/** Má úkol mít událost v kalendáři? */
export function wantsEvent(t: Task): boolean {
  if (t.deleted || !t.dueDate) return false;
  if (!t.dueTime && !getSettings().syncDateOnly) return false;
  return true;
}

/** Otisk polí, která se propisují do kalendáře. */
export function calendarHash(t: Task): string {
  if (!wantsEvent(t)) return 'none';
  return JSON.stringify([
    getSettings().writeCalendarId,
    t.title,
    t.notes,
    t.dueDate,
    t.dueTime ?? '',
    t.durationMin ?? 0,
    t.reminderMin ?? -1,
    t.done,
    t.links.map((l) => l.url),
  ]);
}

export function needsCalendarPush(t: Task): boolean {
  const h = calendarHash(t);
  if (t.calHash === h) return false;
  if (t.calHash === 'detached:' + h) return false; // uživatel událost v kalendáři smazal
  if (h === 'none' && !t.calendarEventId) return false;
  return true;
}

function eventBody(t: Task) {
  const s = getSettings();
  const desc = [t.notes, ...t.links.map((l) => (l.title ? `${l.title}: ${l.url}` : l.url))]
    .filter(Boolean)
    .join('\n\n');
  const body: any = {
    summary: (t.done ? '✓ ' : '') + t.title,
    description: (desc ? desc + '\n\n' : '') + '— úkol z aplikace Úkoly',
    extendedProperties: { private: { todoApp: '1', todoTaskId: t.id } },
    reminders:
      !t.done && t.dueTime && (t.reminderMin ?? -1) >= 0
        ? { useDefault: false, overrides: [{ method: 'popup', minutes: t.reminderMin }] }
        : { useDefault: false, overrides: [] },
  };
  if (t.dueTime) {
    const start = combine(t.dueDate!, t.dueTime);
    const end = new Date(start.getTime() + (t.durationMin || s.defaultDurationMin) * 60_000);
    body.start = { dateTime: start.toISOString(), timeZone: TZ };
    body.end = { dateTime: end.toISOString(), timeZone: TZ };
    body.transparency = 'opaque';
  } else {
    body.start = { date: t.dueDate };
    body.end = { date: addDays(t.dueDate!, 1) };
    body.transparency = 'transparent';
  }
  return body;
}

async function findEventForTask(calendarId: string, taskId: string): Promise<string | undefined> {
  const q = new URLSearchParams({ privateExtendedProperty: `todoTaskId=${taskId}`, maxResults: '5' });
  const res = await gjson<{ items: any[] }>(`${API}/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
  return res.items.find((e) => e.status !== 'cancelled')?.id;
}

async function deleteEvent(calendarId: string, eventId: string): Promise<void> {
  const res = await gfetch(`${API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
  // 400 = neplatné id (např. kalendář z jiného účtu) – stará událost tam tedy není, není co mazat
  if (!res.ok && res.status !== 400 && res.status !== 404 && res.status !== 410) {
    throw new GoogleApiError(res.status, `Smazání události selhalo (${res.status}${await errorDetail(res)})`);
  }
}

/** Text chyby z odpovědi Google API (pro přesnou hlášku). */
async function errorDetail(res: Response): Promise<string> {
  try {
    const msg = (await res.json())?.error?.message;
    return msg ? `: ${msg}` : '';
  } catch {
    return '';
  }
}

/** Zapíše / aktualizuje / smaže událost podle stavu úkolu. Vrací změny, které se mají uložit do úkolu. */
export async function pushTaskToCalendar(t: Task): Promise<Partial<Task>> {
  const target = getSettings().writeCalendarId;
  const hash = calendarHash(t);

  // Úkol už událost mít nemá, nebo se změnil cílový kalendář → smazat starou
  if (t.calendarEventId && (!wantsEvent(t) || (t.calendarId && t.calendarId !== target))) {
    await deleteEvent(t.calendarId ?? target, t.calendarEventId);
    if (!wantsEvent(t)) return { calendarEventId: undefined, calendarId: undefined, calHash: hash };
    t = { ...t, calendarEventId: undefined };
  }
  if (!wantsEvent(t)) return { calHash: hash };

  const cal = encodeURIComponent(target);
  const body = JSON.stringify(eventBody(t));
  const headers = { 'Content-Type': 'application/json' };
  let eventId = t.calendarEventId ?? (await findEventForTask(target, t.id));

  if (eventId) {
    const res = await gfetch(`${API}/calendars/${cal}/events/${encodeURIComponent(eventId)}`, { method: 'PATCH', headers, body });
    // 400/404/410: událost s tímto id v cílovém kalendáři není (smazaná nebo z jiného kalendáře) → založit novou
    if (res.status === 400 || res.status === 404 || res.status === 410) eventId = undefined;
    else if (!res.ok) throw new GoogleApiError(res.status, `Úprava události selhala (${res.status}${await errorDetail(res)})`);
    else {
      const ev = await res.json();
      if (ev.status === 'cancelled') eventId = undefined;
    }
  }
  if (!eventId) {
    const ev = await gjson<{ id: string }>(`${API}/calendars/${cal}/events`, { method: 'POST', headers, body });
    eventId = ev.id;
  }
  return { calendarEventId: eventId, calendarId: target, calHash: hash };
}

// ---------------------------------------------------------------------------
// Událost → úkol (posunutí nebo smazání v Google Kalendáři)
// ---------------------------------------------------------------------------

/** Projde události z aplikace změněné od posledně a promítne přesuny zpět do úkolů. */
export async function pullCalendarChanges(): Promise<number> {
  const target = getSettings().writeCalendarId;
  const startedAt = Date.now();
  // Google dovolí ptát se na změny jen pár dní zpátky (jinak vrací 410) → nejvýš 7 dní.
  const stored = await getMeta<number | null>('calPullAt', null);
  const last = Math.max(stored ?? startedAt - 86400_000, startedAt - 7 * 86400_000);
  let changed = 0;
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({
      privateExtendedProperty: 'todoApp=1',
      updatedMin: new Date(last - 120_000).toISOString(),
      showDeleted: 'true',
      maxResults: '250',
    });
    if (pageToken) q.set('pageToken', pageToken);
    let res: { items: any[]; nextPageToken?: string };
    try {
      res = await gjson(`${API}/calendars/${encodeURIComponent(target)}/events?${q}`);
    } catch (e) {
      if (e instanceof GoogleApiError && e.status === 410) {
        // Příliš staré okno změn – začneme sledovat od teď.
        await setMeta('calPullAt', startedAt);
        return changed;
      }
      throw e;
    }
    for (const ev of res.items) {
      const taskId = ev.extendedProperties?.private?.todoTaskId;
      if (!taskId) continue;
      const task = await db.tasks.get(taskId);
      if (!task || task.deleted || task.calendarEventId !== ev.id) continue;
      // Úkol byl mezitím změněn v aplikaci → má přednost aplikace
      if (task.calHash !== calendarHash(task)) continue;

      if (ev.status === 'cancelled') {
        const patch = { calendarEventId: undefined, calendarId: undefined };
        const next = { ...task, ...patch };
        await db.tasks.update(task.id, { ...patch, calHash: 'detached:' + calendarHash(next), updatedAt: Date.now() });
        changed++;
        continue;
      }
      const patch: Partial<Task> = {};
      if (ev.start?.dateTime) {
        const start = new Date(ev.start.dateTime);
        const end = new Date(ev.end?.dateTime ?? start);
        const date = toISODate(start);
        const time = timeOf(start);
        const dur = Math.round((end.getTime() - start.getTime()) / 60_000);
        if (date !== task.dueDate) patch.dueDate = date;
        if (time !== task.dueTime) patch.dueTime = time;
        if (dur > 0 && dur !== (task.durationMin || getSettings().defaultDurationMin)) patch.durationMin = dur;
      } else if (ev.start?.date && ev.start.date !== task.dueDate) {
        patch.dueDate = ev.start.date;
        if (task.dueTime) patch.dueTime = undefined;
      }
      const title = String(ev.summary ?? '').replace(/^✓\s*/, '').trim();
      if (title && title !== task.title) patch.title = title;
      if (Object.keys(patch).length) {
        const next = { ...task, ...patch };
        await db.tasks.update(task.id, { ...patch, calHash: calendarHash(next), updatedAt: Date.now() });
        changed++;
      }
    }
    pageToken = res.nextPageToken;
  } while (pageToken);
  await setMeta('calPullAt', startedAt);
  return changed;
}

// ---------------------------------------------------------------------------
// Události pro zobrazení (Dnes / Nadcházející)
// ---------------------------------------------------------------------------

export async function refreshEvents(daysBack = 1, minDaysAhead = 30): Promise<void> {
  const s = getSettings();
  // aspoň tak daleko, kam sahá okno přehledu Nadcházející
  const daysAhead = Math.max(minDaysAhead, (s.upcomingDays || 0) + 1);
  const from = addDays(todayISO(), -daysBack);
  const to = addDays(todayISO(), daysAhead);
  const timeMin = combine(from).toISOString();
  const timeMax = combine(to).toISOString();
  const calendars = await getMeta<CalendarInfo[]>('calendars', []);
  const colorOf = (id: string) =>
    calendars.find((c) => c.id === id || (id === 'primary' && c.primary))?.backgroundColor;

  const all: CalEvent[] = [];
  for (const calendarId of s.showCalendarIds) {
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
      if (pageToken) q.set('pageToken', pageToken);
      let res: { items: any[]; nextPageToken?: string };
      try {
        res = await gjson(`${API}/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
      } catch (e) {
        // kalendář, který už není dostupný, nesmí zablokovat ostatní
        if (!(e instanceof GoogleApiError) || ![400, 403, 404].includes(e.status)) throw e;
        console.warn('Kalendář nejde načíst', calendarId, e);
        break;
      }
      for (const ev of res.items) {
        if (ev.status === 'cancelled') continue;
        const allDay = !!ev.start?.date;
        const start = allDay ? combine(ev.start.date) : new Date(ev.start.dateTime);
        const end = allDay ? combine(ev.end.date) : new Date(ev.end?.dateTime ?? ev.start.dateTime);
        all.push({
          id: `${calendarId}|${ev.id}`,
          calendarId,
          eventId: ev.id,
          title: ev.summary ?? '(bez názvu)',
          start: start.getTime(),
          end: end.getTime(),
          allDay,
          startDate: allDay ? ev.start.date : undefined,
          endDate: allDay ? ev.end.date : undefined,
          color: colorOf(calendarId),
          location: ev.location,
          htmlLink: ev.htmlLink,
          todoTaskId: ev.extendedProperties?.private?.todoTaskId,
        });
      }
      pageToken = res.nextPageToken;
    } while (pageToken);
  }
  await db.transaction('rw', db.events, async () => {
    await db.events.clear();
    await db.events.bulkPut(all);
  });
}
