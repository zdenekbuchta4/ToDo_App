import { useEffect, useMemo, useRef, useState } from 'react';
import { connect, isConnected } from './lib/google/auth';
import { syncNow, useSyncState } from './lib/sync';
import { createProject, deleteProject, reorderProjects, updateProject } from './lib/tasks';
import { SortableList } from './ui/Sortable';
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
import { ProjectShopping, ShopHome, ShopItemDetail, ShopQuickAdd, StoreView, useShopItems, useShopStores } from './ui/ShoppingView';
import { createStore, deleteStore, reorderStores, updateStore } from './lib/shop';
import { HelpView } from './ui/HelpView';
import { stopSpeaking } from './lib/tts';

type View =
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'all' }
  | { kind: 'inbox' }
  | { kind: 'project'; id: string }
  | { kind: 'done' }
  | { kind: 'focus' }
  | { kind: 'habits' }
  | { kind: 'stats' }
  | { kind: 'shops' }
  | { kind: 'store'; id: string }
  | { kind: 'help' };

const TOOL_TITLES = { focus: 'Pomodoro', habits: 'Návyky', stats: 'Statistiky', shops: 'Nákupní seznam', store: 'Obchod', help: 'Nápověda' } as const;

export function App() {
  const today = useToday();
  const tasks = useTasks();
  const projects = useProjects();
  const events = useEvents();
  const stores = useShopStores();
  const shopItems = useShopItems();
  const [view, setView] = useState<View>({ kind: 'today' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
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
    if (v === 'focus' || v === 'habits' || v === 'stats' || v === 'shops' || v === 'help') setView({ kind: v });
    if (p.toString()) history.replaceState(null, '', location.pathname);
  }, []);

  // Klávesové zkratky na PC: „n“ nový úkol, „v“ hlas, „/“ hledat
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (openId || openItemId || settingsOpen || voiceOpen) return;
      if (e.key === 'n') {
        e.preventDefault();
        (document.querySelector('.quick-add input') as HTMLInputElement | null)?.focus();
      } else if (e.key === 'v') {
        e.preventDefault();
        // v nákupním seznamu diktuje do jeho vlastního pole
        const shopMic = document.querySelector('.quick-add .mic') as HTMLButtonElement | null;
        if (document.querySelector('.quick-add.shop') && shopMic) shopMic.click();
        else setVoiceOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        (document.querySelector('.search input') as HTMLInputElement | null)?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, openItemId, settingsOpen, voiceOpen]);

  const [collapsed, toggleSection] = useCollapsed();
  const project = view.kind === 'project' ? projects.find((p) => p.id === view.id) : undefined;
  const store = view.kind === 'store' ? stores.find((s) => s.id === view.id) : undefined;

  // Smazaný obchod (i na jiném zařízení) → zpět na přehled obchodů. Jen u obchodu, který už v seznamu
  // byl – právě založený obchod se v něm objeví až s malým zpožděním.
  const seenStores = useRef(new Set<string>());
  useEffect(() => {
    stores.forEach((s) => seenStores.current.add(s.id));
    if (view.kind === 'store' && !store && seenStores.current.has(view.id)) setView({ kind: 'shops' });
  }, [view, store, stores]);

  // Předčítání nápovědy skončí s odchodem z nápovědy
  useEffect(() => {
    if (view.kind !== 'help') stopSpeaking();
  }, [view.kind]);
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

  const openShopCount = useMemo(() => {
    const live = new Set(stores.map((s) => s.id));
    return (storeId?: string, projectId?: string) =>
      shopItems.filter(
        (i) => !i.done && (storeId ? i.storeId === storeId : live.has(i.storeId)) && (!projectId || i.projectId === projectId),
      ).length;
  }, [stores, shopItems]);

  const shopOrHelp = view.kind === 'shops' || view.kind === 'store' || view.kind === 'help';
  const toolView = view.kind === 'focus' || view.kind === 'habits' || view.kind === 'stats' || view.kind === 'shops' || view.kind === 'store' || view.kind === 'help';
  const title = query
    ? 'Hledání'
    : store
      ? store.name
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
          <CollapseToggle label="Nákupy" collapsed={collapsed.stores} count={stores.length} onToggle={() => toggleSection('stores')} />
          <button
            className="icon-btn small"
            title="Nový obchod"
            onClick={async () => {
              const name = await askText('Název obchodu (např. Kaufland, Hornbach)', '', 'Vytvořit');
              if (name) go({ kind: 'store', id: (await createStore(name)).id });
            }}
          >
            ＋
          </button>
        </div>
        <nav>
          <NavItem icon="🛒" label="Nákupní seznam" count={openShopCount()} active={view.kind === 'shops'} onClick={() => go({ kind: 'shops' })} />
          {!collapsed.stores && (
            <SortableList
              label="Obchody"
              items={stores}
              onReorder={(next) => void reorderStores(next)}
              render={(s) => (
                <NavItem
                  icon={<i className="dot" style={{ background: s.color }} />}
                  label={s.name}
                  count={openShopCount(s.id)}
                  active={view.kind === 'store' && view.id === s.id}
                  onClick={() => go({ kind: 'store', id: s.id })}
                />
              )}
            />
          )}
        </nav>
        <div className="nav-head">
          <CollapseToggle label="Projekty" collapsed={collapsed.projects} count={projects.length} onToggle={() => toggleSection('projects')} />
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
          {!collapsed.projects && (
            <SortableList
              label="Projekty"
              items={projects}
              onReorder={(next) => void reorderProjects(next)}
              render={(p) => (
                <NavItem
                  icon={<i className="dot" style={{ background: p.color }} />}
                  label={p.name}
                  count={counts.byProject(p.id) + openShopCount(undefined, p.id)}
                  active={view.kind === 'project' && view.id === p.id}
                  onClick={() => go({ kind: 'project', id: p.id })}
                />
              )}
            />
          )}
          {!projects.length && <p className="muted small-pad">Projekt založíte i v zadání: „#Práce“.</p>}
        </nav>
        <div className="sidebar-foot">
          <button className={`btn ghost ${view.kind === 'help' ? 'active' : ''}`} onClick={() => go({ kind: 'help' })}>
            ❓ Nápověda
          </button>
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
            {store && !query && <i className="dot" style={{ background: store.color }} />}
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
                  if (await askConfirm(`Smazat projekt „${project.name}“? Úkoly i nákupy zůstanou, jen bez projektu.`)) {
                    await deleteProject(project.id);
                    go({ kind: 'all' });
                  }
                }}
              >
                🗑️
              </button>
            </span>
          )}
          {store && !query && (
            <span className="project-actions">
              <button
                className="icon-btn small"
                title="Přejmenovat obchod"
                onClick={async () => {
                  const name = await askText('Nový název obchodu', store.name);
                  if (name) void updateStore(store.id, { name });
                }}
              >
                ✏️
              </button>
              <button
                className="icon-btn small"
                title="Smazat obchod"
                onClick={async () => {
                  const n = openShopCount(store.id);
                  if (await askConfirm(`Smazat obchod „${store.name}“${n ? ` i s jeho položkami (nekoupené: ${n})` : ''}?`)) {
                    await deleteStore(store.id);
                    go({ kind: 'shops' });
                  }
                }}
              >
                🗑️
              </button>
            </span>
          )}
          {/* hledání prohledává jen úkoly – v nákupním seznamu a nápovědě by mátlo a bralo místo názvu */}
          {(query || !shopOrHelp) && (
            <div className="search">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat…" aria-label="Hledat" />
            </div>
          )}
          {shopOrHelp && !query && <span className="topbar-spacer" />}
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
          ) : view.kind === 'shops' ? (
            <ShopHome onOpenStore={(id) => go({ kind: 'store', id })} />
          ) : view.kind === 'store' ? (
            store ? <StoreView store={store} projects={projects} onOpenItem={setOpenItemId} /> : null
          ) : view.kind === 'help' ? (
            <HelpView />
          ) : project ? (
            <>
              <section>
                <h2 className="group category">
                  ✅ Úkoly <span className="count">{counts.byProject(project.id)}</span>
                </h2>
                <ListView {...common} projectId={project.id} />
              </section>
              <section>
                <h2 className="group category">
                  🛒 Nákupy <span className="count">{openShopCount(undefined, project.id)}</span>
                </h2>
                <ProjectShopping project={project} stores={stores} onOpenItem={setOpenItemId} />
              </section>
            </>
          ) : null}
        </div>

        {(!toolView || query) && <QuickAdd today={today} ctx={ctx} onVoice={() => setVoiceOpen(true)} prefill={prefill} autoFocus={focusNew} />}
        {store && !query && <ShopQuickAdd key={store.id} store={store} />}
      </main>

      {openId && <TaskDetail id={openId} projects={projects} today={today} onClose={() => setOpenId(null)} />}
      {openItemId && <ShopItemDetail id={openItemId} stores={stores} projects={projects} onClose={() => setOpenItemId(null)} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {voiceOpen && <VoiceDialog today={today} ctx={ctx} onClose={() => setVoiceOpen(false)} />}
      <Toasts />
      <DialogHost />
    </div>
  );
}

type NavSection = 'stores' | 'projects';
const COLLAPSE_KEY = 'ukoly.navCollapsed';

/** Sbalené sekce menu (pamatuje si každé zařízení zvlášť). */
function useCollapsed(): [Record<NavSection, boolean>, (s: NavSection) => void] {
  const [state, setState] = useState<Record<NavSection, boolean>>(() => {
    try {
      return { stores: false, projects: false, ...JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '{}') };
    } catch {
      return { stores: false, projects: false };
    }
  });
  const toggle = (s: NavSection) =>
    setState((cur) => {
      const next = { ...cur, [s]: !cur[s] };
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next));
      return next;
    });
  return [state, toggle];
}

function CollapseToggle({ label, collapsed, count, onToggle }: { label: string; collapsed: boolean; count: number; onToggle: () => void }) {
  return (
    <button
      className="nav-toggle"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-label={`${label} – ${collapsed ? 'rozbalit' : 'sbalit'}`}
      title={collapsed ? 'Rozbalit' : 'Sbalit'}
    >
      <span className={`chev ${collapsed ? 'closed' : ''}`} aria-hidden="true">
        ▾
      </span>
      {label}
      {collapsed && count > 0 && <span className="count"> ({count})</span>}
    </button>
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
