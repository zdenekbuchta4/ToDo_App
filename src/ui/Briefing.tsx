import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { addDays, formatDate, formatDuration, timeOf, toISODate } from '../lib/dates';
import { db, getMeta, setMeta } from '../lib/db';
import { busyIntervals, freeSlots, planTasks, toHHMM, workWindow, type PlanItem } from '../lib/planner';
import { getSettings, useSettings } from '../lib/settings';
import { updateTask } from '../lib/tasks';
import type { CalEvent, Task } from '../lib/types';
import { toast } from './hooks';

function dayFacts(date: string, tasks: Task[], events: CalEvent[]) {
  const s = getSettings();
  const dayTasks = tasks.filter((t) => !t.done && t.dueDate === date);
  const overdue = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < date);
  const dayEvents = events.filter((e) => !e.todoTaskId && (e.allDay ? e.startDate! <= date && date < e.endDate! : toISODate(new Date(e.start)) === date));
  const timed = dayEvents.filter((e) => !e.allDay);
  const win = workWindow(date, s.workStart, s.workEnd);
  const slots = win ? freeSlots(busyIntervals(date, events, tasks, s.defaultDurationMin), win.start, win.end) : [];
  const freeMin = slots.reduce((a, x) => a + x.end - x.start, 0);
  const biggest = slots.reduce<{ start: number; end: number } | null>((b, x) => (!b || x.end - x.start > b.end - b.start ? x : b), null);
  const unscheduled = [...overdue, ...dayTasks].filter((t) => !t.dueTime);
  return { dayTasks, overdue, dayEvents, timed, freeMin, biggest, unscheduled };
}

/** Přehled dne nahoře v Dnes: počty, volno, tlačítka Naplánovat den a ✨ shrnutí. */
export function Briefing({ today, tasks, events }: { today: string; tasks: Task[]; events: CalEvent[] }) {
  const settings = useSettings();
  const f = useMemo(() => dayFacts(today, tasks, events), [today, tasks, events]);
  const cached = useLiveQuery(() => getMeta<{ date: string; text: string } | null>('briefing', null), [], null);
  const [busy, setBusy] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const aiText = cached?.date === today ? cached.text : '';

  async function summarize() {
    setBusy(true);
    const ai = await import('../lib/ai');
    try {
      const projects = await db.projects.toArray();
      const pn = (id?: string) => projects.find((p) => p.id === id)?.name;
      const line = (t: Task) =>
        `- ${t.title}${t.dueTime ? ` (${t.dueTime}${t.durationMin ? `, ${t.durationMin} min` : ''})` : ''}${t.priority < 4 ? ` [P${t.priority}]` : ''}${pn(t.projectId) ? ` #${pn(t.projectId)}` : ''}${t.dueDate && t.dueDate < today ? ` – po termínu od ${t.dueDate}` : ''}`;
      const ctx = [
        `Pracovní doba: ${settings.workStart}–${settings.workEnd}. Volno v pracovní době celkem ${f.freeMin} min${f.biggest ? `, největší blok ${toHHMM(f.biggest.start)}–${toHHMM(f.biggest.end)}` : ''}.`,
        `Události v kalendáři dnes:\n${f.dayEvents.map((e) => `- ${e.title} (${e.allDay ? 'celý den' : `${timeOf(new Date(e.start))}–${timeOf(new Date(e.end))}`})`).join('\n') || '- žádné'}`,
        `Úkoly na dnes:\n${f.dayTasks.map(line).join('\n') || '- žádné'}`,
        `Úkoly po termínu:\n${f.overdue.slice(0, 20).map(line).join('\n') || '- žádné'}`,
      ].join('\n\n');
      const text = await ai.aiBriefing(ctx, settings.anthropicKey);
      await setMeta('briefing', { date: today, text });
    } catch (e) {
      toast(ai.describeAiError(e));
    } finally {
      setBusy(false);
    }
  }

  const parts = [
    f.dayTasks.length ? `${f.dayTasks.length} úkol${f.dayTasks.length === 1 ? '' : f.dayTasks.length < 5 ? 'y' : 'ů'}` : 'žádné úkoly',
    f.timed.length ? `${f.timed.length} událost${f.timed.length === 1 ? '' : f.timed.length < 5 ? 'i' : 'í'}${f.timed[0] ? ` (první v ${timeOf(new Date(f.timed[0].start))})` : ''}` : null,
    f.overdue.length ? `${f.overdue.length} po termínu` : null,
  ].filter(Boolean);

  return (
    <div className="briefing">
      <div className="briefing-line">
        <span>{parts.join(' · ')}</span>
        {f.freeMin > 0 && (
          <span className="muted">
            Volno {formatDuration(f.freeMin)}
            {f.biggest && f.biggest.end - f.biggest.start >= 30 ? `, nejdelší ${toHHMM(f.biggest.start)}–${toHHMM(f.biggest.end)}` : ''}
          </span>
        )}
      </div>
      {aiText && <p className="briefing-ai">✨ {aiText}</p>}
      <div className="row">
        {f.unscheduled.length > 0 && (
          <button className="btn small" onClick={() => setPlanOpen(true)}>
            🗓️ Naplánovat den ({f.unscheduled.length})
          </button>
        )}
        {settings.anthropicKey && (
          <button className="btn small" disabled={busy} onClick={() => void summarize()}>
            {busy ? 'Připravuji…' : aiText ? '✨ Obnovit shrnutí' : '✨ Shrnutí dne'}
          </button>
        )}
      </div>
      {planOpen && <PlanDialog today={today} tasks={tasks} events={events} onClose={() => setPlanOpen(false)} />}
    </div>
  );
}

