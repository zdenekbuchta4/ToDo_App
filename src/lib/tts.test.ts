import { describe, expect, it } from 'vitest';
import { speakable, splitSentences } from './tts';
import { HELP } from './help';
import { parseQuickAdd } from './parse';
import { UPCOMING_RANGES } from './settings';

describe('speakable', () => {
  it('odstraní emoji a uvozovky', () => {
    expect(speakable('🛒 Nákupní seznam „Kaufland“ ✨')).toBe('Nákupní seznam Kaufland');
  });
  it('šipku nahradí pauzou', () => {
    expect(speakable('Nastavení → Google')).toBe('Nastavení , Google');
  });
});

describe('splitSentences', () => {
  it('dělí na věty', () => {
    expect(splitSentences('První věta. Druhá věta! Třetí?')).toEqual(['První věta.', 'Druhá věta!', 'Třetí?']);
  });
  it('dlouhou větu rozdělí po čárkách a žádný úsek není delší než limit', () => {
    const long = Array.from({ length: 30 }, (_, i) => `část číslo ${i}`).join(', ') + '.';
    const parts = splitSentences(long, 80);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 80)).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(long);
  });
});

describe('obsah nápovědy', () => {
  it('kapitoly mají jedinečné id, nadpis a text k přečtení', () => {
    const ids = HELP.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of HELP) {
      expect(s.title.length).toBeGreaterThan(2);
      expect(s.blocks.length).toBeGreaterThan(0);
    }
  });
  it('příklady zadání v návodu aplikace opravdu rozpozná', () => {
    const block = HELP.find((s) => s.id === 'pridani')!.blocks.find((b) => 'examples' in b) as { examples: { say: string }[] };
    const p = block.examples.map((e) => parseQuickAdd(e.say));
    expect(p[0]).toMatchObject({ title: 'Zubař', dueTime: '09:00', project: 'Zdraví' });
    expect(p[1]).toMatchObject({ priority: 1 });
    expect(p[1].dueDate).toBeTruthy();
    expect(p[2]).toMatchObject({ durationMin: 120 });
    expect(p[3].recurrence).toMatchObject({ freq: 'month' });
    expect(p[4].recurrence).toMatchObject({ freq: 'week', weekdays: [0, 3] });
    expect(p[4].dueTime).toBe('18:00');
    expect(p[5]).toMatchObject({ labels: ['nákup'] });
    expect(p[5].dueDate?.slice(5)).toBe('12-20');
  });

  it('popisuje nákupní seznam i hlasové ovládání', () => {
    const all = JSON.stringify(HELP);
    expect(all).toContain('Nákupní seznam');
    expect(all).toContain('hlasem');
  });

  it('nabízí v nápovědě stejná časová okna Nadcházejícího jako aplikace', () => {
    const all = JSON.stringify(HELP);
    expect(all).toContain(UPCOMING_RANGES.slice(0, -1).join(', ') + ' nebo ' + UPCOMING_RANGES.at(-1));
  });
});
