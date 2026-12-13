import { useEffect, useRef, useState } from 'react';
import { ARTIFACT } from '../lib/env';
import { speechSupported, startDictation, type Dictation } from '../lib/speech';
import { toast } from './hooks';

/** Lze v tomto prohlížeči diktovat? (V artefaktu je mikrofon zablokovaný.) */
export function canDictate(): boolean {
  return !ARTIFACT && speechSupported();
}

/**
 * Tlačítko diktování do textového pole. `onText` dostává průběžně celý přepis (potvrzené části
 * i rozpracovanou), `onDone` výsledný text po skončení. Bez podpory diktování se nezobrazí.
 */
export function MicButton({
  onText,
  onDone,
  className = 'icon-btn mic',
  label = 'Zadat hlasem',
}: {
  onText?: (text: string) => void;
  onDone: (text: string) => void;
  className?: string;
  label?: string;
}) {
  const [on, setOn] = useState(false);
  const dict = useRef<Dictation | null>(null);

  useEffect(() => () => dict.current?.abort(), []);

  if (!canDictate()) return null;

  function toggle() {
    if (on) {
      dict.current?.stop();
      return;
    }
    setOn(true);
    let last = '';
    dict.current = startDictation({
      onText: (f, i) => {
        last = (f + ' ' + i).trim();
        onText?.(last);
      },
      onEnd: (f) => {
        setOn(false);
        dict.current = null;
        const text = (f || last).trim();
        if (text) onDone(text);
      },
      onError: (m) => {
        setOn(false);
        toast(m);
      },
    });
    if (!dict.current) setOn(false);
  }

  return (
    <button
      type="button"
      className={`${className} ${on ? 'listening' : ''}`}
      title={on ? 'Zastavit diktování' : label}
      aria-label={on ? 'Zastavit diktování' : label}
      aria-pressed={on}
      // nebrat fokus textovému poli – na telefonu by se zavřela klávesnice a tlačítko uskočilo
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={toggle}
    >
      {on ? '⏹' : '🎤'}
    </button>
  );
}

/** Připojí nadiktovaný text k existujícímu (s mezerou). */
export function appendText(prev: string, add: string): string {
  const p = prev.trimEnd();
  return p ? `${p} ${add}` : add;
}
