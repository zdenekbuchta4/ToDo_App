/**
 * Funkce s Claude. Používají se jen s API klíčem uživatele (Nastavení), klíč zůstává v zařízení.
 * Modul se načítá dynamicky (import()), aby SDK nezdržovalo start aplikace.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { todayISO, WEEKDAYS, weekdayMon0 } from './dates';
import type { ParsedTask } from './parse';
import { resize } from './photos';

const MODEL = 'claude-opus-5-5';
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

function client(apiKey: string) {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

function nowLine(now = new Date()): string {
  const today = todayISO(now);
  return `Dnes je ${WEEKDAYS[weekdayMon0(today)]} ${today}, ${now.toTimeString().slice(0, 5)}.`;
}

function checkStop(r: { stop_reason: string | null }) {
  if (r.stop_reason === 'refusal') throw new Error('Asistent požadavek odmítl zpracovat.');
}

// ---------------------------------------------------------------------------
// Text / fotka → úkoly
// ---------------------------------------------------------------------------

const TaskSchema = z.object({
  title: z.string(),
  dueDate: z.string().nullable(),
  dueTime: z.string().nullable(),
  durationMin: z.number().nullable(),
  priority: z.number().nullable(),
  project: z.string().nullable(),
  labels: z.array(z.string()),
  notes: z.string().nullable(),
  recurrence: z
    .object({
      freq: z.enum(['day', 'week', 'month', 'year']),
      interval: z.number(),
      weekdays: z.array(z.number()),
    })
    .nullable(),
  links: z.array(z.string()),
});
const ResultSchema = z.object({ tasks: z.array(TaskSchema) });

const TASK_RULES = `Pravidla:
- Každá samostatná věc k udělání = jeden úkol. Krátký, jasný název v češtině začínající velkým písmenem (bez data, času a výplňových slov).
- dueDate ve formátu YYYY-MM-DD, dueTime HH:MM (24h). Když termín není zřejmý, dej null. „Ve 3“ bez upřesnění znamená 15:00.
- durationMin jen když je délka zřejmá. priority 1 (nejvyšší) až 3, jinak null; „důležité/urgentní“ = 1.
- project jen když je výslovně uvedený projekt/oblast; labels obvykle prázdné.
- notes: užitečné podrobnosti (částka, číslo účtu, adresa, telefon…), jinak null.
- recurrence jen pro opakované úkoly; weekdays používá 0 = pondělí … 6 = neděle (prázdné pole, pokud se dny neuvádí).
- links: URL adresy uvedené v textu.
Nic si nevymýšlej.`;

type ParsedWithNotes = ParsedTask & { notes?: string };

function toParsed(out: z.infer<typeof ResultSchema>): ParsedWithNotes[] {
  return out.tasks
    .filter((t) => t.title.trim())
    .map((t) => ({
      title: t.title.trim(),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate ?? '') ? t.dueDate! : undefined,
      dueTime: /^\d{2}:\d{2}$/.test(t.dueTime ?? '') ? t.dueTime! : undefined,
      durationMin: t.durationMin && t.durationMin > 0 ? Math.round(t.durationMin) : undefined,
      priority: t.priority && t.priority >= 1 && t.priority <= 3 ? (t.priority as 1 | 2 | 3) : undefined,
      project: t.project?.trim() || undefined,
      labels: t.labels,
      notes: t.notes?.trim() || undefined,
      recurrence: t.recurrence
        ? {
            freq: t.recurrence.freq,
            interval: Math.max(1, Math.round(t.recurrence.interval)),
            ...(t.recurrence.weekdays.length ? { weekdays: t.recurrence.weekdays.filter((d) => d >= 0 && d <= 6) } : {}),
          }
        : undefined,
      links: t.links,
      tokens: [],
    }));
}

export async function aiParse(text: string, apiKey: string, now = new Date()): Promise<ParsedWithNotes[]> {
  const response = await client(apiKey).beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    ...FALLBACK,
    output_config: { effort: 'low', format: betaZodOutputFormat(ResultSchema) },
    system: `Jsi asistent českého ToDo listu. Z nadiktovaného nebo napsaného textu vytáhni jednotlivé úkoly.\n${TASK_RULES}`,
    messages: [{ role: 'user', content: `${nowLine(now)}\n\nText:\n${text}` }],
  });
  checkStop(response);
  if (!response.parsed_output) throw new Error('Asistent nevrátil platný výsledek.');
  return toParsed(response.parsed_output);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Úkol(y) z fotky – složenka, plakát, vizitka, lístek s poznámkou, tabule… */
