/**
 * Synchronizace: Google Disk (data + fotky) a Google Kalendář.
 *
 *  1. nahrát nové fotky na Disk
 *  2. stáhnout data.json, sloučit s místními daty (novější změna vyhrává)
 *  3. promítnout úkoly do kalendáře a přesuny z kalendáře zpět do úkolů
 *  4. nahrát sloučená data zpět
 *  5. obnovit události pro zobrazení, stáhnout chybějící fotky
 */
import { useSyncExternalStore } from 'react';
import { db, setMeta } from './db';
import { AuthExpiredError, getValidToken, isConnected } from './google/auth';
import { listCalendars, needsCalendarPush, pullCalendarChanges, pushTaskToCalendar, refreshEvents } from './google/calendar';
import { deleteFile, downloadBlob, downloadText, findFile, uploadFile } from './google/drive';
import { COLLECTIONS, changedAgainst, fingerprint, mergeData, type SyncData } from './merge';
import { storeDownloadedPhoto } from './photos';
import { getSettings, onSharedSettingsChange, saveSettings } from './settings';
import { onLocalChange } from './tasks';

export type SyncState =
  | { kind: 'off' }
  | { kind: 'idle'; at?: number }
  | { kind: 'syncing' }
  | { kind: 'needs-auth' }
  | { kind: 'offline' }
  | { kind: 'error'; message: string };

let state: SyncState = isConnected() ? { kind: 'idle' } : { kind: 'off' };
const listeners = new Set<() => void>();
function setState(s: SyncState) {
  state = s;
  listeners.forEach((fn) => fn());
}
export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );
}

const DATA_FILE = 'data.json';
let running: Promise<void> | null = null;
let again = false;

export async function snapshot(): Promise<SyncData> {
  const [tasks, projects, photos, habits, focus, places, shopStores, shopItems] = await Promise.all([
    db.tasks.toArray(),
    db.projects.toArray(),
    db.photos.toArray(),
    db.habits.toArray(),
    db.focus.toArray(),
    db.places.toArray(),
    db.shopStores.toArray(),
    db.shopItems.toArray(),
  ]);
  const st = getSettings();
  const shared = { writeCalendarId: st.writeCalendarId, syncDateOnly: st.syncDateOnly, updatedAt: st.sharedAt };
  return { version: 1, tasks, projects, photos, habits, focus, places, shopStores, shopItems, shared };
}

/** Zapíše sloučená data do místní DB (jen změněné záznamy). */
export async function applyMerged(local: SyncData, merged: SyncData): Promise<number> {
  const changedTasks = changedAgainst(merged.tasks, local.tasks);
  await putIfNewer(db.tasks, changedTasks);
  for (const c of COLLECTIONS) {
    await putIfNewer(db[c], changedAgainst((merged[c] ?? []) as any[], (local[c] ?? []) as any[]));
  }
  // staré smazané úkoly, které sloučení zahodilo
  const keep = new Set(merged.tasks.map((t) => t.id));
  await db.tasks.bulkDelete(local.tasks.filter((t) => t.deleted && !keep.has(t.id)).map((t) => t.id));
  // společné nastavení kalendáře z jiného zařízení
  const sh = merged.shared;
  const st = getSettings();
  if (sh && sh.updatedAt >= st.sharedAt && (sh.writeCalendarId !== st.writeCalendarId || sh.syncDateOnly !== st.syncDateOnly)) {
    saveSettings({ writeCalendarId: sh.writeCalendarId, syncDateOnly: sh.syncDateOnly, sharedAt: sh.updatedAt });
  }
  return changedTasks.length;
}

/** Zapíše záznam jen tehdy, pokud ho mezitím uživatel lokálně nezměnil novější verzí. */
async function putIfNewer<T extends { id: string; updatedAt: number }>(table: any, rows: T[]) {
  if (!rows.length) return;
  await db.transaction('rw', table, async () => {
    for (const row of rows) {
      const cur = await table.get(row.id);
      if (!cur || cur.updatedAt <= row.updatedAt) await table.put(row);
    }
  });
}

