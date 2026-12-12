import { describe, expect, it } from 'vitest';
import { parseQuickAdd, splitUtterance } from './parse';

// pátek 11. 12. 2026, 10:00
const NOW = new Date(2026, 11, 11, 10, 0);
const p = (s: string) => parseQuickAdd(s, NOW);

describe('parseQuickAdd – datum', () => {
  it('zítra', () => {
    const r = p('Zavolat mámě zítra');
    expect(r.title).toBe('Zavolat mámě');
    expect(r.dueDate).toBe('2026-12-12');
    expect(r.dueTime).toBeUndefined();
  });
  it('bez diakritiky', () => {
    expect(p('koupit mleko zitra').dueDate).toBe('2026-12-12');
  });
  it('pozítří', () => {
    expect(p('pozítří odevzdat zprávu').dueDate).toBe('2026-12-13');
  });
  it('v pondělí', () => {
    const r = p('Porada v pondělí');
    expect(r.dueDate).toBe('2026-12-14');
    expect(r.title).toBe('Porada');
  });
  it('„v pátek“ řečeno v pátek = za týden', () => {
    expect(p('úklid v pátek').dueDate).toBe('2026-12-18');
  });
  it('do středy', () => {
    const r = p('Poslat fakturu do středy');
    expect(r.dueDate).toBe('2026-12-16');
    expect(r.title).toBe('Poslat fakturu');
  });
  it('příští úterý', () => {
    expect(p('servis auta příští úterý').dueDate).toBe('2026-12-15');
  });
  it('15. prosince', () => {
    expect(p('Vánoční nákup 20. prosince').dueDate).toBe('2026-12-20');
  });
  it('15. 1. → příští rok', () => {
    expect(p('STK 15. 1.').dueDate).toBe('2027-01-15');
  });
  it('datum s rokem', () => {
    expect(p('pas 3.4.2027').dueDate).toBe('2027-04-03');
  });
  it('za 3 dny / za týden', () => {
    expect(p('vrátit knihu za 3 dny').dueDate).toBe('2026-12-14');
    expect(p('vrátit knihu za týden').dueDate).toBe('2026-12-18');
    expect(p('kontrola za dva týdny').dueDate).toBe('2026-12-25');
  });
});

describe('parseQuickAdd – čas', () => {
  it('zítra v 15:30', () => {
    const r = p('Schůzka zítra v 15:30');
    expect(r.dueDate).toBe('2026-12-12');
    expect(r.dueTime).toBe('15:30');
    expect(r.title).toBe('Schůzka');
  });
  it('ve 3 = 15:00', () => {
    expect(p('zubař v pondělí ve 3').dueTime).toBe('15:00');
  });
  it('v 9 = 9:00', () => {
    expect(p('běhání zítra v 9').dueTime).toBe('09:00');
  });
  it('ráno v 7', () => {
    expect(p('vlak zítra ráno v 6').dueTime).toBe('06:00');
  });
  it('večer', () => {
    const r = p('zavolat Petrovi večer');
    expect(r.dueTime).toBe('19:00');
    expect(r.dueDate).toBe('2026-12-11');
    expect(r.title).toBe('Zavolat Petrovi');
  });
  it('čas, který dnes už byl → zítra', () => {
    expect(p('kafe v 8').dueDate).toBe('2026-12-12');
  });
  it('o půl 3', () => {
    expect(p('vyzvednout děti o půl 3').dueTime).toBe('14:30');
  });
  it('v 15.30', () => {
    expect(p('hovor v 15.30').dueTime).toBe('15:30');
  });
  it('délka', () => {
    expect(p('trénink zítra v 18 na 90 minut').durationMin).toBe(90);
    expect(p('porada v pondělí v 10 na hodinu').durationMin).toBe(60);
    expect(p('úklid na 2 h').durationMin).toBe(120);
    const r = p('uklidit garáž zítra 90 min');
    expect(r.durationMin).toBe(90);
    expect(r.title).toBe('Uklidit garáž');
    expect(p('zavolat za 10 minut').durationMin).toBeUndefined();
  });
  it('číslo bez předložky zůstane v názvu', () => {
    const r = p('koupit 3 rohlíky');
    expect(r.title).toBe('Koupit 3 rohlíky');
    expect(r.dueTime).toBeUndefined();
  });
  it('„v 5 lidech“ není čas a „večeře“ není večer', () => {
    const r = p('večeře v 5 lidech');
    expect(r.dueTime).toBeUndefined();
    expect(r.title).toBe('Večeře v 5 lidech');
  });
});

describe('parseQuickAdd – opakování', () => {
  it('každý den', () => {
    const r = p('vitamíny každý den v 8');
    expect(r.recurrence).toEqual({ freq: 'day', interval: 1 });
    expect(r.title).toBe('Vitamíny');
  });
  it('každé pondělí a středu', () => {
    const r = p('Posilovna každé pondělí a středu v 18');
    expect(r.recurrence).toEqual({ freq: 'week', interval: 1, weekdays: [0, 2] });
    expect(r.dueDate).toBe('2026-12-14');
    expect(r.title).toBe('Posilovna');
  });
  it('každý pracovní den', () => {
    expect(p('stand-up každý pracovní den v 9').recurrence?.weekdays).toEqual([0, 1, 2, 3, 4]);
  });
  it('každé 2 týdny', () => {
    expect(p('vynést tříděný odpad každé 2 týdny').recurrence).toEqual({ freq: 'week', interval: 2 });
  });
  it('každý 15.', () => {
    const r = p('zaplatit nájem každý 15.');
    expect(r.recurrence).toEqual({ freq: 'month', interval: 1 });
    expect(r.dueDate).toBe('2026-12-15');
    expect(r.title).toBe('Zaplatit nájem');
  });
  it('měsíčně', () => {
    expect(p('záloha fotek měsíčně').recurrence?.freq).toBe('month');
  });
});

describe('parseQuickAdd – projekt, štítky, priorita, odkaz', () => {
  it('všechno dohromady', () => {
    const r = p('Objednat dárek #Vánoce @nákup !1 https://www.alza.cz/neco zítra');
    expect(r.title).toBe('Objednat dárek');
    expect(r.project).toBe('Vánoce');
    expect(r.labels).toEqual(['nákup']);
    expect(r.priority).toBe(1);
    expect(r.links).toEqual(['https://www.alza.cz/neco']);
    expect(r.dueDate).toBe('2026-12-12');
  });
  it('důležité', () => {
    expect(p('důležité zaplatit daně').priority).toBe(1);
  });
});

describe('splitUtterance', () => {
  it('rozdělí podle „a potom“', () => {
    expect(splitUtterance('koupit mléko zítra a potom zavolat do servisu v pondělí')).toEqual([
      'koupit mléko zítra',
      'zavolat do servisu v pondělí',
    ]);
  });
  it('rozdělí podle tečky, ale ne v datu', () => {
    expect(splitUtterance('Zubař 15. 12. v 10. Koupit dárek pro Janu.')).toEqual([
      'Zubař 15. 12. v 10',
      'Koupit dárek pro Janu',
    ]);
  });
  it('jeden úkol zůstane jeden', () => {
    expect(splitUtterance('zaplatit nájem každý 15.')).toEqual(['zaplatit nájem každý 15.']);
  });
});
