/**
 * Rozpoznávání češtiny pro rychlé zadání úkolu.
 *
 *   „Zubař v pátek ve 3 na hodinu #Zdraví !1“
 *   → název „Zubař“, pátek 15:00, 60 min, projekt Zdraví, priorita 1
 *
 * Hledá se v kopii textu bez diakritiky a malými písmeny (stejná délka jako originál),
 * rozpoznané úseky se z názvu vyjmou.
 */
import { addDays, addMonths, fromISODate, todayISO, toISODate, weekdayMon0 } from './dates';
import type { HHMM, ISODate, Priority, Recurrence } from './types';

export interface ParsedToken {
  kind: 'date' | 'time' | 'duration' | 'priority' | 'project' | 'label' | 'recurrence' | 'link';
  text: string;
}

export interface ParsedTask {
  title: string;
  dueDate?: ISODate;
  dueTime?: HHMM;
  durationMin?: number;
  priority?: Priority;
  project?: string;
  labels: string[];
  recurrence?: Recurrence;
  links: string[];
  tokens: ParsedToken[];
  /** Poznámka (vyplňuje jen asistent, např. částka ze složenky). */
  notes?: string;
}

const B = '(?<![a-z0-9])';
const E = '(?![a-z0-9])';

// Dny v týdnu ve všech běžných pádech (bez diakritiky).
const WD_FORMS: string[][] = [
  ['pondeli', 'pondelek', 'pondelka'],
  ['utery', 'uterek', 'uterka'],
  ['streda', 'stredu', 'stredy'],
  ['ctvrtek', 'ctvrtka'],
  ['patek', 'patku'],
  ['sobota', 'sobotu', 'soboty'],
  ['nedele', 'nedeli'],
];
const WD_ALL = WD_FORMS.flat().sort((a, b) => b.length - a.length).join('|');
function weekdayIndex(word: string): number {
  return WD_FORMS.findIndex((forms) => forms.includes(word));
}

const MONTH_FORMS: string[][] = [
  ['ledna', 'leden'], ['unora', 'unor'], ['brezna', 'brezen'], ['dubna', 'duben'],
  ['kvetna', 'kveten'], ['cervna', 'cerven'], ['cervence', 'cervenec'], ['srpna', 'srpen'],
  ['zari'], ['rijna', 'rijen'], ['listopadu', 'listopad'], ['prosince', 'prosinec'],
];
const MONTH_ALL = MONTH_FORMS.flat().sort((a, b) => b.length - a.length).join('|');
function monthIndex(word: string): number {
  return MONTH_FORMS.findIndex((forms) => forms.includes(word));
}

const NUM_WORDS: Record<string, number> = {
  jeden: 1, jednu: 1, jedna: 1, jedno: 1, dva: 2, dve: 2, tri: 3, ctyri: 4, pet: 5, sest: 6,
  sedm: 7, osm: 8, devet: 9, deset: 10, dvacet: 20, tricet: 30, ctyricet: 40, padesat: 50,
};
const NUM = `(\\d+|${Object.keys(NUM_WORDS).sort((a, b) => b.length - a.length).join('|')})`;
function num(s: string | undefined, fallback = 1): number {
  if (!s) return fallback;
  return /^\d+$/.test(s) ? Number(s) : NUM_WORDS[s] ?? fallback;
}

