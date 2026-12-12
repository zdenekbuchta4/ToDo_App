import { useEffect, useMemo, useState } from 'react';
import { connect, isConnected } from './lib/google/auth';
import { syncNow, useSyncState } from './lib/sync';
import { createProject, deleteProject, updateProject } from './lib/tasks';
import { hostOf } from './ui/create';
import { toast, useEvents, useProjects, useTasks, useToasts, useToday } from './ui/hooks';
import { QuickAdd, type QuickAddPrefill } from './ui/QuickAdd';
import { SettingsDialog } from './ui/SettingsDialog';
import { TaskDetail } from './ui/TaskDetail';
import { DoneView, ListView, SearchView, TodayView, UpcomingView } from './ui/Views';
import { VoiceDialog } from './ui/VoiceDialog';
import { FocusBadge, FocusView } from './ui/FocusView';
import { HabitsView } from './ui/HabitsView';
import { StatsView } from './ui/StatsView';
import { askConfirm, askText, DialogHost } from './ui/dialog';
import { ARTIFACT } from './lib/env';

type View =
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'all' }
  | { kind: 'inbox' }
  | { kind: 'project'; id: string }
  | { kind: 'done' }
  | { kind: 'focus' }
  | { kind: 'habits' }
  | { kind: 'stats' };

const TOOL_TITLES = { focus: 'Pomodoro', habits: 'Návyky', stats: 'Statistiky' } as const;

