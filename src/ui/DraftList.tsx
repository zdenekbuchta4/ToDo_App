import type { ParsedTask } from '../lib/parse';
import { ParsedChips } from './Chips';

export type Draft = ParsedTask & { keep: boolean };

export const plural = (n: number) => (n === 1 ? 'úkol' : n >= 2 && n <= 4 ? `${n} úkoly` : `${n} úkolů`);

/** Seznam navržených úkolů ke kontrole (z hlasu nebo z fotky). */
export function DraftList({ drafts, setDrafts, today, defaultDate }: { drafts: Draft[]; setDrafts: (fn: (d: Draft[]) => Draft[]) => void; today: string; defaultDate?: string }) {
  if (!drafts.length) return <p className="hint center">Nenašel jsem žádný úkol.</p>;
  return (
    <ul className="drafts">
      {drafts.map((d, i) => (
        <li key={i} className={d.keep ? '' : 'off'}>
          <input type="checkbox" checked={d.keep} onChange={(e) => setDrafts((x) => x.map((y, j) => (j === i ? { ...y, keep: e.target.checked } : y)))} aria-label="Přidat tento úkol" />
          <div>
            <input className="draft-title" value={d.title} onChange={(e) => setDrafts((x) => x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} />
            <ParsedChips p={d} today={today} defaultDate={defaultDate} />
            {d.notes && <small className="muted draft-notes">📝 {d.notes}</small>}
          </div>
        </li>
      ))}
    </ul>
  );
}
