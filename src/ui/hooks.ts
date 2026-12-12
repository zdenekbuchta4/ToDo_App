import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { db } from '../lib/db';
import type { CalEvent, Project, Task } from '../lib/types';

export function useTasks(): Task[] {
  return useLiveQuery(() => db.tasks.filter((t) => !t.deleted).toArray(), [], []);
}

export function useProjects(): Project[] {
  return useLiveQuery(
    async () => (await db.projects.filter((p) => !p.deleted).toArray()).sort((a, b) => a.order - b.order),
    [],
    [],
  );
}

export function useEvents(): CalEvent[] {
  return useLiveQuery(() => db.events.orderBy('start').toArray(), [], []);
}

/** URL obrázku z IndexedDB (náhled nebo plná velikost). */
export function usePhotoUrl(id: string | undefined, kind: 'thumb' | 'blob' = 'thumb'): string | undefined {
  const rec = useLiveQuery(() => (id ? db.photoBlobs.get(id) : undefined), [id]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!rec) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(rec[kind]);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [rec, kind]);
  return url;
}

/** Aktuální datum, které se přepne o půlnoci. */
export function useToday(): string {
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---- Toast --------------------------------------------------------------
type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let nextId = 1;
export function toast(text: string, action?: Toast['action']) {
  const t = { id: nextId++, text, action };
  toasts = [...toasts, t];
  toastListeners.forEach((fn) => fn());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastListeners.forEach((fn) => fn());
  }, 4500);
}
export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (fn) => {
      toastListeners.add(fn);
      return () => toastListeners.delete(fn);
    },
    () => toasts,
  );
}
