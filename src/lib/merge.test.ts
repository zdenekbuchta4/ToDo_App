import { describe, expect, it } from 'vitest';
import { changedAgainst, fingerprint, mergeById, mergeData, mergeShared } from './merge';

describe('mergeShared (společné nastavení kalendáře)', () => {
  const a = { writeCalendarId: 'primary', syncDateOnly: false, updatedAt: 0 };
  const b = { writeCalendarId: 'rodina@group', syncDateOnly: true, updatedAt: 5 };
  it('vyhrává novější změna, při shodě Disk', () => {
    expect(mergeShared(a, b)).toBe(b);
    expect(mergeShared(b, a)).toBe(b);
    expect(mergeShared({ ...a, updatedAt: 5 }, b)).toBe(b);
    expect(mergeShared(a, undefined)).toBe(a);
  });
  it('změna nastavení změní otisk, takže se data nahrají', () => {
    const d = { version: 1 as const, tasks: [], projects: [], photos: [] };
    expect(fingerprint({ ...d, shared: a })).not.toBe(fingerprint({ ...d, shared: b }));
    expect(mergeData({ ...d, shared: a }, { ...d, shared: b }).shared).toBe(b);
  });
});

const rec = (id: string, updatedAt: number, extra: Record<string, unknown> = {}): any => ({ id, updatedAt, ...extra });

describe('mergeById', () => {
  it('novější verze vyhrává z obou stran', () => {
    const local = [rec('a', 10, { v: 'L' }), rec('b', 5, { v: 'L' })];
    const remote = [rec('a', 8, { v: 'R' }), rec('b', 7, { v: 'R' }), rec('c', 1, { v: 'R' })];
    const m = mergeById(local, remote, 100);
    expect(m.find((x) => x.id === 'a')!.v).toBe('L');
    expect(m.find((x) => x.id === 'b')!.v).toBe('R');
    expect(m.find((x) => x.id === 'c')).toBeTruthy();
  });
  it('smazání se přenese a staré smazané záznamy zmizí', () => {
    const now = 100 * 86400_000;
    const m = mergeById([rec('a', now - 1000, { deleted: true }), rec('old', 1, { deleted: true })], [rec('a', 5)], now);
    expect(m.find((x) => x.id === 'a')!.deleted).toBe(true);
    expect(m.find((x) => x.id === 'old')).toBeUndefined();
  });
});

describe('mergeData + changedAgainst', () => {
  it('vrátí jen záznamy, které je potřeba zapsat lokálně', () => {
    const local = { version: 1 as const, tasks: [rec('a', 10)] as any, projects: [], photos: [] };
    const remote = { version: 1 as const, tasks: [rec('a', 9), rec('b', 3)] as any, projects: [], photos: [] };
    const merged = mergeData(local, remote, 1000);
    expect(changedAgainst(merged.tasks, local.tasks).map((x: any) => x.id)).toEqual(['b']);
    expect(fingerprint(merged)).not.toBe(fingerprint(remote));
  });
});