/** Návrh rozvrhu: úkoly bez času (dnešní + po termínu) do volných oken. */
export function PlanDialog({ today, tasks, events, onClose }: { today: string; tasks: Task[]; events: CalEvent[]; onClose: () => void }) {
  const s = useSettings();
  const [day, setDay] = useState(today);
  const candidates = useMemo(() => tasks.filter((t) => !t.done && !t.deleted && !t.dueTime && t.dueDate && t.dueDate <= day), [tasks, day]);
  const result = useMemo(() => {
    const win = workWindow(day, s.workStart, s.workEnd);
    const slots = win ? freeSlots(busyIntervals(day, events, tasks, s.defaultDurationMin), win.start, win.end) : [];
    return planTasks(candidates, slots, s.defaultDurationMin);
  }, [day, candidates, events, tasks, s]);
  const [skip, setSkip] = useState<Set<string>>(new Set());

  async function apply() {
    const chosen = result.plan.filter((p: PlanItem) => !skip.has(p.taskId));
    for (const p of chosen) {
      const t = tasks.find((x) => x.id === p.taskId)!;
      await updateTask(p.taskId, {
        dueDate: day,
        dueTime: p.start,
        durationMin: t.durationMin ?? p.durationMin,
        reminderMin: t.reminderMin ?? (s.defaultReminderMin >= 0 ? s.defaultReminderMin : undefined),
      });
    }
    toast(`Naplánováno úkolů: ${chosen.length}`);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Naplánovat den">
        <header className="modal-head">
          <h2>Naplánovat den</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>
        <div className="seg">
          <button className={day === today ? 'on' : ''} onClick={() => setDay(today)}>
            Dnes
          </button>
          <button className={day !== today ? 'on' : ''} onClick={() => setDay(addDays(today, 1))}>
            Zítra
          </button>
        </div>
        <p className="hint">
          Úkoly bez času rozvrhnu do volných míst mezi událostmi v pracovní době {s.workStart}–{s.workEnd} (lze změnit v Nastavení).
          Úkoly bez zadané délky počítám na {s.defaultDurationMin} min.
        </p>
        {result.plan.length === 0 ? (
          <p className="empty">{candidates.length ? 'Pro tyto úkoly už není v pracovní době volno.' : 'Nejsou tu žádné úkoly bez času.'}</p>
        ) : (
          <ul className="drafts">
            {result.plan.map((p) => (
              <li key={p.taskId} className={skip.has(p.taskId) ? 'off' : ''}>
                <input
                  type="checkbox"
                  checked={!skip.has(p.taskId)}
                  onChange={() =>
                    setSkip((x) => {
                      const n = new Set(x);
                      if (n.has(p.taskId)) n.delete(p.taskId);
                      else n.add(p.taskId);
                      return n;
                    })
                  }
                />
                <div className="plan-line">
                  <b>
                    {p.start}–{toHHMM(Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)) + p.durationMin)}
                  </b>{' '}
                  {p.title}
                </div>
              </li>
            ))}
          </ul>
        )}
        {result.unplaced.length > 0 && (
          <p className="muted">
            Nevešlo se: {result.unplaced.map((t) => t.title).join(', ')}
          </p>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            Zrušit
          </button>
          <button className="btn primary" disabled={!result.plan.some((p) => !skip.has(p.taskId))} onClick={() => void apply()}>
            Uložit plán {day === today ? 'na dnes' : `na ${formatDate(day, today).toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}
