import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { toISODate, timeOf } from '../lib/dates';
import { db } from '../lib/db';
import { FOCUS_MIN, pauseFocus, remainingMs, resumeFocus, startFocus, stopFocus, useFocus, type FocusState } from '../lib/focus';
import { sortTasks } from '../lib/tasks';
import type { Task } from '../lib/types';

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Malý ukazatel běžícího Pomodora v horní liště. */
export function FocusBadge({ onClick }: { onClick: () => void }) {
  const f = useFocus();
  const now = useNow(f.phase !== 'idle');
  if (f.phase === 'idle') return null;
  return (
    <button className={`focus-badge ${f.phase}`} onClick={onClick} title={f.phase === 'focus' ? 'Soustředění' : 'Pauza'}>
      {f.phase === 'focus' ? '🍅' : '☕'} {mmss(remainingMs(f, now))}
      {f.pausedLeft !== undefined ? ' ⏸' : ''}
    </button>
  );
}

function Ring({ f, now }: { f: FocusState; now: number }) {
  const total = f.minutes * 60_000;
  const left = f.phase === 'idle' ? total : remainingMs(f, now);
  const p = f.phase === 'idle' ? 0 : 1 - left / total;
  const R = 90;
  const C = 2 * Math.PI * R;
  return (
    <svg className="ring" viewBox="0 0 220 220" role="img" aria-label={`Zbývá ${mmss(left)}`}>
      <circle cx="110" cy="110" r={R} className="ring-bg" />
      <circle cx="110" cy="110" r={R} className={`ring-fg ${f.phase}`} strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 110 110)" />
      <text x="110" y="118" textAnchor="middle" className="ring-time">
        {mmss(left)}
      </text>
      <text x="110" y="148" textAnchor="middle" className="ring-label">
        {f.phase === 'focus' ? 'soustředění' : f.phase === 'break' ? 'pauza' : 'připraveno'}
      </text>
    </svg>
  );
}

export function FocusView({ tasks, today, onOpen }: { tasks: Task[]; today: string; onOpen: (id: string) => void }) {
  const f = useFocus();
  const now = useNow(f.phase !== 'idle');
  const [taskId, setTaskId] = useState<string>(f.taskId ?? '');
  const [minutes, setMinutes] = useState(FOCUS_MIN);
  const sessions = useLiveQuery(() => db.focus.filter((s) => !s.deleted).toArray(), [], []);
  const todays = sessions.filter((s) => toISODate(new Date(s.start)) === today).sort((a, b) => b.start - a.start);
  const todayMin = todays.reduce((a, s) => a + s.minutes, 0);
  const candidates = tasks.filter((t) => !t.done && (!t.dueDate || t.dueDate <= today)).sort(sortTasks).slice(0, 50);
  const current = tasks.find((t) => t.id === f.taskId);

  return (
    <div className="focus">
      <Ring f={f} now={now} />
      {f.phase === 'idle' ? (
        <>
          <label className="stack">
            <span>Na čem budete pracovat?</span>
            <select value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">— bez úkolu —</option>
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
          <div className="seg center-row">
            {[15, 25, 50].map((m) => (
              <button key={m} className={minutes === m ? 'on' : ''} onClick={() => setMinutes(m)}>
                {m} min
              </button>
            ))}
          </div>
          <button className="btn primary big-btn" onClick={() => startFocus(taskId || undefined, minutes)}>
            ▶ Začít soustředění
          </button>
        </>
      ) : (
        <>
          {current && (
            <p className="center">
              <button className="link-btn" onClick={() => onOpen(current.id)}>
                {current.title}
              </button>
            </p>
          )}
          <div className="row center-row">
            {f.pausedLeft !== undefined ? (
              <button className="btn primary" onClick={resumeFocus}>
                ▶ Pokračovat
              </button>
            ) : (
              <button className="btn" onClick={pauseFocus}>
                ⏸ Pozastavit
              </button>
            )}
            <button className="btn" onClick={() => void stopFocus()}>
              ⏹ Ukončit
            </button>
          </div>
        </>
      )}
      <p className="muted center">
        Dnes soustředění: <b>{todayMin} min</b> ({todays.length} {todays.length === 1 ? 'blok' : todays.length < 5 && todays.length > 0 ? 'bloky' : 'bloků'}). Po 4 blocích následuje delší pauza.
      </p>
      {todays.length > 0 && (
        <ul className="list small-list">
          {todays.map((s) => (
            <li key={s.id} className="task">
              <span>🍅</span>
              <div className="task-body">
                <div className="task-title">{tasks.find((t) => t.id === s.taskId)?.title ?? 'Bez úkolu'}</div>
                <div className="task-meta">
                  {timeOf(new Date(s.start))} · {s.minutes} min
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
