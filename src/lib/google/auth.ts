/**
 * Přihlášení Google (Google Identity Services, token model – bez vlastního serveru).
 * Přístupový token platí cca 1 hodinu; po vypršení je potřeba ho obnovit klepnutím
 * (prohlížeč nedovolí otevřít přihlašovací okno bez akce uživatele).
 */
import { getSettings } from '../settings';

const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
].join(' ');

const TOKEN_KEY = 'ukoly.gtoken';
const ACCOUNT_KEY = 'ukoly.gaccount';

interface StoredToken {
  access_token: string;
  expires_at: number;
}

let gisPromise: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisPromise = null;
        reject(new Error('Nepodařilo se načíst přihlášení Google (jste online?).'));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

export function getAccount(): string | null {
  return localStorage.getItem(ACCOUNT_KEY);
}

export function isConnected(): boolean {
  return !!getAccount();
}

/** Platný token z úložiště, nebo null (pak je potřeba `connect()` z kliknutí). */
export function getValidToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as StoredToken | null;
    if (t && t.expires_at > Date.now() + 60_000) return t.access_token;
  } catch {
    /* ignore */
  }
  return null;
}

/** Otevře přihlášení Google. Volat jen z obsluhy kliknutí. */
export async function connect(): Promise<string> {
  const clientId = getSettings().googleClientId;
  if (!clientId) throw new Error('Nejdřív v Nastavení vyplňte Google Client ID.');
  await loadGis();
  const google = (window as any).google;
  const hint = getAccount() ?? undefined;
  const token = await new Promise<StoredToken>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      include_granted_scopes: true,
      login_hint: hint,
      prompt: hint ? '' : 'consent',
      callback: (resp: any) => {
        if (resp.error) reject(new Error(resp.error_description || resp.error));
        else resolve({ access_token: resp.access_token, expires_at: Date.now() + Number(resp.expires_in) * 1000 });
      },
      error_callback: (err: any) => reject(new Error(err?.type === 'popup_closed' ? 'Přihlášení bylo zavřeno.' : err?.message || 'Přihlášení selhalo.')),
    });
    client.requestAccessToken();
  });
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  if (!getAccount()) {
    try {
      const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token.access_token}` },
      }).then((r) => r.json());
      localStorage.setItem(ACCOUNT_KEY, info.email ?? 'google');
    } catch {
      localStorage.setItem(ACCOUNT_KEY, 'google');
    }
  }
  return token.access_token;
}

export function disconnect(): void {
  const t = getValidToken();
  if (t) (window as any).google?.accounts?.oauth2?.revoke?.(t, () => {});
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
}

export class GoogleApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export class AuthExpiredError extends Error {
  constructor() {
    super('Přihlášení Google vypršelo');
  }
}

/** fetch na Google API s tokenem; při 401 zahodí token a vyhodí AuthExpiredError. */
export async function gfetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getValidToken();
  if (!token) throw new AuthExpiredError();
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    throw new AuthExpiredError();
  }
  return res;
}

export async function gjson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await gfetch(url, init);
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json())?.error?.message ?? '';
    } catch {
      /* ignore */
    }
    throw new GoogleApiError(res.status, `Google API ${res.status}${detail ? ': ' + detail : ''}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
