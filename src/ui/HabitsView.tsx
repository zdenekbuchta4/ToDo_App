import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { addDays, fromISODate, WEEKDAYS_SHORT, weekdayMon0 } from '../lib/dates';
import { db } from '../lib/db';
import { createHabit, deleteHabit, habitDue, habitStreak, toggleHabitDay } from '../lib/habits';
import type { Habit } from '../lib/types';
import { askConfirm } from './dialog';

export function useHabits(): Habit[] {
  return useLiveQuery(async () => (await db.habits.filter((h) => !h.deleted).toArray()).sort((a, b) => a.order - b.order), [], []);
}

export function HabitsView({ today }: { today: string }) {
  const habits = useHabits();
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>([]);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await createHabit(name, days);
    setName('');
    setDays([]);
  }

  return (
    <div className="habits">
      <form className="habit-add" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nový návyk, např. „10 minut čtení“" />
        <div className="weekdays" title="Ve které dny (nic = každý den)">
          {WEEKDAYS_SHORT.map((d, i) => (
            <button type="button" key={d} className={days.includes(i) ? 'on' : ''} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i].sort()))}>
              {d}
            </button>
          ))}
        </div>
        <button className="btn primary" disabled={!name.trim()}>
          Přidat
        </button>
      </form>

      {habits.length === 0 ? (
        <p className="empty">Zatím žádné návyky. Přidejte první – třeba pitný režim, cvičení nebo čtení.</p>
      ) : (
        <div className="habit-list">
          <div className="habit-days">
            {week.map((d) => (
              <span key={d} className={d === today ? 'today' : ''}>
                {WEEKDAYS_SHORT[weekdayMon0(d)]}
                <small>{fromISODate(d).getDate()}.</small>
              </span>
            ))}
          </div>
          {habits.map((h) => {
            const streak = habitStreak(h, today);
            return (
              <div key={h.id} className="habit">
                <div className="habit-head">
                  <i className="dot" style={{ background: h.color }} />
                  <span className="habit-title">
                    {h.name}
                    {h.weekdays.length > 0 && <small className="muted"> · {h.weekdays.map((d) => WEEKDAYS_SHORT[d]).join(' ')}</small>}
                  </span>
                  <span className="streak" title="Série splnění v řadě">
                    🔥 {streak}
                  </span>
                  <button className="icon-btn small habit-del" onClick={async () => (await askConfirm(`Smazat návyk „${h.name}“?`)) && void deleteHabit(h.id)} aria-label="Smazat návyk">
                    🗑️
                  </button>
                </div>
                <div className="habit-days">
                  {week.map((d) => {
                    const done = h.log.includes(d);
                    const due = habitDue(h, d);
                    return (
                      <button
                        key={d}
                        className={`habit-cell ${done ? 'done' : ''} ${due ? '' : 'rest'}`}
                        style={done ? { background: h.color, borderColor: h.color } : undefined}
                        onClick={() => void toggleHabitDay(h, d)}
                        aria-label={`${h.name} ${d} ${done ? 'splněno' : 'nesplněno'}`}
                      >
                        {done ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
