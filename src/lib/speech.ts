/** Diktování přes Web Speech API (Chrome / Edge na Androidu i ve Windows). */

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
}

function ctor(): (new () => SpeechRecognitionLike) | undefined {
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function speechSupported(): boolean {
  return !!ctor();
}

export interface Dictation {
  stop(): void;
  abort(): void;
}

/**
 * Spustí diktování. `onText` dostává průběžně celý dosavadní přepis
 * (potvrzené části + rozpracovanou část), `onEnd` se zavolá po ukončení.
 */
export function startDictation(opts: {
  onText: (finalText: string, interim: string) => void;
  onEnd: (finalText: string) => void;
  onError: (message: string) => void;
}): Dictation | null {
  const C = ctor();
  if (!C) {
    opts.onError('Tento prohlížeč neumí diktování. Použijte Chrome nebo Edge.');
    return null;
  }
  const rec = new C();
  rec.lang = 'cs-CZ';
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = '';
  let stopped = false;

  rec.onresult = (e: any) => {
    let interim = '';
    finalText = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript + ' ';
      else interim += r[0].transcript;
    }
    opts.onText(finalText.trim(), interim.trim());
  };
  rec.onerror = (e: any) => {
    const map: Record<string, string> = {
      'not-allowed': 'Přístup k mikrofonu byl zamítnut. Povolte ho v nastavení prohlížeče.',
      'no-speech': 'Nic jsem neslyšel. Zkuste to znovu.',
      network: 'Diktování potřebuje připojení k internetu.',
      'audio-capture': 'Mikrofon není dostupný.',
    };
    if (e.error !== 'aborted') opts.onError(map[e.error] ?? `Chyba diktování: ${e.error}`);
  };
  rec.onend = () => {
    if (!stopped) stopped = true;
    opts.onEnd(finalText.trim());
  };
  rec.start();
  return {
    stop: () => {
      stopped = true;
      rec.stop();
    },
    abort: () => {
      stopped = true;
      rec.abort();
    },
  };
}
