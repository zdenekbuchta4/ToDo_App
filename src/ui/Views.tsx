import { addDays, formatLongDate, timeOf, toISODate } from '../lib/dates';
import { fold, sortTasks } from '../lib/tasks';
import type { CalEvent, Project, Task } from '../lib/types';
import { TaskItem } from './TaskItem';
import { Briefing } from './Briefing';
import { UPCOMING_RANGES, saveSettings, useSettings } from '../lib/settings';

interface Common {
  tasks: Task[];
  projects: Project[];
  events: CalEvent[];
  today: string;
  onOpen: (id: string) => void;
}

function projectOf(projects: Project[], id?: string) {
  return id ? projects.find((p) => p.id === id) : undefined;
}

function EventItem({ ev }: { ev: CalEvent }) {
  const time = ev.allDay ? 'celý den' : `${timeOf(new Date(ev.start))}–${timeOf(new Date(ev.end))}`;
  return (
    <li className="event">
      <span className="event-bar" style={{ background: ev.color ?? 'var(--accent)' }} />
      <div className="task-body">
        <div className="task-title">{ev.title}</div>
        <div className="task-meta">
          <span>🗓️ {time}</span>
          {ev.location && <span>📍 {ev.location}</span>}
        </div>
      </div>
      {ev.htmlLink && (
        <a className="icon-btn small" href={ev.htmlLink} target="_blank" rel="noopener noreferrer" title="Otevřít v Google Kalendáři" onClick={(e) => e.stopPropagation()}>
          ↗
        </a>
      )}
    </li>
  );
}

/** Události daného dne (bez těch, které jsou úkoly z této aplikace). */
function eventsOn(events: CalEvent[], date: string): CalEvent[] {
  return events.filter((ev) => {
    if (ev.todoTaskId) return false;
    if (ev.allDay) return ev.startDate! <= date && date < ev.endDate!;
    return toISODate(new Date(ev.start)) === date;
  });
}

/** Časová osa dne: celodenní události, pak události a úkoly s časem podle času, nakonec úkoly bez času. */
function DayTimeline({ date, tasks, events, projects, today, onOpen, showProject = true }: Common & { date: string; showProject?: boolean }) {
  const dayTasks = tasks.filter((t) => !t.done && t.dueDate === date);
  const dayEvents = eventsOn(events, date);
  const allDay = dayEvents.filter((e) => e.allDay);
  type Row = { at: string; node: React.ReactNode; key: string };
  const timed: Row[] = [
    ...dayEvents.filter((e) => !e.allDay).map((ev) => ({ at: timeOf(new Date(ev.start)), key: 'e' + ev.id, node: <EventItem key={'e' + ev.id} ev={ev} /> })),
    ...dayTasks
      .filter((t) => t.dueTime)
      .map((t) => ({
        at: t.dueTime!,
        key: 't' + t.id,
        node: <TaskItem key={'t' + t.id} task={t} project={showProject ? projectOf(projects, t.projectId) : undefined} today={today} showDate={false} onOpen={onOpen} />,
      })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key < b.key ? -1 : 1));
  const untimed = dayTasks.filter((t) => !t.dueTime).sort(sortTasks);

  if (!allDay.length && !timed.length && !untimed.length) return <p className="empty-day">Nic naplánováno</p>;
  return (
    <ul className="list">
      {allDay.map((ev) => (
        <EventItem key={ev.id} ev={ev} />
      ))}
      {timed.map((r) => r.node)}
      {untimed.map((t) => (
        <TaskItem key={t.id} task={t} project={showProject ? projectOf(projects, t.projectId) : undefined} today={today} showDate={false} onOpen={onOpen} />
      ))}
    </ul>
  );
}

