import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { WEEKDAYS_SHORT, formatDate } from '../lib/dates';
import { db, uid } from '../lib/db';
import { addPhotoToTask, removePhoto } from '../lib/photos';
import { describeRecurrence } from '../lib/recurrence';
import { createProject, deleteTask, toggleDone, updateTask } from '../lib/tasks';
import type { Priority, Project, Recurrence, Subtask, Task } from '../lib/types';
import { hostOf } from './create';
import { askConfirm, askText } from './dialog';
import { findNextSlot } from '../lib/planner';
import { getSettings, useSettings } from '../lib/settings';
import { formatDuration } from '../lib/dates';
import { toast, usePhotoUrl } from './hooks';

const DURATIONS = [0, 15, 30, 45, 60, 90, 120, 180, 240];
const REMINDERS = [-1, 0, 5, 10, 15, 30, 60, 120, 1440];

function reminderLabel(m: number) {
  if (m < 0) return 'Bez připomenutí';
  if (m === 0) return 'V čase úkolu';
  if (m < 60) return `${m} min předem`;
  if (m < 1440) return `${m / 60} h předem`;
  return '1 den předem';
}

export function TaskDetail({ id, projects, today, onClose }: { id: string; projects: Project[]; today: string; onClose: () => void }) {
  const task = useLiveQuery(() => db.tasks.get(id), [id]);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [labels, setLabels] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    if (task && loadedFor.current !== task.id) {
      loadedFor.current = task.id;
      setTitle(task.title);
      setNotes(task.notes);
      setLabels(task.labels.join(', '));
    }
  }, [task]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !viewer && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewer, onClose]);

  const places = useLiveQuery(() => db.places.filter((p) => !p.deleted).toArray(), [], []);

  if (task === undefined) return null;
  if (!task || task.deleted) {
    return null;
  }
  const t: Task = task;
  const set = (patch: Partial<Task>) => updateTask(t.id, patch);

  async function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    for (const f of [...files]) if (f.type.startsWith('image/')) await addPhotoToTask(t.id, f);
  }

  function addLink() {
    let url = linkUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
      new URL(url);
    } catch {
      toast('Neplatná adresa odkazu');
      return;
    }
    set({ links: [...t.links, { id: uid(), url }] });
    setLinkUrl('');
  }

  async function findTime() {
    const s = getSettings();
    const dur = t.durationMin || s.defaultDurationMin;
    const from = t.dueDate && t.dueDate > today ? t.dueDate : today;
    const slot = findNextSlot(from, dur, await db.events.toArray(), await db.tasks.toArray(), {
      workStart: s.workStart,
      workEnd: s.workEnd,
      defaultDur: s.defaultDurationMin,
      excludeTaskId: t.id,
    });
    if (!slot) return toast('V příštích 14 dnech není v pracovní době volno.');
    await set({ dueDate: slot.date, dueTime: slot.time, durationMin: t.durationMin, reminderMin: t.reminderMin ?? (s.defaultReminderMin >= 0 ? s.defaultReminderMin : undefined) });
    toast(`Naplánováno: ${formatDate(slot.date, today)} v ${slot.time}`);
  }

  function setRecurrence(r: Recurrence | undefined) {
    set({ recurrence: r, dueDate: r && !t.dueDate ? today : t.dueDate });
  }

  async function onProjectChange(v: string) {
    if (v === '__new') {
      const name = await askText('Název nového projektu', '', 'Vytvořit');
      if (name) set({ projectId: (await createProject(name)).id });
      return;
    }
    set({ projectId: v || undefined });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal detail ${dragOver ? 'drag' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            void addFiles(e.clipboardData.files);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void addFiles(e.dataTransfer.files);
        }}
        role="dialog"
        aria-label="Detail úkolu"
      >
        <header className="modal-head">
          <button
            className={`check big ${t.done ? 'checked' : ''}`}
            onClick={async () => {
              const r = await toggleDone(t);
              if (r === 'rescheduled') toast('Další termín nastaven');
            }}
            aria-label="Hotovo"
          >
            {t.done ? '✓' : ''}
          </button>
          <textarea
            className="title-edit"
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== t.title && set({ title: title.trim() || t.title })}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
          />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>

        <div className="fields">
          <label>
            <span>Datum</span>
            <div className="row">
              <input type="date" value={t.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || undefined, ...(e.target.value ? {} : { dueTime: undefined }) })} />
              {t.dueDate && <small>{formatDate(t.dueDate, today)}</small>}
            </div>
          </label>
          <label>
            <span>Čas</span>
            <div className="row">
              <input type="time" value={t.dueTime ?? ''} onChange={(e) => set({ dueTime: e.target.value || undefined, dueDate: t.dueDate ?? today })} />
              {t.dueTime && (
                <button className="link-btn" onClick={() => set({ dueTime: undefined })}>
                  zrušit čas
                </button>
              )}
              <button className="link-btn" onClick={() => void findTime()} title="Najít nejbližší volné místo v kalendáři">
                🔍 najít volný čas
              </button>
            </div>
          </label>
          {t.dueTime && (
            <>
              <label>
                <span>Délka</span>
                <select value={t.durationMin ?? 0} onChange={(e) => set({ durationMin: Number(e.target.value) || undefined })}>
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d === 0 ? 'Výchozí' : d < 60 ? `${d} min` : `${d / 60} h`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Připomenout</span>
                <select value={t.reminderMin ?? -1} onChange={(e) => set({ reminderMin: Number(e.target.value) < 0 ? undefined : Number(e.target.value) })}>
                  {REMINDERS.map((m) => (
                    <option key={m} value={m}>
                      {reminderLabel(m)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            <span>Priorita</span>
            <div className="seg">
              {([1, 2, 3, 4] as Priority[]).map((p) => (
                <button key={p} className={`prio-${p} ${t.priority === p ? 'on' : ''}`} onClick={() => set({ priority: p })}>
                  {p === 4 ? 'Žádná' : `P${p}`}
                </button>
              ))}
            </div>
          </label>
          <label>
            <span>Projekt</span>
            <select value={t.projectId ?? ''} onChange={(e) => void onProjectChange(e.target.value)}>
              <option value="">Bez projektu</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__new">+ Nový projekt…</option>
            </select>
          </label>
          <label>
            <span>Štítky</span>
            <input
              value={labels}
              placeholder="např. nákup, telefon"
              onChange={(e) => setLabels(e.target.value)}
              onBlur={() => set({ labels: labels.split(',').map((x) => x.trim().replace(/^@/, '')).filter(Boolean) })}
            />
          </label>
          <RecurrenceEditor value={t.recurrence} onChange={setRecurrence} />
          {places.length > 0 && (
            <label>
              <span>Připomenout na místě</span>
              <div className="row">
                <select value={t.placeId ?? ''} onChange={(e) => set({ placeId: e.target.value || undefined, placeTrigger: t.placeTrigger ?? 'arrive' })}>
                  <option value="">Ne</option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      📍 {p.name}
                    </option>
                  ))}
                </select>
                {t.placeId && (
                  <select value={t.placeTrigger ?? 'arrive'} onChange={(e) => set({ placeTrigger: e.target.value as 'arrive' | 'leave' })}>
                    <option value="arrive">při příchodu</option>
                    <option value="leave">při odchodu</option>
                  </select>
                )}
              </div>
            </label>
          )}
        </div>

        <Subtasks task={t} />

        <section className="section">
          <h3>Poznámka</h3>
          <textarea className="notes" value={notes} rows={3} placeholder="Podrobnosti…" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== t.notes && set({ notes })} />
        </section>

        <section className="section">
          <h3>Odkazy</h3>
          <ul className="links">
            {t.links.map((l) => (
              <li key={l.id}>
                <a href={l.url} target="_blank" rel="noopener noreferrer">
                  <span className="host">🔗 {hostOf(l.url)}</span>
                  <span className="url">{l.title || l.url}</span>
                </a>
                <button className="icon-btn small" onClick={() => set({ links: t.links.filter((x) => x.id !== l.id) })} aria-label="Odebrat odkaz">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="row">
            <input
              type="url"
              inputMode="url"
              placeholder="Vložit odkaz (https://…)"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLink()}
            />
            <button className="btn" onClick={addLink} disabled={!linkUrl.trim()}>
              Přidat
            </button>
          </div>
        </section>

        <section className="section">
          <h3>Fotky</h3>
          <div className="photos">
            {t.photoIds.map((pid) => (
              <Thumb key={pid} id={pid} onClick={() => setViewer(pid)} />
            ))}
            <button className="photo-add" onClick={() => camRef.current?.click()}>
              📷<span>Vyfotit</span>
            </button>
            <button className="photo-add" onClick={() => galRef.current?.click()}>
              🖼️<span>Z galerie</span>
            </button>
          </div>
          <small className="muted">Na PC můžete fotku i přetáhnout sem nebo vložit Ctrl+V.</small>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
        </section>

        <footer className="detail-foot">
          <small className="muted">
            {t.calendarEventId ? '🗓️ V Google Kalendáři · ' : ''}
            Vytvořeno {new Date(t.createdAt).toLocaleDateString('cs-CZ')}
          </small>
          <button
            className="btn danger"
            onClick={async () => {
              if (await askConfirm(`Smazat úkol „${t.title}“?`)) {
                await deleteTask(t.id);
                onClose();
                toast('Úkol smazán');
              }
            }}
          >
            Smazat
          </button>
        </footer>
      </div>
      {viewer && (
        <PhotoViewer
          id={viewer}
          onClose={() => setViewer(null)}
          onDelete={async () => {
            if (await askConfirm('Odebrat fotku z úkolu?', 'Odebrat')) {
              await removePhoto(t.id, viewer);
              setViewer(null);
            }
          }}
        />
      )}
    </div>
  );
}

function Subtasks({ task }: { task: Task }) {
  const settings = useSettings();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const subs = task.subtasks ?? [];
  const save = (subtasks: Subtask[]) => updateTask(task.id, { subtasks });
  const doneCount = subs.filter((s) => s.done).length;
  const remaining = subs.filter((s) => !s.done).reduce((a, s) => a + (s.estimateMin ?? 0), 0);

  async function breakdown() {
    setBusy(true);
    const ai = await import('../lib/ai');
    try {
      const steps = await ai.aiBreakdown(task.title, task.notes, settings.anthropicKey);
      const added = steps.map((s) => ({ id: uid(), title: s.title, done: false, estimateMin: s.estimateMin }));
      const total = added.reduce((a, s) => a + s.estimateMin, 0);
      await updateTask(task.id, { subtasks: [...subs, ...added], durationMin: task.durationMin ?? (total > 0 ? total : undefined) });
      toast(`Přidáno ${added.length} kroků (≈ ${formatDuration(total)})`);
    } catch (e) {
      toast(ai.describeAiError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <h3>
        Podúkoly {subs.length > 0 && <span className="count">{doneCount}/{subs.length}{remaining ? ` · zbývá ≈ ${formatDuration(remaining)}` : ''}</span>}
      </h3>
      <ul className="subtasks">
        {subs.map((s) => (
          <li key={s.id} className={s.done ? 'is-done' : ''}>
            <input type="checkbox" checked={s.done} onChange={() => void save(subs.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))} aria-label="Hotovo" />
            <span className="sub-title">{s.title}</span>
            {s.estimateMin ? <small className="muted">{formatDuration(s.estimateMin)}</small> : null}
            <button className="icon-btn small" onClick={() => void save(subs.filter((x) => x.id !== s.id))} aria-label="Odebrat krok">
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <input
          placeholder="Přidat krok…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) {
              void save([...subs, { id: uid(), title: text.trim(), done: false }]);
              setText('');
            }
          }}
        />
        {settings.anthropicKey ? (
          <button className="btn" disabled={busy} onClick={() => void breakdown()} title="Asistent navrhne kroky a odhad času">
            {busy ? 'Přemýšlím…' : '✨ Rozložit na kroky'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function Thumb({ id, onClick }: { id: string; onClick: () => void }) {
  const url = usePhotoUrl(id);
  return (
    <button className="photo" onClick={onClick}>
      {url ? <img src={url} alt="" /> : <span className="muted">⏳</span>}
    </button>
  );
}

export function PhotoViewer({ id, onClose, onDelete }: { id: string; onClose: () => void; onDelete: () => void }) {
  const url = usePhotoUrl(id, 'blob');
  return (
    <div className="viewer" onClick={(e) => (e.stopPropagation(), onClose())}>
      {url ? <img src={url} alt="" onClick={(e) => e.stopPropagation()} /> : <p>Načítám…</p>}
      <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
        {url && (
          <a className="btn" href={url} download={`foto-${id.slice(0, 8)}.jpg`}>
            Stáhnout
          </a>
        )}
        <button className="btn danger" onClick={onDelete}>
          Odebrat
        </button>
        <button className="btn" onClick={onClose}>
          Zavřít
        </button>
      </div>
    </div>
  );
}

function RecurrenceEditor({ value, onChange }: { value?: Recurrence; onChange: (r: Recurrence | undefined) => void }) {
  const freq = value?.freq ?? '';
  return (
    <div className="recurrence">
      <label>
        <span>Opakování</span>
        <select
          value={freq}
          onChange={(e) => {
            const f = e.target.value as Recurrence['freq'] | '';
            onChange(f ? { freq: f, interval: value?.interval ?? 1, fromCompletion: value?.fromCompletion } : undefined);
          }}
        >
          <option value="">Neopakovat</option>
          <option value="day">Denně</option>
          <option value="week">Týdně</option>
          <option value="month">Měsíčně</option>
          <option value="year">Ročně</option>
        </select>
      </label>
      {value && (
        <div className="recurrence-more">
          <label className="inline">
            každých
            <input
              type="number"
              min={1}
              max={99}
              value={value.interval}
              onChange={(e) => onChange({ ...value, interval: Math.max(1, Number(e.target.value) || 1) })}
            />
            {{ day: 'dní', week: 'týdnů', month: 'měsíců', year: 'let' }[value.freq]}
          </label>
          {value.freq === 'week' && (
            <div className="weekdays">
              {WEEKDAYS_SHORT.map((d, i) => {
                const on = value.weekdays?.includes(i);
                return (
                  <button
                    key={d}
                    className={on ? 'on' : ''}
                    onClick={() => {
                      const set = new Set(value.weekdays ?? []);
                      if (on) set.delete(i);
                      else set.add(i);
                      onChange({ ...value, weekdays: [...set].sort() });
                    }}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          )}
          <label className="inline">
            <input type="checkbox" checked={!!value.fromCompletion} onChange={(e) => onChange({ ...value, fromCompletion: e.target.checked })} />
            počítat od data splnění
          </label>
          <small className="muted">{describeRecurrence(value)}</small>
        </div>
      )}
    </div>
  );
}
