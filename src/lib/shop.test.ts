import { describe, expect, it } from 'vitest';
import { mergeData, type SyncData } from './merge';
import { sortItems, splitShopText, takeShopProject } from './shop';
import type { ShopItem } from './types';

describe('takeShopProject', () => {
  it('vyjme #Projekt a zbytek nechá na položky', () => {
    const r = takeShopProject('barva a štětce #Rekonstrukce');
    expect(r).toEqual({ text: 'barva a štětce', project: 'Rekonstrukce' });
    expect(splitShopText(r.text).map((d) => d.title)).toEqual(['Barva', 'Štětce']);
  });

  it('projekt může být kdekoli, podtržítko je mezera a platí první', () => {
    expect(takeShopProject('#Chata_u_lesa hřebíky, #Jiný šrouby')).toEqual({ text: 'hřebíky, šrouby', project: 'Chata u lesa' });
  });

  it('bez projektu vrátí text beze změny, # uvnitř slova ani v odkazu není projekt', () => {
    expect(takeShopProject('mléko a chleba')).toEqual({ text: 'mléko a chleba', project: undefined });
    expect(takeShopProject('C# kniha https://example.com/a#b').project).toBeUndefined();
  });
});

describe('splitShopText', () => {
  it('jedna položka', () => {
    expect(splitShopText('mléko')).toEqual([{ title: 'Mléko', links: [] }]);
  });

  it('diktát se spojkou „a“ dá více položek', () => {
    expect(splitShopText('mléko a chleba a máslo').map((d) => d.title)).toEqual(['Mléko', 'Chleba', 'Máslo']);
  });

  it('čárky, středníky a nové řádky', () => {
    expect(splitShopText('šrouby 4x40, hmoždinky; silikon\nlepidlo').map((d) => d.title)).toEqual([
      'Šrouby 4x40',
      'Hmoždinky',
      'Silikon',
      'Lepidlo',
    ]);
  });

  it('„a“ uvnitř slova nedělí', () => {
    expect(splitShopText('banány, salát').map((d) => d.title)).toEqual(['Banány', 'Salát']);
  });

  it('odkaz patří k položce', () => {
    expect(splitShopText('vrtačka https://hornbach.cz/p/123, pilka')).toEqual([
      { title: 'Vrtačka', links: [{ url: 'https://hornbach.cz/p/123' }] },
      { title: 'Pilka', links: [] },
    ]);
  });

  it('samotný odkaz dostane název podle webu', () => {
    expect(splitShopText('www.kaufland.cz/akce')).toEqual([{ title: 'Kaufland.cz', links: [{ url: 'https://www.kaufland.cz/akce' }] }]);
  });

  it('prázdné části se zahodí', () => {
    expect(splitShopText(' , ;  ')).toEqual([]);
  });
});

const item = (p: Partial<ShopItem>): ShopItem => ({
  id: 'x',
  storeId: 's',
  title: 't',
  notes: '',
  links: [],
  photoIds: [],
  done: false,
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  ...p,
});

describe('sortItems', () => {
  it('nekoupené napřed podle pořadí, koupené naposledy koupené nahoře', () => {
    const list = [
      item({ id: 'a', done: true, doneAt: 1 }),
      item({ id: 'b', order: 2 }),
      item({ id: 'c', done: true, doneAt: 5 }),
      item({ id: 'd', order: 1 }),
    ];
    expect(list.sort(sortItems).map((i) => i.id)).toEqual(['d', 'b', 'c', 'a']);
  });
});

describe('synchronizace nákupního seznamu', () => {
  const base: SyncData = { version: 1, tasks: [], projects: [], photos: [] };

  it('sloučí obchody i položky (novější vyhrává)', () => {
    const local: SyncData = {
      ...base,
      shopStores: [{ id: 's1', name: 'Kaufland', color: '#f00', order: 1, updatedAt: 10 }],
      shopItems: [item({ id: 'i1', title: 'Mléko', updatedAt: 5 })],
    };
    const remote: SyncData = {
      ...base,
      shopStores: [{ id: 's2', name: 'Hornbach', color: '#0f0', order: 2, updatedAt: 3 }],
      shopItems: [item({ id: 'i1', title: 'Mléko polotučné', updatedAt: 8 })],
    };
    const m = mergeData(local, remote);
    expect(m.shopStores!.map((s) => s.name).sort()).toEqual(['Hornbach', 'Kaufland']);
    expect(m.shopItems![0].title).toBe('Mléko polotučné');
  });

  it('starší data bez nákupního seznamu nic nesmažou', () => {
    const local: SyncData = { ...base, shopItems: [item({ id: 'i1', updatedAt: 5 })] };
    const m = mergeData(local, { ...base });
    expect(m.shopItems).toHaveLength(1);
  });
});
