import { db, uid } from './db';
import { updateTask } from './tasks';
import type { PhotoMeta } from './types';

const MAX_SIDE = 1600;
const THUMB_SIDE = 240;

export async function resize(source: Blob, maxSide: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Převod fotky selhal'))), 'image/jpeg', quality),
  );
  return { blob, width, height };
}

/**
 * Zmenší fotku (max 1600 px, JPEG), vytvoří náhled a uloží ji. `ownerId` je id úkolu nebo položky
 * nákupního seznamu; navázání fotky na vlastníka (photoIds) si dělá volající.
 */
export async function storePhoto(ownerId: string, file: Blob): Promise<string> {
  const full = await resize(file, MAX_SIDE, 0.82);
  const thumb = await resize(full.blob, THUMB_SIDE, 0.7);
  const id = uid();
  const meta: PhotoMeta = {
    id,
    taskId: ownerId,
    mime: 'image/jpeg',
    width: full.width,
    height: full.height,
    updatedAt: Date.now(),
  };
  await db.transaction('rw', db.photos, db.photoBlobs, async () => {
    await db.photos.add(meta);
    await db.photoBlobs.put({ id, blob: full.blob, thumb: thumb.blob });
  });
  return id;
}

/** Označí fotku jako smazanou (soubor na Disku smaže synchronizace). */
export async function discardPhoto(photoId: string): Promise<void> {
  await db.photos.update(photoId, { deleted: true, updatedAt: Date.now() });
  await db.photoBlobs.delete(photoId);
}

/** Uloží fotku k úkolu. */
export async function addPhotoToTask(taskId: string, file: Blob): Promise<string> {
  const id = await storePhoto(taskId, file);
  const task = await db.tasks.get(taskId);
  if (task) await updateTask(taskId, { photoIds: [...task.photoIds, id] });
  return id;
}

/** Uloží stažená data fotky (ze synchronizace) včetně náhledu. */
export async function storeDownloadedPhoto(id: string, blob: Blob): Promise<void> {
  const thumb = await resize(blob, THUMB_SIDE, 0.7);
  await db.photoBlobs.put({ id, blob, thumb: thumb.blob });
}

export async function removePhoto(taskId: string, photoId: string): Promise<void> {
  await discardPhoto(photoId);
  const task = await db.tasks.get(taskId);
  if (task) await updateTask(taskId, { photoIds: task.photoIds.filter((p) => p !== photoId) });
}