export function TodayView(props: Common) {
  const { tasks, today, projects, onOpen } = props;
  const overdue = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < today).sort(sortTasks);
  const doneToday = tasks.filter((t) => t.done && t.doneAt && toISODate(new Date(t.doneAt)) === today);
  return (
    <>
      <Briefing today={today} tasks={tasks} events={props.events} />
      {overdue.length > 0 && (
        <section>
          <h2 className="group overdue">Po termínu</h2>
          <ul className="list">
            {overdue.map((t) => (
              <TaskItem key={t.id} task={t} project={projectOf(projects, t.projectId)} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="group">{formatLongDate(today)}</h2>
        <DayTimeline {...props} date={today} />
      </section>
      {doneToday.length > 0 && (
        <details className="done-today">
          <summary>Dnes hotovo ({doneToday.length})</summary>
          <ul className="list">
            {doneToday.map((t) => (
              <TaskItem key={t.id} task={t} today={today} showDate={false} onOpen={onOpen} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** Má den v přehledu něco k zobrazení (nehotový úkol nebo událost)? */
function hasAgenda(tasks: Task[], events: CalEvent[], date: string): boolean {
  return tasks.some((t) => !t.done && t.dueDate === date) || eventsOn(events, date).length > 0;
}

export function UpcomingView(props: Common) {
  const { tasks, events, today, projects, onOpen } = props;
  const { upcomingDays, upcomingHideEmpty } = useSettings();
  const range = upcomingDays > 0 ? upcomingDays : 14;
  const all = Array.from({ length: range }, (_, i) => addDays(today, i + 1));
  const horizon = all[all.length - 1];
  const days = upcomingHideEmpty ? all.filter((d) => hasAgenda(tasks, events, d)) : all;
  const later = tasks.filter((t) => !t.done && t.dueDate && t.dueDate > horizon).sort(sortTasks);

  function setRange(r: number) {
    saveSettings({ upcomingDays: r });
    // události z Kalendáře se běžně stahují na 30 dní – delší okno je potřeba dotáhnout
    if (r > 30) void import('../lib/sync').then((m) => m.syncNow());
  }

  return (
    <>
      <div className="row upcoming-filters">
        <div className="seg" role="group" aria-label="Časové okno">
          {UPCOMING_RANGES.map((r) => (
            <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>
              {r} dní
            </button>
          ))}
        </div>
        <label className="hide-empty">
          <input type="checkbox" checked={upcomingHideEmpty} onChange={(e) => saveSettings({ upcomingHideEmpty: e.target.checked })} />
          Skrýt prázdné dny
        </label>
      </div>
      {days.map((d) => (
        <section key={d}>
          <h2 className="group">{formatLongDate(d)}</h2>
          <DayTimeline {...props} date={d} />
        </section>
      ))}
      {upcomingHideEmpty && days.length === 0 && <Empty text={`V příštích ${range} dnech nic není.`} />}
      {later.length > 0 && (
        <section>
          <h2 className="group">Později</h2>
          <ul className="list">
            {later.map((t) => (
              <TaskItem key={t.id} task={t} project={projectOf(projects, t.projectId)} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Seznam aktivních úkolů; s `projectId` jen daný projekt, jinak seskupené podle projektu. */
export function ListView({ tasks, projects, today, onOpen, projectId }: Common & { projectId?: string | null }) {
  const active = tasks.filter((t) => !t.done).sort(sortTasks);
  if (projectId !== undefined) {
    const list = active.filter((t) => (t.projectId ?? null) === projectId);
    return list.length ? (
      <ul className="list">
        {list.map((t) => (
          <TaskItem key={t.id} task={t} today={today} onOpen={onOpen} />
        ))}
      </ul>
    ) : (
      <Empty text="Žádné úkoly. Přidáte je v poli dole." />
    );
  }
  const groups: { name: string; color?: string; items: Task[] }[] = [
    { name: 'Bez projektu', items: active.filter((t) => !t.projectId || !projects.some((p) => p.id === t.projectId)) },
    ...projects.map((p) => ({ name: p.name, color: p.color, items: active.filter((t) => t.projectId === p.id) })),
  ].filter((g) => g.items.length);
  if (!groups.length) return <Empty text="Všechno hotovo 🎉" />;
  return (
    <>
      {groups.map((g) => (
        <section key={g.name}>
          <h2 className="group">
            {g.color && <i className="dot" style={{ background: g.color }} />}
            {g.name} <span className="count">{g.items.length}</span>
          </h2>
          <ul className="list">
            {g.items.map((t) => (
              <TaskItem key={t.id} task={t} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function DoneView({ tasks, projects, today, onOpen }: Common) {
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 200);
  if (!done.length) return <Empty text="Zatím nic hotového." />;
  return (
    <ul className="list">
      {done.map((t) => (
        <TaskItem key={t.id} task={t} project={projectOf(projects, t.projectId)} today={today} onOpen={onOpen} />
      ))}
    </ul>
  );
}

export function SearchView({ tasks, projects, today, onOpen, query }: Common & { query: string }) {
  const q = fold(query);
  const found = tasks
    .filter((t) => fold(t.title).includes(q) || fold(t.notes).includes(q) || t.labels.some((l) => fold(l).includes(q)) || t.links.some((l) => l.url.toLowerCase().includes(q)))
    .sort((a, b) => Number(a.done) - Number(b.done) || sortTasks(a, b));
  if (!found.length) return <Empty text={`Nic nenalezeno pro „${query}“.`} />;
  return (
    <ul className="list">
      {found.map((t) => (
        <TaskItem key={t.id} task={t} project={projectOf(projects, t.projectId)} today={today} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
