import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db, uid } from '../lib/db';
import {
  addItemPhoto,
  clearBought,
  createItem,
  createStore,
  deleteItem,
  removeItemPhoto,
  sortItems,
  splitShopText,
  takeShopProject,
  toggleItem,
  updateItem,
} from '../lib/shop';
import { createProject, ensureProject } from '../lib/tasks';
import type { Project, ShopItem, ShopStore } from '../lib/types';
import { hostOf } from './create';
import { askConfirm, askText } from './dialog';
import { toast, usePhotoUrl } from './hooks';
import { appendText, MicButton } from './MicButton';
import { PhotoViewer, Thumb } from './TaskDetail';

export function useShopStores(): ShopStore[] {
  return useLiveQuery(
    async () => (await db.shopStores.filter((s) => !s.deleted).toArray()).sort((a, b) => a.order - b.order),
    [],
    [],
  );
}

export function useShopItems(): ShopItem[] {
  return useLiveQuery(() => db.shopItems.filter((i) => !i.deleted).toArray(), [], []);
}

/** Ve stejném tvaru jako české počty: 1 položka, 2 položky, 5 položek. */
export function itemsLabel(n: number): string {
  return `${n} ${n === 1 ? 'položka' : n >= 2 && n <= 4 ? 'položky' : 'položek'}`;
}

// ---------------------------------------------------------------------------
// Přehled obchodů
// ---------------------------------------------------------------------------

