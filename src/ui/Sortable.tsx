import { useEffect, useRef, useState } from 'react';
import { moveItem, type Ordered } from '../lib/order';

/**
 * Svislý seznam řaditelný přetažením (menu: projekty, obchody).
 * - Myš: chytit kdekoli na položce a táhnout (po posunu o pár pixelů; obyčejné kliknutí dál otevírá položku).
 * - Dotyk: táhnout za úchyt ⠿ (jinde by tah prstem bránil posouvání menu).
 * - Klávesnice: Alt + šipka nahoru / dolů na položce.
 * Pořadí se ukládá až po puštění (`onReorder` dostane celý seznam v novém pořadí).
 */
export function SortableList<T extends Ordered>({
  items,
  onReorder,
  render,
  label,
}: {
  items: T[];
  onReorder: (next: T[]) => void;
  render: (item: T) => React.ReactNode;
  label: string;
}) {
  const [preview, setPreview] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<string[] | null>(null);
  const suppressClick = useRef(false);

  // Zobrazené pořadí: během tahu a těsně po něm náhled, jinak data. Náhled drží aktuální objekty z `items`
  // a nové položky (např. z jiného zařízení) přidá na konec.
  const byId = new Map(items.map((i) => [i.id, i]));
  const shown = preview
    ? [...preview.map((id) => byId.get(id)).filter((x): x is T => !!x), ...items.filter((i) => !preview.includes(i.id))]
    : items;

  // Po uložení počkat, až data dorazí v novém pořadí (jinak by seznam na okamžik skočil zpět).
  useEffect(() => {
    if (!preview || dragId) return;
    const same = items.length === preview.length && items.every((i, n) => i.id === preview[n]);
    if (same) return setPreviewBoth(null);
    const t = setTimeout(() => setPreviewBoth(null), 1500);
    return () => clearTimeout(t);
  }, [items, preview, dragId]);

  function setPreviewBoth(v: string[] | null) {
    previewRef.current = v;
    setPreview(v);
  }

  function onPointerDown(e: React.PointerEvent, id: string, fromHandle: boolean) {
    if (e.button !== 0) return;
    const touch = e.pointerType !== 'mouse';
    if (touch && !fromHandle) return;
    if (fromHandle) e.preventDefault();
    const startY = e.clientY;
    let active = false;

    const start = () => {
      active = true;
      setDragId(id);
      setPreviewBoth(items.map((i) => i.id));
      document.body.classList.add('sorting');
    };
    if (fromHandle && touch) start();

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!active) {
        if (Math.abs(ev.clientY - startY) < 6) return;
        start();
      }
      ev.preventDefault();
      // cílová pozice = kolik ostatních položek má střed nad ukazatelem
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-sort-id]') ?? [])];
      const idx = rows.filter((r) => r.dataset.sortId !== id && r.getBoundingClientRect().top + r.offsetHeight / 2 < ev.clientY).length;
      const cur = previewRef.current ?? items.map((i) => i.id);
      const next = moveItem(cur.map((x) => ({ id: x, order: 0 })), id, idx).map((x) => x.id);
      if (next.join() !== cur.join()) setPreviewBoth(next);
    };

    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!active) return;
      document.body.classList.remove('sorting');
      setDragId(null);
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const order = previewRef.current;
      if (ev.type === 'pointercancel' || !order) return setPreviewBoth(null);
      if (order.join() !== items.map((i) => i.id).join()) {
        onReorder(order.map((x) => byId.get(x)).filter((x): x is T => !!x));
      } else setPreviewBoth(null);
    };

    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function onKeyDown(e: React.KeyboardEvent, id: string) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const from = shown.findIndex((i) => i.id === id);
    const next = moveItem(shown, id, from + (e.key === 'ArrowUp' ? -1 : 1));
    if (next !== shown) {
      setPreviewBoth(next.map((i) => i.id));
      onReorder(next);
    }
  }

  return (
    <div ref={listRef} className="sortable" role="list" aria-label={label}>
      {shown.map((item) => (
        <div
          key={item.id}
          role="listitem"
          data-sort-id={item.id}
          className={`sortable-row ${dragId === item.id ? 'dragging' : ''}`}
          onPointerDown={(e) => onPointerDown(e, item.id, false)}
          onKeyDown={(e) => onKeyDown(e, item.id)}
          onClickCapture={(e) => {
            if (suppressClick.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          <span
            className="sort-handle"
            aria-hidden="true"
            title="Přetažením změníte pořadí"
            onPointerDown={(e) => {
              e.stopPropagation();
              onPointerDown(e, item.id, true);
            }}
          >
            ⠿
          </span>
          {render(item)}
        </div>
      ))}
    </div>
  );
}
