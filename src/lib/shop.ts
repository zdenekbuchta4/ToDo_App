/** Nákupní seznam: obchody a jejich položky (synchronizují se přes Disk jako ostatní data). */
import { db, uid } from './db';
import { renumber } from './order';
import { discardPhoto, storePhoto } from './photos';
import { notifyChange } from './tasks';
import type { ShopItem, ShopStore, TaskLink } from './types';

const COLORS = ['#dc2626', '#ea580c', '#16a34a', '#0891b2', '#7c3aed', '#db2777', '#ca8a04', '#475569'];

// ---------- Obchody ----------

export async function createStore(name: string): Promise<ShopStore> {
  const count = await db.shopStores.count();
  const s: ShopStore = {
    id: uid(),
    name: name.trim(),
    color: COLORS[count % COLORS.length],
    order: Date.now(),
    updatedAt: Date.now(),
  };
  await db.shopStores.add(s);
  notifyChange();
  return s;
}

export async function updateStore(id: string, patch: Partial<ShopStore>): Promise<void> {
  await db.shopStores.update(id, { ...patch, updatedAt: Date.now() });
  notifyChange();
}

/** Uloží ruční pořadí obchodů (seznam v novém pořadí); mění jen ty, kterým se pořadí změnilo. */
export async function reorderStores(list: ShopStore[]): Promise<void> {
  const changes = renumber(list);
  if (!changes.length) return;
  const now = Date.now();
  await db.transaction('rw', db.shopStores, async () => {
    for (const c of changes) await db.shopStores.update(c.id, { order: c.order, updatedAt: now });
  });
  notifyChange();
}

/** Smaže obchod i všechny jeho položky a fotky. */
export async function deleteStore(id: string): Promise<void> {
  const now = Date.now();
  const items = await db.shopItems.where('storeId').equals(id).toArray();
  await db.transaction('rw', db.shopStores, db.shopItems, async () => {
    await db.shopStores.update(id, { deleted: true, updatedAt: now });
    for (const it of items) if (!it.deleted) await db.shopItems.update(it.id, { deleted: true, updatedAt: now });
  });
  for (const it of items) for (const p of it.photoIds) await discardPhoto(p);
  notifyChange();
}

// ---------- Položky ----------

export async function createItem(
  storeId: string,
  input: { title: string; notes?: string; links?: TaskLink[]; projectId?: string },
): Promise<ShopItem> {
  const now = Date.now();
  const it: ShopItem = {
    id: uid(),
    storeId,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    title: input.title.trim(),
    notes: input.notes ?? '',
    links: input.links ?? [],
    photoIds: [],
    done: false,
    order: now,
    createdAt: now,
    updatedAt: now,
  };
  await db.shopItems.add(it);
  notifyChange();
  return it;
}

export async function updateItem(id: string, patch: Partial<ShopItem>): Promise<void> {
  await db.shopItems.update(id, { ...patch, updatedAt: Date.now() });
  notifyChange();
}

export async function toggleItem(it: ShopItem): Promise<void> {
  await updateItem(it.id, it.done ? { done: false, doneAt: undefined } : { done: true, doneAt: Date.now() });
}

export async function deleteItem(id: string): Promise<void> {
  const it = await db.shopItems.get(id);
  await updateItem(id, { deleted: true });
  if (it) for (const p of it.photoIds) await discardPhoto(p);
}

/** Smaže všechny koupené položky obchodu; vrátí jejich počet. */
export async function clearBought(storeId: string): Promise<number> {
  const items = (await db.shopItems.where('storeId').equals(storeId).toArray()).filter((i) => i.done && !i.deleted);
  for (const it of items) await deleteItem(it.id);
  return items.length;
}

export async function addItemPhoto(itemId: string, file: Blob): Promise<void> {
  const id = await storePhoto(itemId, file);
  const it = await db.shopItems.get(itemId);
  if (it) await updateItem(itemId, { photoIds: [...it.photoIds, id] });
}

export async function removeItemPhoto(itemId: string, photoId: string): Promise<void> {
  await discardPhoto(photoId);
  const it = await db.shopItems.get(itemId);
  if (it) await updateItem(itemId, { photoIds: it.photoIds.filter((p) => p !== photoId) });
}

/** Řazení: nekoupené podle pořadí přidání, koupené podle času koupení (naposledy koupené nahoře). */
export function sortItems(a: ShopItem, b: ShopItem): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.done) return (b.doneAt ?? 0) - (a.doneAt ?? 0);
  return a.order - b.order;
}

// ---------- Rozbor zadání ----------

/**
 * Vyjme ze zadání projekt „#Projekt“ (stejně jako u úkolů, „_“ = mezera). Platí pro všechny položky zadání.
 * Vrací text bez projektu a název projektu (nebo undefined).
 */
export function takeShopProject(text: string): { text: string; project?: string } {
  let project: string | undefined;
  const rest = text.replace(/(^|\s)#([^\s#@,;]+)/g, (_m, pre: string, name: string) => {
    project ??= name.replace(/_/g, ' ');
    return pre;
  });
  return { text: project ? rest.replace(/\s+/g, ' ').trim() : text, project };
}

export interface ShopDraft {
  title: string;
  links: { url: string }[];
}

const URL_RE = /(https?:\/\/|www\.)[^\s,;]+/gi;

/**
 * Rozdělí zadání na položky: čárka, středník, nový řádek nebo samostatné „a“ (diktát nemá interpunkci,
 * „mléko a chleba a máslo“ = 3 položky). Odkazy z textu se přesunou do položky, ke které patří.
 */
export function splitShopText(text: string): ShopDraft[] {
  const parts = text
    .split(/[,;\n]+|\s+a\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: ShopDraft[] = [];
  for (const part of parts) {
    const links = (part.match(URL_RE) ?? []).map((u) => ({ url: /^https?:\/\//i.test(u) ? u : 'https://' + u }));
    let title = part.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim();
    if (!title && links.length) {
      try {
        title = new URL(links[0].url).hostname.replace(/^www\./, '');
      } catch {
        title = links[0].url;
      }
    }
    if (!title) continue;
    out.push({ title: title.charAt(0).toUpperCase() + title.slice(1), links });
  }
  return out;
}
