import { useEffect, useMemo, useRef, useState } from 'react';
import { parseQuickAdd } from '../lib/parse';
import { ParsedChips } from './Chips';
import { createFromParsed, type CreateContext } from './create';
import { toast } from './hooks';
import { useSettings } from '../lib/settings';
import { PhotoTaskDialog } from './PhotoTaskDialog';
import { ARTIFACT } from '../lib/env';

export interface QuickAddPrefill {
  text: string;
  links: { url: string; title?: string }[];
  nonce: number;
}

export function QuickAdd({
  today,
  ctx,
  onVoice,
  prefill,
  autoFocus,
}: {
  today: string;
  ctx: CreateContext;
  onVoice: () => void;
  prefill?: QuickAddPrefill;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [links, setLinks] = useState<{ url: string; title?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [photoAi, setPhotoAi] = useState(false);
  const settings = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prefill) return;
    setText(prefill.text);
    setLinks(prefill.links);
    inputRef.current?.focus();
  }, [prefill?.nonce]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text) : null), [text]);

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const next = [...files].filter((f) => f.type.startsWith('image/')).map((blob) => ({ blob, url: URL.createObjectURL(blob) }));
    setPhotos((p) => [...p, ...next]);
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!parsed && !links.length && !photos.length) return;
    // Ukončí rozepsané slovo klávesnice (Android), aby se po vymazání pole znovu nevložilo.
    inputRef.current?.blur();
    inputRef.current?.focus();
    // pole se vyčistí hned, aby šlo rovnou psát další úkol i během ukládání
    const sent = { text, photos, links };
    setText('');
    setPhotos([]);
    setLinks([]);
    setBusy(true);
    try {
      const p = parsed ?? parseQuickAdd('');
      const task = await createFromParsed(p, ctx, sent.photos.map((x) => x.blob), sent.links);
      toast(`Přidáno: ${task.title}`);
      sent.photos.forEach((x) => URL.revokeObjectURL(x.url));
    } catch (err) {
      setText((t) => t || sent.text);
      setPhotos((x) => (x.length ? x : sent.photos));
      setLinks((x) => (x.length ? x : sent.links));
      toast('Úkol se nepodařilo uložit: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const files = e.clipboardData.files;
    if (files.length) {
      e.preventDefault();
      addPhotos(files);
    }
  }

  return (
    <>
    <form className="quick-add" onSubmit={submit}>
      <div className="quick-row">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={onPaste}
          placeholder={window.innerWidth < 600 ? 'Nový úkol…' : 'Nový úkol… např. „zítra v 9 zubař #Zdraví“'}
          title="Např. „zítra v 9 zubař #Zdraví !1“ – datum, čas, #projekt, @štítek, !priorita, „každé pondělí“"
          enterKeyHint="send"
          aria-label="Nový úkol"
        />
        <button type="button" className="icon-btn" title="Přidat fotku" onClick={() => fileRef.current?.click()}>
          📷
        </button>
        {!ARTIFACT && (
          <button type="button" className="icon-btn mic" title="Zadat hlasem" onClick={onVoice}>
            🎤
          </button>
        )}
        <button
          type="submit"
          className="icon-btn primary"
          disabled={busy || (!text.trim() && !links.length && !photos.length)}
          title="Přidat (Enter)"
          // Na mobilu by ťuknutí nejdřív vzalo fokus poli → zavře se klávesnice, lišta uskočí a klepnutí
          // se ztratí. Zabráněním změny fokusu zůstane klávesnice otevřená a odeslání proběhne hned.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
        >
          ➤
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
      </div>
      {(parsed || photos.length > 0 || links.length > 0) && (
        <div className="quick-preview">
          {parsed && <ParsedChips p={parsed} today={today} defaultDate={ctx.defaultDate} />}
          {links.map((l) => (
            <span key={l.url} className="chip">
              🔗 {l.title || l.url}
              <button type="button" onClick={() => setLinks((x) => x.filter((y) => y.url !== l.url))} aria-label="Odebrat odkaz">
                ×
              </button>
            </span>
          ))}
          {photos.length > 0 && settings.anthropicKey && (
            <button type="button" className="chip ai-chip" onClick={() => setPhotoAi(true)} title="Asistent přečte fotku a navrhne úkoly">
              ✨ Rozpoznat úkol z fotky
            </button>
          )}
          {photos.map((p) => (
            <span key={p.url} className="chip photo-chip">
              <img src={p.url} alt="" />
              <button type="button" onClick={() => setPhotos((x) => x.filter((y) => y.url !== p.url))} aria-label="Odebrat fotku">
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </form>
    {photoAi && photos[0] && (
        <PhotoTaskDialog
          photo={photos[0].blob}
          hint={text}
          today={today}
          ctx={ctx}
          onClose={() => setPhotoAi(false)}
          onSaved={() => {
            setPhotoAi(false);
            photos.forEach((x) => URL.revokeObjectURL(x.url));
            setPhotos([]);
            setText('');
            setLinks([]);
          }}
        />
      )}
    </>
  );
}