async function uploadPhotos(): Promise<void> {
  const pending = await db.photos.filter((p) => !p.deleted && !p.driveFileId).toArray();
  for (const p of pending) {
    const blob = await db.photoBlobs.get(p.id);
    if (!blob) continue;
    const fileId = await uploadFile(`photo-${p.id}.jpg`, blob.blob);
    await db.photos.update(p.id, { driveFileId: fileId, updatedAt: Date.now() });
  }
  const removed = await db.photos.filter((p) => !!p.deleted && !!p.driveFileId).toArray();
  for (const p of removed) {
    await deleteFile(p.driveFileId!);
    await db.photos.update(p.id, { driveFileId: undefined, updatedAt: Date.now() });
  }
}

async function downloadMissingPhotos(): Promise<void> {
  const metas = await db.photos.filter((p) => !p.deleted && !!p.driveFileId).toArray();
  for (const p of metas) {
    if (await db.photoBlobs.get(p.id)) continue;
    const blob = await downloadBlob(p.driveFileId!);
    if (blob) await storeDownloadedPhoto(p.id, blob);
  }
}

/** Zápis úkolů do Kalendáře. Chyba u jednoho úkolu nezastaví ostatní ani synchronizaci dat; vrací popis chyb. */
async function syncCalendar(): Promise<string[]> {
  const errors: string[] = [];
  const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));
  const tasks = await db.tasks.toArray();
  for (const t of tasks) {
    if (!needsCalendarPush(t)) continue;
    try {
      const patch = await pushTaskToCalendar(t);
      const cur = await db.tasks.get(t.id);
      if (cur && cur.updatedAt === t.updatedAt) await db.tasks.update(t.id, { ...patch, updatedAt: Date.now() });
    } catch (e) {
      if (e instanceof AuthExpiredError || !navigator.onLine) throw e;
      console.error('Zápis do Kalendáře selhal', t.title, e);
      errors.push(`„${t.title}“: ${describe(e)}`);
    }
  }
  try {
    await pullCalendarChanges();
  } catch (e) {
    if (e instanceof AuthExpiredError || !navigator.onLine) throw e;
    console.error('Načtení změn z Kalendáře selhalo', e);
    errors.push(`načtení změn: ${describe(e)}`);
  }
  return errors;
}

async function runSync(): Promise<void> {
  if (!isConnected()) return setState({ kind: 'off' });
  if (!navigator.onLine) return setState({ kind: 'offline' });
  if (!getValidToken()) return setState({ kind: 'needs-auth' });
  setState({ kind: 'syncing' });
  try {
    await uploadPhotos();

    const file = await findFile(DATA_FILE);
    const remote: SyncData | null = file ? JSON.parse(await downloadText(file.id)) : null;
    const local = await snapshot();
    await applyMerged(local, mergeData(local, remote));

    const calErrors = await syncCalendar();

    const final = await snapshot();
    if (!remote || fingerprint(final) !== fingerprint(remote)) {
      const blob = new Blob([JSON.stringify(final)], { type: 'application/json' });
      await uploadFile(DATA_FILE, blob, file?.id);
    }

    await listCalendars().catch(() => undefined);
    await refreshEvents();
    await downloadMissingPhotos();
    const at = Date.now();
    await setMeta('lastSync', at);
    if (calErrors.length) {
      const more = calErrors.length > 1 ? ` (a další: ${calErrors.length - 1})` : '';
      setState({ kind: 'error', message: `Kalendář – ${calErrors[0]}${more}` });
    } else setState({ kind: 'idle', at });
  } catch (e) {
    if (e instanceof AuthExpiredError) setState({ kind: 'needs-auth' });
    else if (!navigator.onLine) setState({ kind: 'offline' });
    else setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    console.error('Synchronizace selhala', e);
  }
}

/** Spustí synchronizaci (souběžná volání se sloučí). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = runSync().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

let debounce: ReturnType<typeof setTimeout> | undefined;
let started = false;

/** Automatická synchronizace: po změnách, při návratu do aplikace, při připojení a každých 5 minut. */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  const later = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void syncNow(), 3000);
  };
  onLocalChange(later);
  onSharedSettingsChange(later);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => isConnected() && setState({ kind: 'offline' }));
  setInterval(() => document.visibilityState === 'visible' && void syncNow(), 5 * 60_000);
  void syncNow();
}

export function markDisconnected(): void {
  setState({ kind: 'off' });
}
