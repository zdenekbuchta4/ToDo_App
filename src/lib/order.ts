/** Ruční pořadí položek (projekty, obchody v menu) – čisté funkce. */

export interface Ordered {
  id: string;
  order: number;
}

/** Přesune položku `id` na pozici `toIndex` (v rámci `list`). Vrací nový seznam ve stejném tvaru. */
export function moveItem<T extends Ordered>(list: T[], id: string, toIndex: number): T[] {
  const from = list.findIndex((x) => x.id === id);
  if (from < 0) return list;
  const to = Math.max(0, Math.min(list.length - 1, toIndex));
  if (from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Nové hodnoty `order` pro seznam v požadovaném pořadí: 1, 2, 3… Vrací jen položky, kterým se pořadí změnilo,
 * aby se při synchronizaci zbytečně nepřepisovaly ostatní. Nově založené položky mají order = Date.now(),
 * takže se zařadí na konec.
 */
export function renumber<T extends Ordered>(list: T[]): { id: string; order: number }[] {
  return list.map((x, i) => ({ id: x.id, order: i + 1 })).filter((x, i) => list[i].order !== x.order);
}
