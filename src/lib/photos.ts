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

/** Zmenší fotku (max 1600 px, JPEG), vytvoří náhled a uloží ji k úkolu. */
export async function addPhotoToTask(taskId: string, file: Blob): Promise<string> {
  const full = await resize(file, MAX_SIDE, 0.82);
  const thumb = await resize(full.blob, THUMB_SIDE, 0.7);
  const id = uid();
  const meta: PhotoMeta = {
    id,
    taskId,
    mime: 'image/jpeg',
    width: full.width,
    height: full.height,
    updatedAt: Date.now(),
  };
  await db.transaction('rw', db.photos, db.photoBlobs, async () => {
    await db.photos.add(meta);
    await db.photoBlobs.put({ id, blob: full.blob, thumb: thumb.blob });
  });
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
  await db.photos.update(photoId, { deleted: true, updatedAt: Date.now() });
  await db.photoBlobs.delete(photoId);
  const task = await db.tasks.get(taskId);
  if (task) await updateTask(taskId, { photoIds: task.photoIds.filter((p) => p !== photoId) });
}
