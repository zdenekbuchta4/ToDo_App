import { useEffect, useState } from 'react';
import { useSettings } from '../lib/settings';
import { createFromParsed, type CreateContext } from './create';
import { DraftList, plural, type Draft } from './DraftList';
import { toast } from './hooks';

/** Úkol z fotky: asistent přečte fotku (složenka, plakát, lístek…) a navrhne úkoly. */
export function PhotoTaskDialog({ photo, hint, today, ctx, onClose, onSaved }: { photo: Blob; hint: string; today: string; ctx: CreateContext; onClose: () => void; onSaved: () => void }) {
  const settings = useSettings();
  const [url] = useState(() => URL.createObjectURL(photo));
  const [phase, setPhase] = useState<'working' | 'drafts' | 'error'>('working');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState('');
  const [attach, setAttach] = useState(true);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ai = await import('../lib/ai');
      try {
        const tasks = await ai.aiFromPhoto(photo, hint, settings.anthropicKey);
        if (cancelled) return;
        setDrafts(tasks.map((t) => ({ ...t, keep: true })));
        setPhase('drafts');
      } catch (e) {
        if (cancelled) return;
        setError(ai.describeAiError(e));
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    const chosen = drafts.filter((d) => d.keep && d.title.trim());
    for (const d of chosen) await createFromParsed(d, ctx, attach ? [photo] : []);
    toast(`Přidáno: ${plural(chosen.length)}`);
    onSaved();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Úkol z fotky">
        <header className="modal-head">
          <h2>✨ Úkol z fotky</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít">
            ✕
          </button>
        </header>
        <img className="photo-preview" src={url} alt="" />
        {phase === 'working' && <p className="hint center">Čtu fotku…</p>}
        {phase === 'error' && <p className="error">{error}</p>}
        {phase === 'drafts' && (
          <>
            <DraftList drafts={drafts} setDrafts={setDrafts} today={today} defaultDate={ctx.defaultDate} />
            <label className="inline">
              <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
              připojit fotku k úkolům
            </label>
          </>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            Zrušit
          </button>
          {phase === 'drafts' && (
            <button className="btn primary" disabled={!drafts.some((d) => d.keep)} onClick={save}>
              Přidat {plural(drafts.filter((d) => d.keep).length)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
