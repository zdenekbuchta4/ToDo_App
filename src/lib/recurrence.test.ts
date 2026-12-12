import { describe, expect, it } from 'vitest';
import { nextOccurrence, describeRecurrence } from './recurrence';

describe('nextOccurrence', () => {
  it('denně posune na zítřek', () => {
    expect(nextOccurrence({ freq: 'day', interval: 1 }, '2026-12-11', '2026-12-11')).toBe('2026-12-12');
  });
  it('zpožděný denní úkol přeskočí zmeškané dny', () => {
    expect(nextOccurrence({ freq: 'day', interval: 1 }, '2026-12-05', '2026-12-11')).toBe('2026-12-12');
  });
  it('každé pondělí a středu', () => {
    // 2026-12-14 je pondělí
    const r = { freq: 'week' as const, interval: 1, weekdays: [0, 2] };
    expect(nextOccurrence(r, '2026-12-14', '2026-12-14')).toBe('2026-12-16');
    expect(nextOccurrence(r, '2026-12-16', '2026-12-16')).toBe('2026-12-21');
  });
  it('pracovní dny přes víkend', () => {
    const r = { freq: 'week' as const, interval: 1, weekdays: [0, 1, 2, 3, 4] };
    expect(nextOccurrence(r, '2026-12-11', '2026-12-11')).toBe('2026-12-14'); // pátek → pondělí
  });
  it('měsíčně drží den v měsíci i přes únor', () => {
    const r = { freq: 'month' as const, interval: 1 };
    expect(nextOccurrence(r, '2027-01-31', '2027-01-31')).toBe('2027-02-28');
  });
  it('od splnění', () => {
    const r = { freq: 'day' as const, interval: 3, fromCompletion: true };
    expect(nextOccurrence(r, '2026-12-01', '2026-12-11')).toBe('2026-12-14');
  });
  it('popis', () => {
    expect(describeRecurrence({ freq: 'week', interval: 1, weekdays: [0, 1, 2, 3, 4] })).toBe('každý pracovní den');
  });
});
