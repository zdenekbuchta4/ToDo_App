/**
 * Předčítání textu (Web Speech API – speechSynthesis). Hlas je v zařízení, nic se nikam neposílá a nic
 * se neplatí. Text se čte po kratších úsecích: Chrome dlouhou promluvu po ~15 s utne a Android neumí
 * spolehlivě pause/resume, proto „pauza“ zastaví čtení a „pokračovat“ začne aktuálním úsekem.
 */
import { useSyncExternalStore } from 'react';

export interface SpeechChunk {
  /** Klíč části textu (např. id kapitoly) – podle něj UI zvýrazní, co se právě čte. */
  key: string;
  text: string;
}

export interface TtsState {
  status: 'idle' | 'playing' | 'paused';
  key?: string;
}

let state: TtsState = { status: 'idle' };
const listeners = new Set<() => void>();
function setState(s: TtsState) {
  state = s;
  listeners.forEach((fn) => fn());
}

export function useTts(): TtsState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );
}

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** Český hlas, pokud ho zařízení má (seznam hlasů se v Chrome načítá se zpožděním). */
export function czechVoice(): SpeechSynthesisVoice | undefined {
  if (!ttsSupported()) return undefined;
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase().startsWith('cs') && v.localService) ?? voices.find((v) => v.lang.toLowerCase().startsWith('cs'));
}

/** Zavolá `fn`, jakmile se změní seznam hlasů; vrací funkci pro odhlášení. */
export function onVoicesChanged(fn: () => void): () => void {
  if (!ttsSupported()) return () => {};
  speechSynthesis.addEventListener('voiceschanged', fn);
  return () => speechSynthesis.removeEventListener('voiceschanged', fn);
}

/** Odstraní emoji a znaky, které by hlas četl nesmyslně. */
export function speakable(s: string): string {
  return s
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/[→⟶➤]/g, ', ')
    .replace(/[„“"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rozdělí text na věty, delší věty ještě po čárkách (úsek nejvýš ~220 znaků). */
export function splitSentences(text: string, max = 220): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]*\s*/g) ?? [text];
  const out: string[] = [];
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length <= max) {
      out.push(s);
      continue;
    }
    let buf = '';
    for (const part of s.split(/(?<=,)\s+/)) {
      if (buf && (buf + ' ' + part).length > max) {
        out.push(buf);
        buf = part;
      } else buf = buf ? buf + ' ' + part : part;
    }
    if (buf) out.push(buf);
  }
  return out;
}

let queue: { key: string; text: string }[] = [];
let pos = 0;
let rate = 1;
let session = 0;

function speakFrom(i: number) {
  const my = ++session;
  pos = i;
  if (pos >= queue.length) {
    setState({ status: 'idle' });
    return;
  }
  const item = queue[pos];
  const u = new SpeechSynthesisUtterance(item.text);
  u.lang = 'cs-CZ';
  const v = czechVoice();
  if (v) u.voice = v;
  u.rate = rate;
  u.onend = () => {
    if (my === session && state.status === 'playing') speakFrom(pos + 1);
  };
  u.onerror = (e) => {
    // „interrupted“/„canceled“ vzniká při vlastním zastavení – to není chyba
    if (my !== session || e.error === 'interrupted' || e.error === 'canceled') return;
    setState({ status: 'idle' });
  };
  setState({ status: 'playing', key: item.key });
  speechSynthesis.speak(u);
}

/** Přečte části textu postupně. Případné předchozí čtení zastaví. */
export function speak(chunks: SpeechChunk[], opts: { rate?: number } = {}): void {
  if (!ttsSupported()) return;
  speechSynthesis.cancel();
  rate = opts.rate ?? 1;
  queue = chunks.flatMap((c) => splitSentences(speakable(c.text)).map((text) => ({ key: c.key, text })));
  speakFrom(0);
}

export function pauseSpeaking(): void {
  if (state.status !== 'playing') return;
  session++;
  speechSynthesis.cancel();
  setState({ status: 'paused', key: state.key });
}

export function resumeSpeaking(): void {
  if (state.status === 'paused') speakFrom(pos);
}

export function stopSpeaking(): void {
  if (!ttsSupported()) return;
  session++;
  queue = [];
  if (state.status !== 'idle') {
    speechSynthesis.cancel();
    setState({ status: 'idle' });
  }
}

/** Změní rychlost; probíhající čtení pokračuje aktuální větou novou rychlostí. */
export function setRate(r: number): void {
  rate = r;
  if (state.status === 'playing') {
    session++;
    speechSynthesis.cancel();
    speakFrom(pos);
  }
}