export function App() {
  const today = useToday();
  const tasks = useTasks();
  const projects = useProjects();
  const events = useEvents();
  const [view, setView] = useState<View>({ kind: 'today' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState('');
  const [prefill, setPrefill] = useState<QuickAddPrefill>();
  const [focusNew, setFocusNew] = useState(false);

  // Sdílení z jiných aplikací (Android „Sdílet“) a zkratky z ikony
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const sTitle = p.get('share_title') ?? '';
    const sText = p.get('share_text') ?? '';
    const sUrl = p.get('share_url') ?? '';
    if (sTitle || sText || sUrl) {
      const url = sUrl || sText.match(/https?:\/\/\S+/)?.[0] || '';
      const text = sText.replace(url, '').trim();
      const title = sTitle || text || hostOf(url);
      setPrefill({ text: title, links: url ? [{ url, title: sTitle || undefined }] : [], nonce: Date.now() });
    }
    if (p.get('voice')) setVoiceOpen(true);
    if (p.get('new')) setFocusNew(true);
    const v = p.get('view');
    if (v === 'focus' || v === 'habits' || v === 'stats') setView({ kind: v });
    if (p.toString()) history.replaceState(null, '', location.pathname);
  }, []);

  // Klávesové zkratky na PC: „n“ nový úkol, „v“ hlas, „/“ hledat
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (openId || settingsOpen || voiceOpen) return;
      if (e.key === 'n') {
        e.preventDefault();
        (document.querySelector('.quick-add input') as HTMLInputElement | null)?.focus();
      } else if (e.key === 'v') {
        e.preventDefault();
        setVoiceOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        (document.querySelector('.search input') as HTMLInputElement | null)?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, settingsOpen, voiceOpen]);

  const project = view.kind === 'project' ? projects.find((p) => p.id === view.id) : undefined;
  const ctx = useMemo(
    () => ({
      projectId: view.kind === 'project' ? view.id : undefined,
      defaultDate: view.kind === 'today' ? today : undefined,
    }),
    [view, today],
  );

  const counts = useMemo(() => {
    const active = tasks.filter((t) => !t.done);
    return {
      today: active.filter((t) => t.dueDate && t.dueDate <= today).length,
      all: active.length,
      inbox: active.filter((t) => !t.projectId).length,
      byProject: (id: string) => active.filter((t) => t.projectId === id).length,
    };
  }, [tasks, today]);

  const toolView = view.kind === 'focus' || view.kind === 'habits' || view.kind === 'stats';
  const title = query
    ? 'Hledání'
    : toolView
      ? TOOL_TITLES[view.kind as keyof typeof TOOL_TITLES]
      : view.kind === 'today'
      ? 'Dnes'
      : view.kind === 'upcoming'
        ? 'Nadcházející'
        : view.kind === 'all'
          ? 'Všechny úkoly'
          : view.kind === 'inbox'
            ? 'Bez projektu'
            : view.kind === 'done'
              ? 'Hotové'
              : (project?.name ?? 'Projekt');

  function go(v: View) {
    setView(v);
    setQuery('');
    setDrawer(false);
  }

  const common = { tasks, projects, events, today, onOpen: setOpenId };

  return (
    <div className={`app ${drawer ? 'drawer-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" /> Úkoly
        </div>
        <nav>
          <NavItem icon="☀️" label="Dnes" count={counts.today} active={view.kind === 'today'} onClick={() => go({ kind: 'today' })} />
          <NavItem icon="📆" label="Nadcházející" active={view.kind === 'upcoming'} onClick={() => go({ kind: 'upcoming' })} />
          <NavItem icon="📋" label="Všechny úkoly" count={counts.all} active={view.kind === 'all'} onClick={() => go({ kind: 'all' })} />
          <NavItem icon="📥" label="Bez projektu" count={counts.inbox} active={view.kind === 'inbox'} onClick={() => go({ kind: 'inbox' })} />
          <NavItem icon="✅" label="Hotové" active={view.kind === 'done'} onClick={() => go({ kind: 'done' })} />
        </nav>
        <div className="nav-head">Nástroje</div>
        <nav>
          <NavItem icon="🍅" label="Pomodoro" active={view.kind === 'focus'} onClick={() => go({ kind: 'focus' })} />
          <NavItem icon="🔥" label="Návyky" active={view.kind === 'habits'} onClick={() => go({ kind: 'habits' })} />
          <NavItem icon="📊" label="Statistiky" active={view.kind === 'stats'} onClick={() => go({ kind: 'stats' })} />
        </nav>
        <div className="nav-head">
          Projekty
          <button
            className="icon-btn small"
            title="Nový projekt"
            onClick={async () => {
              const name = await askText('Název nového projektu', '', 'Vytvořit');
              if (name) go({ kind: 'project', id: (await createProject(name)).id });
            }}
          >
            ＋
          </button>
        </div>
        <nav>
          {projects.map((p) => (
            <NavItem
              key={p.id}
              icon={<i className="dot" style={{ background: p.color }} />}
              label={p.name}
              count={counts.byProject(p.id)}
              active={view.kind === 'project' && view.id === p.id}
              onClick={() => go({ kind: 'project', id: p.id })}
            />
          ))}
          {!projects.length && <p className="muted small-pad">Projekt založíte i v zadání: „#Práce“.</p>}
        </nav>
        <div className="sidebar-foot">
          <button className="btn ghost" onClick={() => (setSettingsOpen(true), setDrawer(false))}>
            ⚙️ Nastavení
          </button>
        </div>
      </aside>
      <div className="scrim" onClick={() => setDrawer(false)} />

      <main>
        <header className="topbar">
          <button className="icon-btn menu" onClick={() => setDrawer(true)} aria-label="Menu">
            ☰
          </button>
          <h1>
            {project && <i className="dot" style={{ background: project.color }} />}
            {title}
          </h1>
          {project && !query && (
            <span className="project-actions">
              <button
                className="icon-btn small"
                title="Přejmenovat projekt"
                onClick={async () => {
                  const name = await askText('Nový název projektu', project.name);
                  if (name) void updateProject(project.id, { name });
                }}
              >
                ✏️
              </button>
              <button
                className="icon-btn small"
                title="Smazat projekt"
                onClick={async () => {
                  if (await askConfirm(`Smazat projekt „${project.name}“? Úkoly zůstanou bez projektu.`)) {
                    await deleteProject(project.id);
                    go({ kind: 'all' });
                  }
                }}
              >
                🗑️
              </button>
            </span>
          )}
          <div className="search">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat…" aria-label="Hledat" />
          </div>
          <FocusBadge onClick={() => go({ kind: 'focus' })} />
          <SyncBadge />
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Nastavení">
            ⚙️
          </button>
        </header>

        <AuthBanner />
        {ARTIFACT && <DemoBanner />}

        <div className="content">
          {query ? (
            <SearchView {...common} query={query} />
          ) : view.kind === 'today' ? (
            <TodayView {...common} />
          ) : view.kind === 'upcoming' ? (
            <UpcomingView {...common} />
          ) : view.kind === 'all' ? (
            <ListView {...common} />
          ) : view.kind === 'inbox' ? (
            <ListView {...common} projectId={null} />
          ) : view.kind === 'done' ? (
            <DoneView {...common} />
          ) : view.kind === 'focus' ? (
            <FocusView tasks={tasks} today={today} onOpen={setOpenId} />
          ) : view.kind === 'habits' ? (
            <HabitsView today={today} />
          ) : view.kind === 'stats' ? (
            <StatsView tasks={tasks} today={today} />
          ) : (
            <ListView {...common} projectId={view.id} />
          )}
        </div>

        {(!toolView || query) && <QuickAdd today={today} ctx={ctx} onVoice={() => setVoiceOpen(true)} prefill={prefill} autoFocus={focusNew} />}
      </main>

      {openId && <TaskDetail id={openId} projects={projects} today={today} onClose={() => setOpenId(null)} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {voiceOpen && <VoiceDialog today={today} ctx={ctx} onClose={() => setVoiceOpen(false)} />}
      <Toasts />
      <DialogHost />
    </div>
  );
}

function NavItem({ icon, label, count, active, onClick }: { icon: React.ReactNode; label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
      {!!count && <span className="count">{count}</span>}
    </button>
  );
}

async function reconnect() {
  try {
    await connect();
    await syncNow();
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e));
  }
}

function SyncBadge() {
  const s = useSyncState();
  if (s.kind === 'off') return null;
  const map = {
    idle: ['☁️', 'Synchronizováno – klepnutím synchronizovat znovu'],
    syncing: ['🔄', 'Synchronizuji…'],
    'needs-auth': ['🔑', 'Obnovit přihlášení Google'],
    offline: ['📴', 'Offline – změny se odešlou po připojení'],
    error: ['⚠️', s.kind === 'error' ? `Chyba synchronizace: ${s.message}` : ''],
  } as const;
  const [icon, label] = map[s.kind];
  return (
    <button className={`icon-btn sync ${s.kind}`} title={label} aria-label={label} onClick={() => (s.kind === 'needs-auth' ? void reconnect() : void syncNow())}>
      {icon}
    </button>
  );
}

function AuthBanner() {
  const s = useSyncState();
  if (s.kind !== 'needs-auth' || !isConnected()) return null;
  return (
    <div className="banner">
      Synchronizace s Googlem čeká na obnovení přihlášení.
      <button className="btn primary small" onClick={() => void reconnect()}>
        Obnovit
      </button>
    </div>
  );
}

function DemoBanner() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem('ukoly.demoBanner') === '0';
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  return (
    <div className="banner demo">
      Ukázková verze: data zůstávají jen v tomto prohlížeči, bez Googlu a diktování.
      <button
        className="icon-btn small"
        aria-label="Skrýt"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem('ukoly.demoBanner', '0');
          } catch {
            /* úložiště není k dispozici */
          }
        }}
      >
        ✕
      </button>
    </div>
  );
}

function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast">
          {t.text}
          {t.action && (
            <button className="link-btn" onClick={t.action.run}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
