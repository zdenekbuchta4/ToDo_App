import type { FocusSession, Habit, PhotoMeta, Place, Project, ShopItem, ShopStore, Task } from './types';

export interface SyncData {
  version: 1;
  tasks: Task[];
  projects: Project[];
  photos: PhotoMeta[];
  habits?: Habit[];
  focus?: FocusSession[];
  places?: Place[];
  shopStores?: ShopStore[];
  shopItems?: ShopItem[];
  /** Nastavení společné pro všechna zařízení (kam se zapisují události). */
  shared?: SharedSettings;
}

export interface SharedSettings {
  writeCalendarId: string;
  syncDateOnly: boolean;
  /** Kdy se nastavení naposledy změnilo (0 = nikdy, výchozí hodnoty). */
  updatedAt: number;
}

/** Novější verze společného nastavení; při shodě vyhrává Disk, aby se zařízení nepřetahovala. */
export function mergeShared(local?: SharedSettings, remote?: SharedSettings): SharedSettings | undefined {
  if (!remote) return local;
  if (!local) return remote;
  return local.updatedAt > remote.updatedAt ? local : remote;
}

/** Synchronizované kolekce (kromě úkolů). */
export const COLLECTIONS = ['projects', 'photos', 'habits', 'focus', 'places', 'shopStores', 'shopItems'] as const;

const TOMBSTONE_TTL = 60 * 86400_000;

interface Versioned {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

/** Sloučí dvě sady záznamů: vyhrává novější `updatedAt`. Staré smazané záznamy se zahodí. */
export function mergeById<T extends Versioned>(local: T[], remote: T[], now = Date.now()): T[] {
  const map = new Map<string, T>();
  for (const r of remote) map.set(r.id, r);
  for (const l of local) {
    const r = map.get(l.id);
    if (!r || l.updatedAt >= r.updatedAt) map.set(l.id, l);
  }
  return [...map.values()].filter((x) => !(x.deleted && now - x.updatedAt > TOMBSTONE_TTL));
}

export function mergeData(local: SyncData, remote: SyncData | null, now = Date.now()): SyncData {
  if (!remote) return local;
  return {
    version: 1,
    tasks: mergeById(local.tasks, remote.tasks, now),
    projects: mergeById(local.projects, remote.projects ?? [], now),
    photos: mergeById(local.photos, remote.photos ?? [], now),
    habits: mergeById(local.habits ?? [], remote.habits ?? [], now),
    focus: mergeById(local.focus ?? [], remote.focus ?? [], now),
    places: mergeById(local.places ?? [], remote.places ?? [], now),
    shopStores: mergeById(local.shopStores ?? [], remote.shopStores ?? [], now),
    shopItems: mergeById(local.shopItems ?? [], remote.shopItems ?? [], now),
    shared: mergeShared(local.shared, remote.shared),
  };
}

/** Záznamy z `merged`, které se liší od `local` (je potřeba je zapsat do místní DB). */
export function changedAgainst<T extends Versioned>(merged: T[], local: T[]): T[] {
  const byId = new Map(local.map((x) => [x.id, x.updatedAt]));
  return merged.filter((x) => byId.get(x.id) !== x.updatedAt);
}

/** Otisk stavu pro rozhodnutí, zda je potřeba nahrát data na Disk. */
export function fingerprint(d: SyncData): string {
  const part = (xs: Versioned[] = []) =>
    xs
      .map((x) => `${x.id}:${x.updatedAt}`)
      .sort()
      .join(',');
  const sh = d.shared;
  const shared = sh ? `${sh.writeCalendarId}:${sh.syncDateOnly}:${sh.updatedAt}` : '';
  return [d.tasks, ...COLLECTIONS.map((c) => d[c])].map((xs) => part(xs as Versioned[])).join('|') + '|' + shared;
}