export function ShopHome({ onOpenStore }: { onOpenStore: (id: string) => void }) {
  const stores = useShopStores();
  const items = useShopItems();
  const [name, setName] = useState('');

  async function add() {
    const n = name.trim();
    if (!n) return;
    const s = await createStore(n);
    setName('');
    onOpenStore(s.id);
  }

  return (
    <div className="shop-home">
      <p className="muted">
        Každý obchod má vlastní nákupní seznam. K položce můžete přidat popis, odkaz a fotku. Texty jde zadávat i hlasem 🎤.
      </p>
      {stores.length > 0 && (
        <ul className="store-grid">
          {stores.map((s) => {
            const open = items.filter((i) => i.storeId === s.id && !i.done);
            return (
              <li key={s.id}>
                <button className="store-card" onClick={() => onOpenStore(s.id)}>
                  <span className="store-name">
                    <i className="dot" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <span className="muted">{open.length ? itemsLabel(open.length) : 'nic nekupovat'}</span>
                  {open.length > 0 && (
                    <span className="store-preview">
                      {open
                        .sort(sortItems)
                        .slice(0, 3)
                        .map((i) => i.title)
                        .join(', ')}
                      {open.length > 3 ? '…' : ''}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="row store-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nový obchod, např. Kaufland" aria-label="Název nového obchodu" />
        <MicButton onText={setName} onDone={setName} label="Název obchodu hlasem" />
        <button type="submit" className="btn primary" disabled={!name.trim()}>
          Přidat obchod
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Seznam jednoho obchodu
// ---------------------------------------------------------------------------

export function StoreView({ store, projects, onOpenItem }: { store: ShopStore; projects: Project[]; onOpenItem: (id: string) => void }) {
  const all = useShopItems();
  const projectOf = (id?: string) => (id ? projects.find((p) => p.id === id) : undefined);
  const items = useMemo(() => all.filter((i) => i.storeId === store.id).sort(sortItems), [all, store.id]);
  const open = items.filter((i) => !i.done);
  const bought = items.filter((i) => i.done);

  return (
    <div className="store-view">
      {!items.length && <p className="empty">Seznam je prázdný. Položky přidáte dole – napsáním, hlasem 🎤 nebo s fotkou 📷.</p>}
      <ul className="list">
        {open.map((i) => (
          <ShopItemRow key={i.id} item={i} onOpen={onOpenItem} project={projectOf(i.projectId)} />
        ))}
      </ul>
      {items.length > 0 && !open.length && <p className="empty">Vše nakoupeno 🎉</p>}
      {bought.length > 0 && (
        <details className="done-today bought" open={bought.length <= 5}>
          <summary>
            V košíku ({bought.length})
            <button
              className="link-btn"
              onClick={async (e) => {
                e.preventDefault();
                if (await askConfirm(`Smazat koupené položky z košíku (${bought.length})?`, 'Smazat koupené')) {
                  const n = await clearBought(store.id);
                  toast(`Smazáno: ${itemsLabel(n)}`);
                }
              }}
            >
              Smazat koupené
            </button>
          </summary>
          <ul className="list">
            {bought.map((i) => (
              <ShopItemRow key={i.id} item={i} onOpen={onOpenItem} project={projectOf(i.projectId)} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nákupy v projektu
// ---------------------------------------------------------------------------

/** Část „Nákupy“ v projektu: nekoupené položky projektu po obchodech, koupené sbalené, a přidání položky. */
export function ProjectShopping({ project, stores, onOpenItem }: { project: Project; stores: ShopStore[]; onOpenItem: (id: string) => void }) {
  const all = useShopItems();
  const live = useMemo(() => new Set(stores.map((s) => s.id)), [stores]);
  const items = useMemo(
    () => all.filter((i) => i.projectId === project.id && live.has(i.storeId)).sort(sortItems),
    [all, project.id, live],
  );
  const open = items.filter((i) => !i.done);
  const bought = items.filter((i) => i.done);
  const groups = stores.map((s) => ({ store: s, items: open.filter((i) => i.storeId === s.id) })).filter((g) => g.items.length);

  return (
    <div className="project-shopping">
      {groups.map((g) => (
        <div key={g.store.id} className="project-store">
          <h3 className="store-sub">
            <i className="dot" style={{ background: g.store.color }} />
            {g.store.name}
          </h3>
          <ul className="list">
            {g.items.map((i) => (
              <ShopItemRow key={i.id} item={i} onOpen={onOpenItem} />
            ))}
          </ul>
        </div>
      ))}
      {!open.length && <p className="empty-day">{bought.length ? 'Vše nakoupeno 🎉' : 'Žádné nákupy. Přidáte je níže, nebo v detailu položky v obchodě zvolíte tento projekt.'}</p>}
      {bought.length > 0 && (
        <details className="done-today bought">
          <summary>V košíku ({bought.length})</summary>
          <ul className="list">
            {bought.map((i) => (
              <ShopItemRow key={i.id} item={i} onOpen={onOpenItem} />
            ))}
          </ul>
        </details>
      )}
      <ProjectShopAdd project={project} stores={stores} />
    </div>
  );
}

function ProjectShopAdd({ project, stores }: { project: Project; stores: ShopStore[] }) {
  const [text, setText] = useState('');
  const [storeId, setStoreId] = useState(() => localStorage.getItem('ukoly.lastStore') ?? '');
  const drafts = useMemo(() => splitShopText(takeShopProject(text).text), [text]);
  const store = stores.find((s) => s.id === storeId) ?? stores[0];

  async function chooseStore(v: string) {
    if (v === '__new') {
      const name = await askText('Název obchodu (např. Kaufland, Hornbach)', '', 'Vytvořit');
      if (name) pick((await createStore(name)).id);
      return;
    }
    pick(v);
  }
  function pick(id: string) {
    setStoreId(id);
    localStorage.setItem('ukoly.lastStore', id);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!store || !drafts.length) return;
    const list = drafts;
    setText('');
    for (const d of list) {
      await createItem(store.id, { title: d.title, links: d.links.map((l) => ({ id: uid(), url: l.url })), projectId: project.id });
    }
    toast(`${list.length === 1 ? `Přidáno: ${list[0].title}` : `Přidáno: ${itemsLabel(list.length)}`} (${store.name})`);
  }

  if (!stores.length) {
    return (
      <p className="muted project-shop-add">
        Nákupy do projektu přidáte, až budete mít obchod.{' '}
        <button className="link-btn" onClick={() => void chooseStore('__new')}>
          Založit obchod
        </button>
      </p>
    );
  }

  return (
    <form className="row project-shop-add" onSubmit={submit}>
      <select value={store?.id ?? ''} onChange={(e) => void chooseStore(e.target.value)} aria-label="Obchod">
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
        <option value="__new">+ Nový obchod…</option>
      </select>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Přidat nákup…"
        title="Více položek oddělte čárkou nebo slovem „a“"
        aria-label={`Nový nákup do projektu ${project.name}`}
        enterKeyHint="send"
      />
      <MicButton onText={setText} onDone={setText} label="Nákup hlasem" />
      <button type="submit" className="btn primary" disabled={!drafts.length}>
        Přidat
      </button>
    </form>
  );
}

function ShopItemRow({ item, onOpen, project }: { item: ShopItem; onOpen: (id: string) => void; project?: Project }) {
  const thumb = usePhotoUrl(item.photoIds[0]);
  return (
    <li className={`task shop-item ${item.done ? 'is-done' : ''}`} onClick={() => onOpen(item.id)}>
      <button
        className={`check ${item.done ? 'checked' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          void toggleItem(item);
        }}
        aria-label={item.done ? 'Vrátit do seznamu' : 'Koupeno'}
      >
        {item.done ? '✓' : ''}
      </button>
      <div className="task-body">
        <div className="task-title">{item.title || <em>(bez názvu)</em>}</div>
        {(project || item.notes || item.links.length > 0 || item.photoIds.length > 1) && (
          <div className="task-meta">
            {project && (
              <span className="project-chip">
                <i style={{ background: project.color }} />
                {project.name}
              </span>
            )}
            {item.notes && <span className="shop-notes">📝 {item.notes}</span>}
            {item.links.length > 0 && <span>🔗 {item.links.length === 1 ? hostOf(item.links[0].url) : item.links.length}</span>}
            {item.photoIds.length > 1 && <span>📷 {item.photoIds.length}</span>}
          </div>
        )}
      </div>
      {thumb && <img className="task-thumb" src={thumb} alt="" />}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Detail položky
// ---------------------------------------------------------------------------

export function ShopItemDetail({ id, stores, projects, onClose }: { id: string; stores: ShopStore[]; projects: Project[]; onClose: () => void }) {
  const item = useLiveQuery(() => db.shopItems.get(id), [id]);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    if (item && loadedFor.current !== item.id) {
      loadedFor.current = item.id;
      setTitle(item.title);
      setNotes(item.notes);
    }
  }, [item]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !viewer && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewer, onClose]);

  if (!item || item.deleted) return null;
  const it: ShopItem = item;
  const set = (patch: Partial<ShopItem>) => updateItem(it.id, patch);

  async function addFiles(files: FileList | File[] | null) {
    if (!files) return;
    for (const f of [...files]) if (f.type.startsWith('image/')) await addItemPhoto(it.id, f);
  }

  function addLink() {
    let url = linkUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
      new URL(url);
    } catch {
      toast('Neplatná adresa odkazu');
      return;
    }
    void set({ links: [...it.links, { id: uid(), url }] });
    setLinkUrl('');
  }

  const saveTitle = (v: string) => v.trim() && v.trim() !== it.title && set({ title: v.trim() });

  async function onProjectChange(v: string) {
    if (v === '__new') {
      const name = await askText('Název nového projektu', '', 'Vytvořit');
      if (name) void set({ projectId: (await createProject(name)).id });
      return;
    }
    void set({ projectId: v || undefined });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal detail"
        onClick={(e) => e.stopPropagation()}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            void addFiles(e.clipboardData.files);
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(e.dataTransfer.files);
        }}
        role="dialog"
        aria-label="Detail položky nákupu"
      >
        <header className="modal-head">
          <button className={`check big ${it.done ? 'checked' : ''}`} onClick={() => void toggleItem(it)} aria-label={it.done ? 'Vrátit do seznamu' : 'Koupeno'}>
            {it.done ? '✓' : ''}
          </button>
          <textarea
            className="title-edit"
            value={title}
            rows={1}
            aria-label="Název položky"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => saveTitle(title)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
          />
          <MicButton
            label="Název hlasem"
            onText={setTitle}
            onDone={(t) => {
              setTitle(t);
              void saveTitle(t);
            }}
          />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>

        <div className="fields">
          <label>
            <span>Obchod</span>
            <select value={it.storeId} onChange={(e) => void set({ storeId: e.target.value })}>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Projekt</span>
            <select value={it.projectId ?? ''} onChange={(e) => void onProjectChange(e.target.value)}>
              <option value="">Bez projektu</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__new">+ Nový projekt…</option>
            </select>
          </label>
        </div>

        <section className="section">
          <h3>Popis</h3>
          <div className="notes-wrap">
            <textarea
              className="notes"
              value={notes}
              rows={3}
              placeholder="Množství, velikost, barva, značka…"
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== it.notes && set({ notes })}
            />
            <MicButton
              label="Popis hlasem"
              onDone={(t) => {
                const next = appendText(notes, t);
                setNotes(next);
                void set({ notes: next });
              }}
            />
          </div>
        </section>

        <section className="section">
          <h3>Odkazy</h3>
          <ul className="links">
            {it.links.map((l) => (
              <li key={l.id}>
                <a href={l.url} target="_blank" rel="noopener noreferrer">
                  <span className="host">🔗 {hostOf(l.url)}</span>
                  <span className="url">{l.title || l.url}</span>
                </a>
                <button className="icon-btn small" onClick={() => void set({ links: it.links.filter((x) => x.id !== l.id) })} aria-label="Odebrat odkaz">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="row">
            <input
              type="url"
              inputMode="url"
              placeholder="Vložit odkaz (https://…)"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addLink()}
            />
            <button className="btn" onClick={addLink} disabled={!linkUrl.trim()}>
              Přidat
            </button>
          </div>
        </section>

        <section className="section">
          <h3>Fotky</h3>
          <div className="photos">
            {it.photoIds.map((pid) => (
              <Thumb key={pid} id={pid} onClick={() => setViewer(pid)} />
            ))}
            <button className="photo-add" onClick={() => camRef.current?.click()}>
              📷<span>Vyfotit</span>
            </button>
            <button className="photo-add" onClick={() => galRef.current?.click()}>
              🖼️<span>Z galerie</span>
            </button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
          <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
        </section>

        <footer className="detail-foot">
          <small className="muted">Přidáno {new Date(it.createdAt).toLocaleDateString('cs-CZ')}</small>
          <button
            className="btn danger"
            onClick={async () => {
              if (await askConfirm(`Smazat položku „${it.title}“?`)) {
                await deleteItem(it.id);
                onClose();
                toast('Položka smazána');
              }
            }}
          >
            Smazat
          </button>
        </footer>
      </div>
      {viewer && (
        <PhotoViewer
          id={viewer}
          onClose={() => setViewer(null)}
          onDelete={async () => {
            if (await askConfirm('Odebrat fotku z položky?', 'Odebrat')) {
              await removeItemPhoto(it.id, viewer);
              setViewer(null);
            }
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rychlé přidání položek (spodní lišta)
// ---------------------------------------------------------------------------

export function ShopQuickAdd({ store }: { store: ShopStore }) {
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => takeShopProject(text), [text]);
  const drafts = useMemo(() => splitShopText(parsed.text), [parsed.text]);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!drafts.length && !photos.length) return;
    // ukončí rozepsané slovo klávesnice (Android) a hned vrátí fokus, ať jde psát další položka
    inputRef.current?.blur();
    inputRef.current?.focus();
    // pole se vyčistí hned, aby šlo rovnou psát další položku i během ukládání
    const sentText = text;
    const sentPhotos = photos;
    setText('');
    setPhotos([]);
    setBusy(true);
    try {
      const list = drafts.length ? drafts : [{ title: 'Fotka', links: [] }];
      // „#Projekt“ v zadání přiřadí projekt všem položkám (neexistující projekt se založí, jako u úkolů)
      const projectId = parsed.project ? (await ensureProject(parsed.project)).id : undefined;
      for (let n = 0; n < list.length; n++) {
        const d = list[n];
        const created = await createItem(store.id, { title: d.title, links: d.links.map((l) => ({ id: uid(), url: l.url })), projectId });
        // fotky patří k první (obvykle jediné) položce
        if (n === 0) for (const p of sentPhotos) await addItemPhoto(created.id, p.blob);
      }
      toast(list.length === 1 ? `Přidáno: ${list[0].title}` : `Přidáno: ${itemsLabel(list.length)}`);
      sentPhotos.forEach((p) => URL.revokeObjectURL(p.url));
    } catch (err) {
      setText((t) => t || sentText);
      setPhotos((p) => (p.length ? p : sentPhotos));
      toast('Položku se nepodařilo uložit: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const next = [...files].filter((f) => f.type.startsWith('image/')).map((blob) => ({ blob, url: URL.createObjectURL(blob) }));
    setPhotos((p) => [...p, ...next]);
  }

  const noFocus = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

  return (
    <form className="quick-add shop" onSubmit={submit}>
      <div className="quick-row">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              addPhotos(e.clipboardData.files);
            }
          }}
          placeholder={`Přidat do ${store.name}…`}
          title="Více položek najednou oddělte čárkou nebo slovem „a“, např. „mléko a chleba a máslo“. Projekt přiřadíte zápisem #Projekt."
          enterKeyHint="send"
          aria-label="Nová položka nákupu"
        />
        <button type="button" className="icon-btn" title="Přidat fotku" {...noFocus} onClick={() => fileRef.current?.click()}>
          📷
        </button>
        <MicButton onText={setText} onDone={setText} label="Položky hlasem" />
        <button type="submit" className="icon-btn primary" disabled={busy || (!drafts.length && !photos.length)} title="Přidat (Enter)" {...noFocus}>
          ➤
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
      </div>
      {(parsed.project || drafts.length > 1 || drafts.some((d) => d.links.length) || photos.length > 0) && (
        <div className="quick-preview">
          {parsed.project && <span className="chip">📁 {parsed.project}</span>}
          {drafts.length > 1 && <span className="chip">🛒 {itemsLabel(drafts.length)}: {drafts.map((d) => d.title).join(' · ')}</span>}
          {drafts.length === 1 && drafts[0].links.map((l) => <span key={l.url} className="chip">🔗 {hostOf(l.url)}</span>)}
          {photos.map((p) => (
            <PhotoChip key={p.url} url={p.url} onRemove={() => setPhotos((x) => x.filter((y) => y.url !== p.url))} />
          ))}
        </div>
      )}
    </form>
  );
}

function PhotoChip({ url, onRemove }: { url: string; onRemove: () => void }) {
  return (
    <span className="chip photo-chip">
      <img src={url} alt="" />
      <button type="button" onClick={onRemove} aria-label="Odebrat fotku">
        ×
      </button>
    </span>
  );
}
