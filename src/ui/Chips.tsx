import { formatDate, formatDuration } from '../lib/dates';
import type { ParsedTask } from '../lib/parse';
import { describeRecurrence } from '../lib/recurrence';
import { hostOf } from './create';

/** Náhled toho, co aplikace z textu rozpoznala. */
export function ParsedChips({ p, today, defaultDate }: { p: ParsedTask; today: string; defaultDate?: string }) {
  const date = p.dueDate ?? defaultDate;
  return (
    <div className="chips">
      {date && <span className="chip">📅 {formatDate(date, today)}</span>}
      {p.dueTime && <span className="chip">🕒 {p.dueTime}</span>}
      {p.durationMin && <span className="chip">⏱ {formatDuration(p.durationMin)}</span>}
      {p.recurrence && <span className="chip">🔁 {describeRecurrence(p.recurrence)}</span>}
      {p.priority && <span className={`chip prio-${p.priority}`}>⚑ P{p.priority}</span>}
      {p.project && <span className="chip"># {p.project}</span>}
      {p.labels.map((l) => (
        <span key={l} className="chip">
          @{l}
        </span>
      ))}
      {p.links.map((l) => (
        <span key={l} className="chip">
          🔗 {hostOf(l)}
        </span>
      ))}
    </div>
  );
}
