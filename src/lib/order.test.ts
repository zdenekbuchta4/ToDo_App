import { describe, expect, it } from 'vitest';
import { moveItem, renumber } from './order';

const list = (orders: number[]) => orders.map((order, i) => ({ id: String.fromCharCode(97 + i), order }));
const ids = (l: { id: string }[]) => l.map((x) => x.id).join('');

describe('moveItem', () => {
  it('přesune nahoru i dolů', () => {
    const l = list([1, 2, 3, 4]);
    expect(ids(moveItem(l, 'd', 0))).toBe('dabc');
    expect(ids(moveItem(l, 'a', 2))).toBe('bcad');
  });

  it('mimo rozsah zařadí na kraj; stejná pozice nebo neznámé id vrátí původní seznam', () => {
    const l = list([1, 2, 3]);
    expect(ids(moveItem(l, 'a', 99))).toBe('bca');
    expect(ids(moveItem(l, 'c', -5))).toBe('cab');
    expect(moveItem(l, 'b', 1)).toBe(l);
    expect(moveItem(l, 'x', 0)).toBe(l);
  });
});

describe('renumber', () => {
  it('očísluje 1, 2, 3… a vrátí jen změněné', () => {
    // projekty založené v různých časech (order = Date.now())
    const l = list([1797000000000, 1797000000500, 1797000000900]);
    expect(renumber(moveItem(l, 'c', 0))).toEqual([
      { id: 'c', order: 1 },
      { id: 'a', order: 2 },
      { id: 'b', order: 3 },
    ]);
    const done = list([1, 2, 3]);
    expect(renumber(moveItem(done, 'c', 1))).toEqual([
      { id: 'c', order: 2 },
      { id: 'b', order: 3 },
    ]);
    expect(renumber(done)).toEqual([]);
  });

  it('nová položka (order = Date.now()) zůstane po přečíslování na konci', () => {
    const l = renumber(list([5, 9])).map((x) => x.order);
    expect(Math.max(...l)).toBeLessThan(Date.now());
  });
});
