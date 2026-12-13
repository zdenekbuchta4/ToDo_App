/**
 * Vlastní dialogy místo window.prompt/confirm – na telefonu vypadají lépe
 * a fungují i tam, kde prohlížeč nativní dialogy blokuje (izolovaný rám artefaktu).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MicButton } from './MicButton';

interface Req {
  kind: 'text' | 'confirm';
  message: string;
  value: string;
  okLabel: string;
  danger: boolean;
  resolve: (v: string | boolean | null) => void;
}

let current: Req | null = null;
const listeners = new Set<() => void>();
const set = (r: Req | null) => {
  current = r;
  listeners.forEach((fn) => fn());
};

/** Zeptá se na text; vrátí null, když uživatel zruší. */
export function askText(message: string, value = '', okLabel = 'Uložit'): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'text', message, value, okLabel, danger: false, resolve: (v) => resolve(v as string | null) }));
}

/** Potvrzení akce; `danger` zbarví tlačítko jako mazání. */
export function askConfirm(message: string, okLabel = 'Smazat', danger = true): Promise<boolean> {
  return new Promise((resolve) => set({ kind: 'confirm', message, value: '', okLabel, danger, resolve: (v) => resolve(v === true) }));
}

export function DialogHost() {
  const req = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!req) return;
    setValue(req.value);
    // fokus hned (autoFocus), označení předvyplněného textu až po jeho vložení
    input.current?.focus();
    requestAnimationFrame(() => input.current?.select());
  }, [req]);

  if (!req) return null;
  const close = (v: string | boolean | null) => {
    set(null);
    req.resolve(v);
  };
  const ok = () => (req.kind === 'text' ? value.trim() && close(value.trim()) : close(true));

  return (
    <div className="modal-backdrop dialog-backdrop" onClick={() => close(req.kind === 'text' ? null : false)}>
      <form
        className="modal dialog"
        role="dialog"
        aria-label={req.message}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
        onKeyDown={(e) => e.key === 'Escape' && close(req.kind === 'text' ? null : false)}
      >
        <p className="dialog-msg">{req.message}</p>
        {req.kind === 'text' && (
          <div className="row">
            <input ref={input} autoFocus value={value} onChange={(e) => setValue(e.target.value)} aria-label={req.message} />
            <MicButton onText={setValue} onDone={setValue} />
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => close(req.kind === 'text' ? null : false)}>
            Zrušit
          </button>
          <button type="submit" className={`btn ${req.danger ? 'danger-fill' : 'primary'}`} disabled={req.kind === 'text' && !value.trim()} autoFocus={req.kind === 'confirm'}>
            {req.okLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
