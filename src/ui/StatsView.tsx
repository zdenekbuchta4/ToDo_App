import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, fromISODate, toISODate, WEEKDAYS_SHORT, weekdayMon0 } from '../lib/dates';
import { db } from '../lib/db';
import { habitDue } from '../lib/habits';
import type { Task } from '../lib/types';
import { useHabits } from './HabitsView';

interface Bar {
  date: string;
  value: number;
}

/** Jednoduchý sloupcový graf jedné řady (jedna barva, popisky dnů, tooltip při najetí). */
/** Šířka prvku v px – graf se kreslí 1:1, aby písmo bylo čitelné i na telefonu. */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function BarChart({ data, unit, label }: { data: Bar[]; unit: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = 150;
  const top = 18;
  const bottom = 22;
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = W / data.length;
  const bw = Math.max(4, step - 2); // 2px mezera mezi sloupci
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const best = data.reduce((b, d, i) => (d.value > data[b].value ? i : b), 0);
  // při úzkém sloupci popisovat jen každý druhý (sudé od dneška) nebo sedmý den
  const every = step >= 22 ? 1 : step >= 11 ? 2 : 7;
  return (
    <figure className="chart">
      <figcaption>{label}</figcaption>
      <div ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} className="axis" />
        {data.map((d, i) => {
          const x = i * step + 1;
          const h = H - bottom - y(d.value);
          const isToday = i === data.length - 1;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={i * step} y={0} width={step} height={H} fill="transparent" />
              {d.value > 0 && <path className={`bar ${hover === i ? 'hot' : ''}`} d={roundedTop(x, y(d.value), bw, h, Math.min(4, bw / 2, h))} />}
              {(i === best && d.value > 0) || hover === i ? (
                <text x={x + bw / 2} y={y(d.value) - 4} textAnchor="middle" className="val">
                  {d.value}
                </text>
              ) : null}
              <text x={x + bw / 2} y={H - 6} textAnchor="middle" className={`tick ${isToday ? 'today' : ''}`}>
                {(data.length - 1 - i) % every === 0 ? (every === 7 ? `${fromISODate(d.date).getDate()}.` : WEEKDAYS_SHORT[weekdayMon0(d.date)]) : ''}
              </text>
            </g>
          );
        })}
      </svg>
      </div>
      <div className="chart-tip" aria-live="polite">
        {hover !== null ? `${fromISODate(data[hover].date).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric' })}: ${data[hover].value} ${unit}` : ' '}
      </div>
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function Tile({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="tile">
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
      {sub && <div className="tile-sub muted">{sub}</div>}
    </div>
  );
}

export function StatsView({ tasks, today }: { tasks: Task[]; today: string }) {
  const [range, setRange] = useState<7 | 14 | 28>(14);
  const [table, setTable] = useState(false);
  const focus = useLiveQuery(() => db.focus.filter((s) => !s.deleted).toArray(), [], []);
  const habits = useHabits();

  const days = useMemo(() => Array.from({ length: range }, (_, i) => addDays(today, i - range + 1)), [today, range]);
  const done = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) if (t.done && t.doneAt) m.set(toISODate(new Date(t.doneAt)), (m.get(toISODate(new Date(t.doneAt))) ?? 0) + 1);
    return days.map((date) => ({ date, value: m.get(date) ?? 0 }));
  }, [tasks, days]);
  const focusData = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of focus) m.set(toISODate(new Date(s.start)), (m.get(toISODate(new Date(s.start))) ?? 0) + s.minutes);
    return days.map((date) => ({ date, value: m.get(date) ?? 0 }));
  }, [focus, days]);

  const sum = (a: Bar[]) => a.reduce((x, d) => x + d.value, 0);
  const half = Math.floor(range / 2);
  const doneTotal = sum(done);
  const prevWeek = sum(done.slice(0, half));
  const thisWeek = sum(done.slice(half));
  const focusTotal = sum(focusData);
  let due = 0;
  let hit = 0;
  for (const h of habits) {
    // dny před založením návyku (nebo před prvním zápisem) nepočítat
    const since = [toISODate(new Date(h.order)), ...h.log].sort()[0];
    for (const d of days) {
      if (d < since) continue;
      if (habitDue(h, d)) {
        due++;
        if (h.log.includes(d)) hit++;
      }
    }
  }
  const overdue = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < today).length;

  return (
    <div className="stats">
      <div className="row stats-filters">
        <div className="seg">
          {([7, 14, 28] as const).map((r) => (
            <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
              {r} dní
            </button>
          ))}
        </div>
        <button className="link-btn" onClick={() => setTable((x) => !x)}>
          {table ? 'Zobrazit grafy' : 'Zobrazit tabulku'}
        </button>
      </div>

      <div className="tiles">
        <Tile value={String(doneTotal)} label="hotových úkolů" sub={`${(doneTotal / range).toFixed(1).replace('.', ',')} denně`} />
        <Tile
          value={`${thisWeek >= prevWeek ? '▲' : '▼'} ${Math.abs(thisWeek - prevWeek)}`}
          label={`oproti předchozím ${half} dnům`}
          sub={`${prevWeek} → ${thisWeek}`}
        />
        <Tile value={focusTotal < 60 ? `${focusTotal} min` : `${(focusTotal / 60).toFixed(1).replace('.', ',')} h`} label="soustředění (Pomodoro)" sub={`${focus.filter((s) => days.includes(toISODate(new Date(s.start)))).length} bloků`} />
        <Tile value={due ? `${Math.round((hit / due) * 100)} %` : '–'} label="splněných návyků" sub={due ? `${hit} z ${due}` : 'žádné návyky'} />
        <Tile value={String(overdue)} label="úkolů po termínu" />
      </div>

      {table ? (
        <table className="stats-table">
          <thead>
            <tr>
              <th>Den</th>
              <th>Hotové úkoly</th>
              <th>Soustředění (min)</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={d}>
                <td>{fromISODate(d).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' })}</td>
                <td>{done[i].value}</td>
                <td>{focusData[i].value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <BarChart data={done} unit="úkolů" label="Hotové úkoly za den" />
          <BarChart data={focusData} unit="min" label="Minuty soustředění za den" />
        </>
      )}
    </div>
  );
}
