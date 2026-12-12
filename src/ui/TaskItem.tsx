import { formatDate, formatDuration } from '../lib/dates';
import { describeRecurrence } from '../lib/recurrence';
import { toggleDone } from '../lib/tasks';
import type { Project, Task } from '../lib/types';
import { db } from '../lib/db';
import { toast, usePhotoUrl } from './hooks';

const PRIORITY_COLORS: Record<number, string> = { 1: 'var(--p1)', 2: 'var(--p2)', 3: 'var(--p3)', 4: 'var(--muted)' };

export function TaskItem({
  task,
  project,
  today,
  showDate = true,
  onOpen,
}: {
  task: Task;
  project?: Project;
  today: string;
  showDate?: boolean;
  onOpen: (id: string) => void;
}) {
  const thumb = usePhotoUrl(task.photoIds[0]);
  const overdue = !task.done && task.dueDate && task.dueDate < today;

  async function onCheck(e: React.MouseEvent) {
    e.stopPropagation();
    const res = await toggleDone(task);
    if (res === 'rescheduled') {
      const t = await db.tasks.get(task.id);
      toast(`Hotovo. Další termín: ${t?.dueDate ? formatDate(t.dueDate, today) : '—'}`);
    } else if (res === 'done') {
      toast('Hotovo ✓', { label: 'Zpět', run: () => void toggleDone({ ...task, done: true }) });
    }
  }

  return (
    <li className={`task ${task.done ? 'is-done' : ''}`} onClick={() => onOpen(task.id)}>
      <button
        className="check"
        style={{ borderColor: PRIORITY_COLORS[task.priority], color: PRIORITY_COLORS[task.priority] }}
        aria-label={task.done ? 'Označit jako nehotové' : 'Označit jako hotové'}
        onClick={onCheck}
      >
        {task.done ? '✓' : ''}
      </button>
      <div className="task-body">
        <div className="task-title">{task.title || <em>(bez názvu)</em>}</div>
        <div className="task-meta">
          {showDate && task.dueDate && (
            <span className={overdue ? 'overdue' : ''}>📅 {formatDate(task.dueDate, today)}</span>
          )}
          {task.dueTime && (
            <span>
              🕒 {task.dueTime}
              {task.durationMin ? ` · ${formatDuration(task.durationMin)}` : ''}
            </span>
          )}
          {task.recurrence && <span title={describeRecurrence(task.recurrence)}>🔁</span>}
          {!!task.subtasks?.length && (
            <span title="Podúkoly">
              ☑ {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
            </span>
          )}
          {task.placeId && <span title="Připomínka podle místa">📍</span>}
          {task.calendarEventId && <span title="V Google Kalendáři">🗓️</span>}
          {task.links.length > 0 && <span>🔗 {task.links.length}</span>}
          {task.photoIds.length > 0 && <span>📷 {task.photoIds.length}</span>}
          {task.notes && <span title={task.notes}>📝</span>}
          {task.labels.map((l) => (
            <span key={l} className="label">
              @{l}
            </span>
          ))}
          {project && (
            <span className="project-chip">
              <i style={{ background: project.color }} />
              {project.name}
            </span>
          )}
        </div>
      </div>
      {thumb && <img className="task-thumb" src={thumb} alt="" />}
    </li>
  );
}
