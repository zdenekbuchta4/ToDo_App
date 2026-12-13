import Dexie, { type EntityTable } from 'dexie';
import type { CalEvent, FocusSession, Habit, MetaRow, PhotoBlob, PhotoMeta, Place, Project, ShopItem, ShopStore, Task } from './types';

export const db = new Dexie('ukoly') as Dexie & {
  tasks: EntityTable<Task, 'id'>;
  projects: EntityTable<Project, 'id'>;
  photos: EntityTable<PhotoMeta, 'id'>;
  photoBlobs: EntityTable<PhotoBlob, 'id'>;
  events: EntityTable<CalEvent, 'id'>;
  meta: EntityTable<MetaRow, 'key'>;
  habits: EntityTable<Habit, 'id'>;
  focus: EntityTable<FocusSession, 'id'>;
  places: EntityTable<Place, 'id'>;
  shopStores: EntityTable<ShopStore, 'id'>;
  shopItems: EntityTable<ShopItem, 'id'>;
};

db.version(1).stores({
  tasks: 'id, dueDate, projectId, done, updatedAt',
  projects: 'id, order',
  photos: 'id, taskId',
  photoBlobs: 'id',
  events: 'id, start, calendarId',
  meta: 'key',
});

db.version(2).stores({
  habits: 'id, order',
  focus: 'id, start, taskId',
  places: 'id',
});

db.version(3).stores({
  shopStores: 'id, order',
  shopItems: 'id, storeId',
});

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export function uid(): string {
  return crypto.randomUUID();
}
