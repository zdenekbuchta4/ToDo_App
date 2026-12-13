import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ARTIFACT } from './lib/env';
import { startReminders } from './lib/reminders';
import { startAutoSync } from './lib/sync';
import { startFocusTicker } from './lib/focus';
import { updateLocationWatch } from './lib/location';
import { onLocalChange } from './lib/tasks';
import './styles.css';

if (!ARTIFACT) {
  // Offline režim a automatické aktualizace (v artefaktu service worker nejde).
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));

  // Netlify na bezplatném tarifu vkládá vpravo dole odznak „Powered by Netlify“ (iframe #nl-badge-frame),
  // který nejde skrýt a překrýval by tlačítko ➤. Dokud na stránce je, spodní lišta se posune nad něj.
  const badgeSpace = () =>
    document.documentElement.style.setProperty('--host-badge', document.getElementById('nl-badge-frame') ? '64px' : '0px');
  new MutationObserver(badgeSpace).observe(document.body, { childList: true });
  badgeSpace();

  // Požádat prohlížeč, ať data aplikace nemaže při nedostatku místa.
  void navigator.storage?.persist?.();

  startAutoSync();
  startReminders();

  // Připomínky podle místa: sledovat polohu jen tehdy, když nějaký úkol místo má.
  void updateLocationWatch();
  onLocalChange(() => void updateLocationWatch());
  setInterval(() => void updateLocationWatch(), 60_000);
}

startFocusTicker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
