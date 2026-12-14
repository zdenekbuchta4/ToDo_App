import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { db, getMeta } from '../lib/db';
import { connect, disconnect, getAccount } from '../lib/google/auth';
import type { CalendarInfo } from '../lib/google/calendar';
import { mergeData, type SyncData } from '../lib/merge';
import { notificationsSupported, requestNotifications } from '../lib/reminders';
import { saveSettings, useSettings } from '../lib/settings';
import { applyMerged, markDisconnected, snapshot, syncNow, useSyncState } from '../lib/sync';
import { toast } from './hooks';
import { askConfirm, askText } from './dialog';
import { ARTIFACT } from '../lib/env';
import { createPlace, updatePlace } from '../lib/habits';
import { currentPosition, useLocationStatus } from '../lib/location';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const sync = useSyncState();
  const [account, setAccount] = useState(getAccount());
  const [clientId, setClientId] = useState(s.googleClientId);
  const [key, setKey] = useState(s.anthropicKey);
  const [perm, setPerm] = useState(notificationsSupported() ? Notification.permission : 'denied');
  const calendars = useLiveQuery(() => getMeta<CalendarInfo[]>('calendars', []), [sync], []);
  const importRef = useRef<HTMLInputElement>(null);

  async function onConnect() {
    try {
      if (clientId.trim() !== s.googleClientId) saveSettings({ googleClientId: clientId.trim() });
      await connect();
      setAccount(getAccount());
      toast('Google účet připojen');
      await syncNow();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    }
  }

  async function exportData() {
    const data = await snapshot();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ukoly-zaloha-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function importData(file: File | undefined) {
    if (!file) return;
    try {
      const remote = JSON.parse(await file.text()) as SyncData;
      if (!Array.isArray(remote.tasks)) throw new Error('Soubor neobsahuje úkoly.');
      const local = await snapshot();
      const n = await applyMerged(local, mergeData(local, remote));
      toast(`Ze zálohy obnoveno úkolů: ${n}`);
      void syncNow();
    } catch (e) {
      toast('Import selhal: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  const writable = calendars.filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer');
  const calId = (c: CalendarInfo) => (c.primary ? 'primary' : c.id);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal settings" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Nastavení">
        <header className="modal-head">
          <h2>Nastavení</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>

        {ARTIFACT ? (
          <section className="section">
            <h3>Ukázková verze</h3>
            <p className="muted">
              Tato verze běží jako artefakt v Claude. Data zůstávají jen v tomto prohlížeči a nesynchronizují se s Googlem.
              Diktování, oznámení a připomínky podle místa tu nefungují. Plnou verzi nainstalujete z vlastní adresy (Netlify).
            </p>
          </section>
        ) : (
        <section className="section">
          <h3>Google účet a synchronizace</h3>
          <p className="muted">
            Úkoly a fotky se ukládají do skryté složky aplikace ve vašem Google Disku a úkoly s časem se zapisují do Google
            Kalendáře. Díky tomu máte stejná data v telefonu i v PC.
          </p>
          {!account ? (
            <>
              <label className="stack">
                <span>Google OAuth Client ID</span>
                <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="1234…apps.googleusercontent.com" />
                <small className="muted">Jak ho získat, popisuje soubor README.md (jednorázové nastavení v Google Cloud Console).</small>
              </label>
              <button className="btn primary" onClick={onConnect} disabled={!clientId.trim()}>
                Přihlásit se přes Google
              </button>
            </>
          ) : (
            <>
              <p>
                Připojeno: <b>{account}</b>
              </p>
              <p className="muted">
                Stav:{' '}
                {sync.kind === 'idle'
                  ? `synchronizováno${sync.at ? ' ' + new Date(sync.at).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }) : ''}`
                  : sync.kind === 'syncing'
                    ? 'synchronizuji…'
                    : sync.kind === 'needs-auth'
                      ? 'je potřeba obnovit přihlášení'
                      : sync.kind === 'offline'
                        ? 'offline'
                        : sync.kind === 'error'
                          ? 'chyba – ' + sync.message
                          : 'vypnuto'}
              </p>
              <div className="row">
                {sync.kind === 'needs-auth' ? (
                  <button className="btn primary" onClick={onConnect}>
                    Obnovit přihlášení
                  </button>
                ) : (
                  <button className="btn" onClick={() => void syncNow()}>
                    Synchronizovat teď
                  </button>
                )}
                <button
                  className="btn"
                  onClick={async () => {
                    if (await askConfirm('Odpojit Google účet? Data v tomto zařízení zůstanou.', 'Odpojit')) {
                      disconnect();
                      markDisconnected();
                      setAccount(null);
                    }
                  }}
                >
                  Odpojit
                </button>
              </div>
            </>
          )}
        </section>
        )}

        {account && (
          <section className="section">
            <h3>Kalendář</h3>
            <label className="stack">
              <span>Zapisovat úkoly do kalendáře</span>
              <select value={s.writeCalendarId} onChange={(e) => saveSettings({ writeCalendarId: e.target.value })}>
                {!writable.length && <option value="primary">Hlavní kalendář</option>}
                {writable.map((c) => (
                  <option key={c.id} value={calId(c)}>
                    {c.summary}
                    {c.primary ? ' (hlavní)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline">
              <input type="checkbox" checked={s.syncDateOnly} onChange={(e) => saveSettings({ syncDateOnly: e.target.checked })} />
              zapisovat i úkoly bez času (jako celodenní)
            </label>
            <small className="muted">Tyto dvě volby platí pro všechna vaše zařízení (synchronizují se přes Disk).</small>
            {calendars.length > 0 && (
              <div className="stack">
                <span>Zobrazovat v přehledu</span>
                {calendars.map((c) => {
                  const id = calId(c);
                  const on = s.showCalendarIds.includes(id);
                  return (
                    <label key={c.id} className="inline">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          saveSettings({ showCalendarIds: on ? s.showCalendarIds.filter((x) => x !== id) : [...s.showCalendarIds, id] })
                        }
                      />
                      <i className="dot" style={{ background: c.backgroundColor }} />
                      {c.summary}
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="section">
          <h3>Připomínky</h3>
          <label className="stack">
            <span>Výchozí připomenutí u úkolů s časem</span>
            <select value={s.defaultReminderMin} onChange={(e) => saveSettings({ defaultReminderMin: Number(e.target.value) })}>
              <option value={-1}>Žádné</option>
              <option value={0}>V čase úkolu</option>
              <option value={5}>5 min předem</option>
              <option value={10}>10 min předem</option>
              <option value={15}>15 min předem</option>
              <option value={30}>30 min předem</option>
              <option value={60}>1 h předem</option>
            </select>
          </label>
          <label className="stack">
            <span>Výchozí délka v kalendáři</span>
            <select value={s.defaultDurationMin} onChange={(e) => saveSettings({ defaultDurationMin: Number(e.target.value) })}>
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h`}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            Spolehlivé upozornění i se zavřenou aplikací zajistí Google Kalendář. Dokud je aplikace otevřená, upozorňuje i sama.
          </p>
          {!ARTIFACT && notificationsSupported() && perm !== 'granted' && (
            <button className="btn" onClick={async () => setPerm(await requestNotifications())}>
              Povolit oznámení
            </button>
          )}
          {perm === 'granted' && <p className="muted">✓ Oznámení jsou povolena.</p>}
        </section>

        <section className="section">
          <h3>Plánování</h3>
          <div className="row">
            <label className="stack">
              <span>Pracovní doba od</span>
              <input type="time" value={s.workStart} onChange={(e) => e.target.value && saveSettings({ workStart: e.target.value })} />
            </label>
            <label className="stack">
              <span>do</span>
              <input type="time" value={s.workEnd} onChange={(e) => e.target.value && saveSettings({ workEnd: e.target.value })} />
            </label>
          </div>
          <p className="muted">V tomto rozmezí hledá „Naplánovat den“ a „Najít volný čas“ místo mezi událostmi v kalendáři.</p>
        </section>

        {!ARTIFACT && <PlacesSection />}

        {!ARTIFACT && (
        <section className="section">
          <h3>Claude (volitelné, placené)</h3>
          <p className="muted">
            S vlastním API klíčem pro Claude (Anthropic) navíc funguje chytřejší diktování, úkol z fotky, rozpad na kroky a shrnutí dne.
            Klíč zůstává jen v tomto zařízení a do Anthropic API se posílá jen text, fotka nebo úkol, u kterého funkci použijete.
            Bez klíče aplikace funguje plně, jen tyto ✨ funkce se nezobrazí.
          </p>
          <div className="row">
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" autoComplete="off" />
            <button className="btn" onClick={() => (saveSettings({ anthropicKey: key.trim() }), toast(key.trim() ? 'Klíč uložen' : 'Klíč odebrán'))}>
              Uložit
            </button>
          </div>
        </section>
        )}

        <section className="section">
          <h3>Záloha</h3>
          {ARTIFACT && <p className="muted">Sem můžete nahrát zálohu (JSON) stáhnutou z plné verze a vyzkoušet ji na svých datech.</p>}
          <div className="row">
            {!ARTIFACT && (
              <button className="btn" onClick={exportData}>
                Stáhnout zálohu (JSON)
              </button>
            )}
            <button className="btn" onClick={() => importRef.current?.click()}>
              Obnovit ze zálohy
            </button>
            <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importData(e.target.files?.[0])} />
          </div>
        </section>
      </div>
    </div>
  );
}

function PlacesSection() {
  const places = useLiveQuery(() => db.places.filter((p) => !p.deleted).toArray(), [], []);
  const status = useLocationStatus();
  const [busy, setBusy] = useState(false);

  async function addHere() {
    setBusy(true);
    try {
      const pos = await currentPosition();
      const name = await askText(`Název místa (přesnost polohy ±${Math.round(pos.accuracy)} m)`, 'Domov');
      if (name) {
        await createPlace(name, pos.lat, pos.lng, Math.max(100, Math.min(500, Math.round(pos.accuracy * 2))));
        toast(`Místo „${name}“ uloženo`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <h3>Místa pro připomínky</h3>
      <p className="muted">
        Uložte místo, kde právě jste (domov, práce, obchod). V detailu úkolu pak zvolíte „Připomenout na místě“. Hlídání polohy
        funguje, dokud je aplikace otevřená (i na pozadí, pokud ji systém neuspí) – zavřená webová aplikace polohu sledovat nemůže.
      </p>
      {places.length > 0 && (
        <ul className="places">
          {places.map((p) => (
            <li key={p.id}>
              📍 <b>{p.name}</b>
              <select value={p.radiusM} onChange={(e) => void updatePlace(p.id, { radiusM: Number(e.target.value) })} aria-label="Okruh">
                {[100, 150, 250, 500, 1000].map((r) => (
                  <option key={r} value={r}>
                    okruh {r} m
                  </option>
                ))}
              </select>
              <button className="icon-btn small" onClick={async () => (await askConfirm(`Smazat místo „${p.name}“?`)) && void updatePlace(p.id, { deleted: true })} aria-label="Smazat místo">
                🗑️
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn" disabled={busy} onClick={() => void addHere()}>
        {busy ? 'Zjišťuji polohu…' : '＋ Přidat místo, kde právě jsem'}
      </button>
      {status === 'watching' && <p className="muted">✓ Poloha se hlídá pro úkoly s místem.</p>}
      {status === 'denied' && <p className="error">Přístup k poloze je zamítnutý – povolte ho v nastavení prohlížeče.</p>}
    </section>
  );
}
