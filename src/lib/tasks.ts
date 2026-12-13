import { db, uid } from './db';
import { todayISO } from './dates';
import { renumber } from './order';
import { nextOccurrence } from './recurrence';
import type { Project, Task } from './types';

type Listener = () => void;
const listeners = new Set<Listener>();

/** Přihlášení k místním změnám (používá synchronizace). */
export function onLocalChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  listeners.forEach((fn) => fn());
}
/** Oznámí místní změnu (spustí synchronizaci). */
export const notifyChange = changed;

export type NewTask = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>> & { title: string };

export async function createTask(input: NewTask): Promise<Task> {
  const now = Date.now();
  const task: Task = {
    notes: '',
    done: false,
    priority: 4,
    labels: [],
    links: [],
    photoIds: [],
    order: now,
    ...input,
    id: uid(),
    createdAt: now,
    updatedAt: now,
  };
  await db.tasks.add(task);
  changed();
  return task;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<void> {
  await db.tasks.update(id, { ...patch, updatedAt: Date.now() });
  changed();
}

/** Označí úkol jako hotový. Opakovaný úkol se místo toho posune na další termín. */
export async function toggleDone(task: Task): Promise<'done' | 'undone' | 'rescheduled'> {
  if (task.done) {
    await updateTask(task.id, { done: false, doneAt: undefined });
    return 'undone';
  }
  if (task.recurrence) {
    const next = nextOccurrence(task.recurrence, task.dueDate, todayISO());
    await updateTask(task.id, { dueDate: next });
    return 'rescheduled';
  }
  await updateTask(task.id, { done: true, doneAt: Date.now() });
  return 'done';
}

export async function deleteTask(id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.tasks, db.photos, db.photoBlobs, async () => {
    await db.tasks.update(id, { deleted: true, updatedAt: now });
    const photos = await db.photos.where('taskId').equals(id).toArray();
    for (const p of photos) {
      await db.photos.update(p.id, { deleted: true, updatedAt: now });
      await db.photoBlobs.delete(p.id);
    }
  });
  changed();
}

const PROJECT_COLORS = ['#4f46e5', '#0891b2', '#16a34a', '#ca8a04', '#ea580c', '#db2777', '#7c3aed', '#64748b'];

export async function createProject(name: string): Promise<Project> {
  const count = await db.projects.count();
  const project: Project = {
    id: uid(),
    name: name.trim(),
    color: PROJECT_COLORS[count % PROJECT_COLORS.length],
    order: Date.now(),
    updatedAt: Date.now(),
  };
  await db.projects.add(project);
  changed();
  return project;
}

/** Najde projekt podle názvu (bez ohledu na velikost písmen a diakritiku), případně ho založí. */
export async function ensureProject(name: string): Promise<Project> {
  const key = fold(name);
  const all = await db.projects.filter((p) => !p.deleted).toArray();
  return all.find((p) => fold(p.name) === key) ?? createProject(name);
}

export async function updateProject(id: string, patch: Partial<Project>): Promise<void> {
  await db.projects.update(id, { ...patch, updatedAt: Date.now() });
  changed();
}

/** Uloží ruční pořadí projektů (seznam v novém pořadí); mění jen ty, kterým se pořadí změnilo. */
export async function reorderProjects(list: Project[]): Promise<void> {
  const changes = renumber(list);
  if (!changes.length) return;
  const now = Date.now();
  await db.transaction('rw', db.projects, async () => {
    for (const c of changes) await db.projects.update(c.id, { order: c.order, updatedAt: now });
  });
  changed();
}

export async function deleteProject(id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.projects, db.tasks, db.shopItems, async () => {
    await db.projects.update(id, { deleted: true, updatedAt: now });
    await db.tasks.where('projectId').equals(id).modify({ projectId: undefined, updatedAt: now });
    // položky nákupu zůstanou ve svém obchodě, jen bez projektu (projectId není v indexu)
    await db.shopItems.filter((i) => i.projectId === id).modify({ projectId: undefined, updatedAt: now });
  });
  changed();
}

export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function isActive(t: Task): boolean {
  return !t.deleted && !t.done;
}

export function sortTasks(a: Task, b: Task): number {
  const ad = (a.dueDate ?? '9999') + (a.dueTime ?? '99:99');
  const bd = (b.dueDate ?? '9999') + (b.dueTime ?? '99:99');
  if (ad !== bd) return ad < bd ? -1 : 1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.order - b.order;
}
