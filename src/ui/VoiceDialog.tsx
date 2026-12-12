import { useEffect, useRef, useState } from 'react';
import { parseQuickAdd, splitUtterance, type ParsedTask } from '../lib/parse';
import { useSettings } from '../lib/settings';
import { speechSupported, startDictation, type Dictation } from '../lib/speech';
import { createFromParsed, type CreateContext } from './create';
import { DraftList, plural, type Draft } from './DraftList';
import { toast } from './hooks';

type Phase = 'listening' | 'review' | 'parsing' | 'drafts';

export function VoiceDialog({ today, ctx, onClose }: { today: string; ctx: CreateContext; onClose: () => void }) {
  const settings = useSettings();
  const [phase, setPhase] = useState<Phase>('listening');
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [notice, setNotice] = useState('');
  const dict = useRef<Dictation | null>(null);

  function listen() {
    setError('');
    setInterim('');
    setPhase('listening');
    const prefix = finalText ? finalText + ' ' : '';
    dict.current = startDictation({
      onText: (f, i) => {
        setFinalText((prefix + f).trim());
        setInterim(i);
      },
      onEnd: () => {
        setInterim('');
        setPhase((p) => (p === 'listening' ? 'review' : p));
      },
      onError: (m) => setError(m),
    });
    if (!dict.current) setPhase('review');
  }

  useEffect(() => {
    if (speechSupported()) listen();
    else {
      setError('Tento prohlížeč neumí diktování. Použijte Chrome nebo Edge, nebo text napište.');
      setPhase('review');
    }
    return () => dict.current?.abort();
  }, []);

  async function analyze() {
    dict.current?.stop();
    const text = finalText.trim();
    if (!text) return;
    setPhase('parsing');
    setNotice('');
    let tasks: ParsedTask[] | null = null;
    if (settings.anthropicKey) {
      // SDK se načítá až tady, aby nezdržovalo start aplikace
      const ai = await import('../lib/ai');
      try {
        tasks = await ai.aiParse(text, settings.anthropicKey);
      } catch (e) {
        setNotice(ai.describeAiError(e) + ' Použit místní rozbor.');
      }
    }
    if (!tasks || tasks.length === 0) tasks = splitUtterance(text).map((s) => parseQuickAdd(s));
    setDrafts(tasks.map((t) => ({ ...t, keep: true })));
    setPhase('drafts');
  }

  async function save() {
    const chosen = drafts.filter((d) => d.keep && d.title.trim());
    for (const d of chosen) await createFromParsed(d, ctx);
    toast(chosen.length === 1 ? `Přidáno: ${chosen[0].title}` : `Přidáno: ${plural(chosen.length)}`);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal voice" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Zadání hlasem">
        <header className="modal-head">
          <h2>Zadání hlasem</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>

        {(phase === 'listening' || phase === 'review') && (
          <>
            <button
              className={`mic-big ${phase === 'listening' ? 'on' : ''}`}
              onClick={() => (phase === 'listening' ? dict.current?.stop() : listen())}
              aria-label={phase === 'listening' ? 'Zastavit nahrávání' : 'Nahrávat dál'}
            >
              🎤
            </button>
            <p className="hint">
              {phase === 'listening'
                ? 'Mluvte… Více úkolů oddělte slovem „potom“ nebo „další úkol“.'
                : 'Text můžete upravit, nebo klepnout na mikrofon a pokračovat.'}
            </p>
            {phase === 'listening' ? (
              <div className="transcript">
                {finalText} <span className="interim">{interim}</span>
                {!finalText && !interim && <span className="interim">Poslouchám…</span>}
              </div>
            ) : (
              <textarea className="transcript-edit" value={finalText} onChange={(e) => setFinalText(e.target.value)} rows={4} placeholder="Např. Zítra v 9 zavolat do servisu, potom koupit dárek pro Janu do pátku" />
            )}
            {error && <p className="error">{error}</p>}
            <div className="modal-actions">
              <button className="btn" onClick={onClose}>
                Zrušit
              </button>
              <button className="btn primary" disabled={!finalText.trim()} onClick={analyze}>
                Pokračovat
              </button>
            </div>
          </>
        )}

        {phase === 'parsing' && <p className="hint center">Rozebírám úkoly…</p>}

        {phase === 'drafts' && (
          <>
            {notice && <p className="notice">{notice}</p>}
            <DraftList drafts={drafts} setDrafts={setDrafts} today={today} defaultDate={ctx.defaultDate} />
            <div className="modal-actions">
              <button className="btn" onClick={() => setPhase('review')}>
                Zpět k textu
              </button>
              <button className="btn primary" disabled={!drafts.some((d) => d.keep)} onClick={save}>
                Přidat {plural(drafts.filter((d) => d.keep).length)}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