export async function aiFromPhoto(photo: Blob, hint: string, apiKey: string, now = new Date()): Promise<ParsedWithNotes[]> {
  const small = await resize(photo, 1568, 0.85);
  const data = await blobToBase64(small.blob);
  const response = await client(apiKey).beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    ...FALLBACK,
    output_config: { effort: 'low', format: betaZodOutputFormat(ResultSchema) },
    system: `Jsi asistent českého ToDo listu. Z fotky (např. složenka, faktura, plakát akce, vizitka, ručně psaný seznam, tabule) vytvoř úkoly, které z ní pro uživatele plynou.
Například složenka → „Zaplatit …“ s termínem splatnosti a částkou/účtem v notes; plakát → „Jít na …“ s datem a časem; seznam → jednotlivé položky.
Pokud na fotce nic k udělání není, vrať prázdný seznam.\n${TASK_RULES}`,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
          { type: 'text', text: `${nowLine(now)}${hint.trim() ? `\nPoznámka uživatele: ${hint.trim()}` : ''}` },
        ],
      },
    ],
  });
  checkStop(response);
  if (!response.parsed_output) throw new Error('Asistent nevrátil platný výsledek.');
  return toParsed(response.parsed_output);
}

// ---------------------------------------------------------------------------
// Rozpad úkolu na kroky
// ---------------------------------------------------------------------------

const BreakdownSchema = z.object({
  steps: z.array(z.object({ title: z.string(), estimateMin: z.number() })),
});

export async function aiBreakdown(title: string, notes: string, apiKey: string): Promise<{ title: string; estimateMin: number }[]> {
  const response = await client(apiKey).beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    ...FALLBACK,
    output_config: { effort: 'low', format: betaZodOutputFormat(BreakdownSchema) },
    system: `Rozlož úkol na 3–8 konkrétních, fyzicky proveditelných kroků v logickém pořadí (česky, krátce, začínat slovesem).
První krok má být tak malý, aby se dal začít hned. Ke každému kroku realistický odhad v minutách.`,
    messages: [{ role: 'user', content: `Úkol: ${title}${notes ? `\nPodrobnosti: ${notes}` : ''}` }],
  });
  checkStop(response);
  const steps = response.parsed_output?.steps ?? [];
  return steps.filter((s) => s.title.trim()).map((s) => ({ title: s.title.trim(), estimateMin: Math.max(1, Math.round(s.estimateMin)) }));
}

// ---------------------------------------------------------------------------
// Ranní shrnutí
// ---------------------------------------------------------------------------

export async function aiBriefing(dayContext: string, apiKey: string, now = new Date()): Promise<string> {
  const response = await client(apiKey).beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    ...FALLBACK,
    output_config: { effort: 'low' },
    system: `Jsi osobní asistent. Napiš krátké ranní shrnutí dne v češtině (3–5 vět, tykání ne, vykej).
Zmiň, co je nejdůležitější, na co si dát pozor (zpožděné úkoly, kolize, těsné přesuny) a kdy je volno na soustředěnou práci.
Bez nadpisů a odrážek, žádné vymýšlení věcí, které nejsou v podkladech.`,
    messages: [{ role: 'user', content: `${nowLine(now)}\n\n${dayContext}` }],
  });
  checkStop(response);
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
}

export function describeAiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Neplatný API klíč pro Claude.';
  if (e instanceof Anthropic.RateLimitError) return 'Příliš mnoho požadavků, zkuste to za chvíli.';
  if (e instanceof Anthropic.APIConnectionError) return 'Bez připojení k internetu.';
  if (e instanceof Anthropic.APIError) return `Chyba asistenta (${e.status}).`;
  return e instanceof Error ? e.message : String(e);
}