/** Odstraní diakritiku a převede na malá písmena se zachováním délky řetězce. */
export function foldSameLength(s: string): string {
  let out = '';
  for (const c of s.split('')) {
    const f = c.normalize('NFD').charAt(0).toLowerCase();
    out += f.length === 1 ? f : c;
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Nejbližší daný den v týdnu po dnešku (dnešek se nepočítá). */
function nextWeekday(today: ISODate, wd: number, includeToday = false): ISODate {
  const cur = weekdayMon0(today);
  let diff = (wd - cur + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  return addDays(today, diff);
}

export function parseQuickAdd(input: string, now = new Date()): ParsedTask {
  const today = todayISO(now);
  let orig = input;
  let norm = foldSameLength(input);
  const tokens: ParsedToken[] = [];
  const res: ParsedTask = { title: '', labels: [], links: [], tokens };

  let partOfDay: 'rano' | 'dopoledne' | 'poledne' | 'odpoledne' | 'vecer' | undefined;
  let hour: number | undefined;
  let minute = 0;
  let explicitPm = false;

  /** Najde všechny výskyty a zavolá handler; při `true` úsek z textu vyjme. */
  function take(re: RegExp, kind: ParsedToken['kind'] | null, fn: (m: RegExpExecArray, o: string) => boolean | void, onOriginal = false) {
    const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
    const rx = new RegExp(re.source, flags);
    const hay = onOriginal ? orig : norm;
    const matches = [...hay.matchAll(rx)];
    for (const m of matches) {
      if (m.index === undefined) continue;
      const start = m.index;
      const end = start + m[0].length;
      const o = orig.slice(start, end);
      if (!o.trim() || /^\s+$/.test(norm.slice(start, end))) continue;
      if (fn(m as RegExpExecArray, o) === false) continue;
      if (kind) tokens.push({ kind, text: o.trim() });
      const blank = ' '.repeat(end - start);
      orig = orig.slice(0, start) + blank + orig.slice(end);
      norm = norm.slice(0, start) + blank + norm.slice(end);
    }
  }

  // Odkazy
  take(/(https?:\/\/|www\.)[^\s]+/i, 'link', (_m, o) => {
    const url = o.trim().replace(/[),.;]+$/, '');
    res.links.push(url.startsWith('www.') ? 'https://' + url : url);
  }, true);

  // Projekt a štítky
  take(/(^|\s)#([^\s#@]+)/, 'project', (m) => {
    res.project = m[2].replace(/_/g, ' ');
  }, true);
  take(/(^|\s)@([^\s#@]+)/, 'label', (m) => {
    res.labels.push(m[2].replace(/_/g, ' '));
  }, true);

  // Priorita
  take(new RegExp(`(?<![a-z0-9])(?:!|p)([1-3])${E}`), 'priority', (m) => {
    res.priority = Number(m[1]) as Priority;
  });
  take(new RegExp(`${B}(urgentni|urgentne|dulezite|dulezity|dulezita)${E}`), 'priority', () => {
    res.priority = res.priority ?? 1;
  });

  // ---------- Opakování ----------
  const KAZD = '(?:kazdy|kazde|kazdou|kazdych|kazdeho)';
  take(new RegExp(`${B}${KAZD}\\s+(?:pracovni|vsedni)\\s+den${E}`), 'recurrence', () => {
    res.recurrence = { freq: 'week', interval: 1, weekdays: [0, 1, 2, 3, 4] };
  });
  take(new RegExp(`${B}(?:o\\s+)?vikendech${E}|${B}${KAZD}\\s+vikend${E}`), 'recurrence', () => {
    res.recurrence = { freq: 'week', interval: 1, weekdays: [5, 6] };
  });
  take(new RegExp(`${B}${KAZD}\\s+((?:${WD_ALL})(?:\\s*(?:,|a|i)\\s*(?:${WD_ALL}))*)${E}`), 'recurrence', (m) => {
    const days = [...m[1].matchAll(new RegExp(WD_ALL, 'g'))].map((x) => weekdayIndex(x[0]));
    res.recurrence = { freq: 'week', interval: 1, weekdays: [...new Set(days)].sort() };
  });
  take(new RegExp(`${B}${KAZD}\\s+${NUM}\\.?\\s*(den|dny|dni|dnu|tyden|tydny|tydnu|tydnech|mesic|mesice|mesicu|rok|roky|let)${E}`), 'recurrence', (m) => {
    const n = num(m[1]);
    const unit = m[2];
    const freq = unit.startsWith('d') ? 'day' : unit.startsWith('t') ? 'week' : unit.startsWith('m') ? 'month' : 'year';
    res.recurrence = { freq, interval: n };
  });
  take(new RegExp(`${B}${KAZD}\\s+(den|tyden|mesic|rok)${E}`), 'recurrence', (m) => {
    const u = m[1];
    res.recurrence = { freq: u === 'den' ? 'day' : u === 'tyden' ? 'week' : u === 'mesic' ? 'month' : 'year', interval: 1 };
  });
  take(new RegExp(`${B}(denne|tydne|mesicne|rocne)${E}`), 'recurrence', (m) => {
    const u = m[1];
    res.recurrence = { freq: u === 'denne' ? 'day' : u === 'tydne' ? 'week' : u === 'mesicne' ? 'month' : 'year', interval: 1 };
  });
  // „každý 15.“ = měsíčně, 15. den v měsíci
  take(new RegExp(`${B}${KAZD}\\s+(\\d{1,2})\\.(?!\\s*\\d)(?:\\s*(?:den\\s+)?v\\s+mesici)?`), 'recurrence', (m) => {
    const day = Number(m[1]);
    if (day < 1 || day > 31) return false;
    res.recurrence = { freq: 'month', interval: 1 };
    let d = fromISODate(today);
    const candidate = new Date(d.getFullYear(), d.getMonth(), Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    let iso = toISODate(candidate);
    if (iso < today) iso = addMonths(iso, 1, day);
    res.dueDate = iso;
  });
  take(new RegExp(`${B}od\\s+splneni${E}`), null, () => {
    if (!res.recurrence) return false;
    res.recurrence.fromCompletion = true;
  });

  // ---------- Délka ----------
  take(new RegExp(`${B}na\\s+(\\d+(?:[.,]\\d+)?)\\s*(min|minut|minuty|minutu|h|hod|hodin|hodiny|hodinu)${E}`), 'duration', (m) => {
    const v = Number(m[1].replace(',', '.'));
    res.durationMin = Math.round(m[2].startsWith('m') ? v : v * 60);
  });
  take(new RegExp(`${B}na\\s+(pul\\s+hodiny|hodinu|hodinku|ctvrt\\s+hodiny|dve\\s+hodiny|hodinu\\s+a\\s+pul)${E}`), 'duration', (m) => {
    const map: Record<string, number> = { 'pul hodiny': 30, hodinu: 60, hodinku: 60, 'ctvrt hodiny': 15, 'dve hodiny': 120, 'hodinu a pul': 90 };
    res.durationMin = map[m[1].replace(/\s+/g, ' ')];
  });
  // i bez „na“: „90 min“, „45 minut“ (ne však „za 10 minut“)
  if (res.durationMin === undefined)
    take(new RegExp(`(?<!za\\s)${B}(\\d{1,3})\\s*(min|minut|minuty)${E}`), 'duration', (m) => {
      res.durationMin = Number(m[1]);
    });

  // ---------- Čas ----------
  take(new RegExp(`${B}(?:v\\s+|ve\\s+)?(poledne)${E}`), 'time', () => {
    hour = 12; minute = 0; partOfDay = 'poledne';
  });
  take(new RegExp(`${B}(?:o\\s+)?pul\\s+(\\d{1,2})${E}`), 'time', (m) => {
    const h = Number(m[1]);
    if (h < 1 || h > 24) return false;
    hour = h - 1; minute = 30;
  });
  take(new RegExp(`${B}(?:v|ve|od|kolem|cca|okolo)\\s+(\\d{1,2})(?:[:.](\\d{2}))?(?!\\s*(?:\\.\\s*(?:\\d|${MONTH_ALL})|min|minut|den|dny|dni|dnu|tyd|mes|let|rok|kc|ks|%|x|krat|lid|osob))\\s*(?:h|hod|hodin|hodiny)?${E}`), 'time', (m) => {
    const h = Number(m[1]);
    const mm = m[2] ? Number(m[2]) : 0;
    if (h > 23 || mm > 59) return false;
    hour = h; minute = mm; explicitPm = h >= 13;
  });
  take(/(?<![\d.])(\d{1,2}):(\d{2})(?![\d])/, 'time', (m) => {
    const h = Number(m[1]);
    const mm = Number(m[2]);
    if (h > 23 || mm > 59) return false;
    hour = h; minute = mm; explicitPm = h >= 13;
  });
  take(new RegExp(`${B}(rano|dopoledne|odpoledne|vecer|vecír)${E}`), 'time', (m) => {
    partOfDay = m[1].startsWith('vec') ? 'vecer' : (m[1] as typeof partOfDay);
  });

  // ---------- Datum ----------
  const setDate = (d: ISODate) => {
    if (!res.dueDate) res.dueDate = d;
  };
  take(new RegExp(`${B}(?:na\\s+|do\\s+)?(dnes|dneska|dnesek|dnesni)${E}`), 'date', () => setDate(today));
  take(new RegExp(`${B}(?:na\\s+|do\\s+)?(pozitri)${E}`), 'date', () => setDate(addDays(today, 2)));
  take(new RegExp(`${B}(?:na\\s+|do\\s+)?(zitra|zitrek|zitrka|zitrejsi)${E}`), 'date', () => setDate(addDays(today, 1)));
  take(new RegExp(`${B}(?:pristi|v\\s+pristim)\\s+(tyden|tydnu)${E}`), 'date', () => setDate(nextWeekday(today, 0)));
  take(new RegExp(`${B}(?:pristi|v\\s+pristim)\\s+(mesic|mesici)${E}`), 'date', () => {
    const d = fromISODate(today);
    setDate(toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 1)));
  });
  take(new RegExp(`${B}(?:o\\s+)?(vikend|vikendu)${E}`), 'date', () => setDate(nextWeekday(today, 5, true)));
  take(new RegExp(`${B}za\\s+(?:${NUM}\\s+)?(den|dny|dni|dnu|tyden|tydny|tydnu|tydnech|mesic|mesice|mesicu|rok|roky|let)${E}`), 'date', (m) => {
    const n = num(m[1]);
    const u = m[2];
    if (u.startsWith('d')) setDate(addDays(today, n));
    else if (u.startsWith('t')) setDate(addDays(today, 7 * n));
    else if (u.startsWith('m')) setDate(addMonths(today, n));
    else setDate(addMonths(today, 12 * n));
  });
  take(new RegExp(`${B}(?:(v|ve|na|do|pristi|tuto|tento|toto)\\s+)?(?:(pristi)\\s+)?(${WD_ALL})${E}`), 'date', (m) => {
    const wd = weekdayIndex(m[3]);
    const next = m[1] === 'pristi' || m[2] === 'pristi';
    let d = nextWeekday(today, wd);
    if (next) {
      // „příští pátek“ = pátek v příštím kalendářním týdnu
      const nextMonday = nextWeekday(today, 0);
      d = addDays(nextMonday, wd);
    }
    setDate(d);
  });
  // 15. prosince [2026]
  take(new RegExp(`${B}(?:(?:do|na|od)\\s+)?(\\d{1,2})\\.?\\s*(${MONTH_ALL})(?:\\s+(\\d{4}))?${E}`), 'date', (m) => {
    const day = Number(m[1]);
    const month = monthIndex(m[2]);
    return applyDayMonth(day, month, m[3]);
  });
  // 15. 12. [2026]
  take(/(?<![\d.:])(?:(?:do|na|od)\s+)?(\d{1,2})\.\s?(\d{1,2})(?:\.(?:\s?(\d{4}))?|(?=\s|$))/, 'date', (m) => {
    return applyDayMonth(Number(m[1]), Number(m[2]) - 1, m[3]);
  });

  function applyDayMonth(day: number, month: number, year?: string): boolean {
    if (month < 0 || month > 11 || day < 1 || day > 31) return false;
    const t = fromISODate(today);
    let y = year ? Number(year) : t.getFullYear();
    let d = new Date(y, month, day);
    if (d.getMonth() !== month) return false;
    if (!year && toISODate(d) < today) d = new Date(++y, month, day);
    setDate(toISODate(d));
    return true;
  }

  // ---------- Složení času ----------
  if (hour === undefined && partOfDay) {
    hour = { rano: 8, dopoledne: 10, poledne: 12, odpoledne: 15, vecer: 19 }[partOfDay];
    minute = 0;
  } else if (hour !== undefined && !explicitPm) {
    if ((partOfDay === 'odpoledne' || partOfDay === 'vecer') && hour < 12) hour += 12;
    else if (!partOfDay && hour >= 1 && hour <= 6) hour += 12; // „ve 3“ = 15:00
  }
  if (hour !== undefined) res.dueTime = `${pad(hour)}:${pad(minute)}`;
  const nowHHMM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  // Dnešek se počítá, jen pokud čas ještě nenastal.
  const todayStillOk = !res.dueTime || res.dueTime > nowHHMM;

  // Opakování bez data: první vhodný den od dneška
  if (res.recurrence && !res.dueDate) {
    const days = res.recurrence.weekdays;
    if (res.recurrence.freq === 'week' && days?.length) {
      const candidates = days.map((wd) => nextWeekday(today, wd, todayStillOk)).sort();
      res.dueDate = candidates[0];
    } else {
      res.dueDate = todayStillOk ? today : addDays(today, 1);
    }
  }
  if (res.dueTime && !res.dueDate) res.dueDate = todayStillOk ? today : addDays(today, 1);

  res.title = cleanTitle(orig);
  return res;
}

const DANGLING = new Set(['v', 've', 'do', 'na', 'od', 'o', 'a', 'i', 'k', 'ke', 'za', 'kolem', 'cca', 'okolo', 'pristi', 'tuto', 'tento']);

function cleanTitle(s: string): string {
  let words = s.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  while (words.length && DANGLING.has(foldSameLength(words[words.length - 1]).replace(/[,.;:]+$/, ''))) words.pop();
  let t = words.join(' ').replace(/\s+([,.;:!?])/g, '$1').replace(/^[,.;:\-–\s]+|[,;:\-–\s]+$/g, '');
  if (t) t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

/**
 * Rozdělí nadiktovaný text na samostatné úkoly.
 * Oddělovače: nový řádek, středník, „a potom“, „pak“, „další úkol“, tečka před velkým písmenem…
 */
export function splitUtterance(text: string): string[] {
  const norm = foldSameLength(text);
  const rx = /\s*(?:[;\n]+|\.\s+(?=\S)|\s(?:a\s+potom|a\s+pak|a\s+jeste|a\s+taky|a\s+take|potom|pak|dale|dalsi\s+ukol|novy\s+ukol)\s)\s*/g;
  const parts: string[] = [];
  let last = 0;
  for (const m of norm.matchAll(rx)) {
    const end = m.index! + m[0].length;
    // Tečka dělí jen tehdy, když po ní začíná nová věta velkým písmenem (ne „15. 12.“).
    if (/^\s*\.\s+$/.test(m[0]) && !/\p{Lu}/u.test(text.charAt(end))) continue;
    parts.push(text.slice(last, m.index));
    last = end;
  }
  parts.push(text.slice(last));
  return parts.map((p) => p.trim().replace(/(?<!\d)\.+$/, '')).filter((p) => p.length > 1);
}
