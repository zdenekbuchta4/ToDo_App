import { addDays, formatLongDate, timeOf, toISODate } from '../lib/dates';
import { fold, sortTasks } from '../lib/tasks';
import type { CalEvent, Project, Task } from '../lib/types';
import { TaskItem } from './TaskItem';
import { Briefing } from './Briefing';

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

export function UpcomingView(props: Common) {
  const { tasks, today, projects, onOpen } = props;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1));
  const horizon = days[days.length - 1];
  const later = tasks.filter((t) => !t.done && t.dueDate && t.dueDate > horizon).sort(sortTasks);
  return (
    <>
      {days.map((d) => (
        <section key={d}>
          <h2 className="group">{formatLongDate(d)}</h2>
          <DayTimeline {...props} date={d} />
        </section>
      ))}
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
      <Empty text="Žádné úkoly. Přidejte první nahoře." />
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
