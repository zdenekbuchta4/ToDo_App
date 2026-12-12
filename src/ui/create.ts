import type { ParsedTask } from '../lib/parse';
import { addPhotoToTask } from '../lib/photos';
import { getSettings } from '../lib/settings';
import { createTask, ensureProject } from '../lib/tasks';
import type { Task, TaskLink } from '../lib/types';
import { uid } from '../lib/db';

export interface CreateContext {
  projectId?: string;
  defaultDate?: string;
}

/** Vytvoří úkol z rozpoznaného zadání (z klávesnice i z hlasu). */
export async function createFromParsed(p: ParsedTask, ctx: CreateContext = {}, photos: Blob[] = [], extraLinks: { url: string; title?: string }[] = []): Promise<Task> {
  const s = getSettings();
  const projectId = p.project ? (await ensureProject(p.project)).id : ctx.projectId;
  const dueDate = p.dueDate ?? ctx.defaultDate;
  const links: TaskLink[] = [...p.links.map((url): { url: string; title?: string } => ({ url })), ...extraLinks]
    .filter((l, i, arr) => arr.findIndex((x) => x.url === l.url) === i)
    .map((l) => ({ id: uid(), ...l }));
  const task = await createTask({
    title: p.title || links[0]?.title || hostOf(links[0]?.url) || 'Nový úkol',
    dueDate,
    dueTime: p.dueTime,
    durationMin: p.durationMin,
    priority: p.priority ?? 4,
    projectId,
    labels: p.labels,
    recurrence: p.recurrence,
    reminderMin: p.dueTime && s.defaultReminderMin >= 0 ? s.defaultReminderMin : undefined,
    links,
    notes: p.notes ?? '',
  });
  for (const photo of photos) await addPhotoToTask(task.id, photo);
  return task;
}

export function hostOf(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
