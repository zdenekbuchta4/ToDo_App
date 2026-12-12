/** Úložiště dat v Google Disku – skrytá složka aplikace (appDataFolder), uživatel ji v Disku nevidí. */
import { gfetch, gjson } from './auth';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export async function findFile(name: string): Promise<{ id: string; modifiedTime: string } | undefined> {
  const q = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${name.replace(/'/g, "\\'")}' and trashed = false`,
    fields: 'files(id, modifiedTime)',
    pageSize: '10',
  });
  const res = await gjson<{ files: { id: string; modifiedTime: string }[] }>(`${API}/files?${q}`);
  return res.files[0];
}

export async function downloadText(id: string): Promise<string> {
  const res = await gfetch(`${API}/files/${id}?alt=media`);
  if (!res.ok) throw new Error(`Stažení dat selhalo (${res.status})`);
  return res.text();
}

export async function downloadBlob(id: string): Promise<Blob | null> {
  const res = await gfetch(`${API}/files/${id}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Stažení fotky selhalo (${res.status})`);
  return res.blob();
}

/** Vytvoří nový soubor ve složce aplikace, nebo přepíše obsah existujícího. */
export async function uploadFile(name: string, data: Blob, existingId?: string): Promise<string> {
  if (existingId) {
    const res = await gjson<{ id: string }>(`${UPLOAD}/files/${existingId}?uploadType=media&fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': data.type || 'application/octet-stream' },
      body: data,
    });
    return res.id;
  }
  const meta = { name, parents: ['appDataFolder'] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  form.append('file', data);
  const res = await gjson<{ id: string }>(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    body: form,
  });
  return res.id;
}

export async function deleteFile(id: string): Promise<void> {
  const res = await gfetch(`${API}/files/${id}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`Smazání souboru selhalo (${res.status})`);
}
