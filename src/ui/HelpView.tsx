import { useEffect, useState } from 'react';
import { HELP, sectionSpeech, type HelpBlock, type HelpSection } from '../lib/help';
import {
  czechVoice,
  onVoicesChanged,
  pauseSpeaking,
  resumeSpeaking,
  setRate,
  speak,
  stopSpeaking,
  ttsSupported,
  useTts,
} from '../lib/tts';

const RATES = [0.8, 1, 1.25, 1.5];

export function HelpView() {
  const tts = useTts();
  const [rate, setRateState] = useState(1);
  const [hasCzech, setHasCzech] = useState(() => !!czechVoice());
  const supported = ttsSupported();

  useEffect(() => onVoicesChanged(() => setHasCzech(!!czechVoice())), []);

  // Při čtení se posouvá na právě čtenou kapitolu
  useEffect(() => {
    if (tts.status === 'playing' && tts.key) {
      document.getElementById(`help-${tts.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [tts.key, tts.status]);

  const playAll = () => speak(HELP.map((s) => ({ key: s.id, text: sectionSpeech(s) })), { rate });
  const playOne = (s: HelpSection) => speak([{ key: s.id, text: sectionSpeech(s) }], { rate });

  return (
    <div className="help">
      <div className="help-player" role="group" aria-label="Předčítání návodu">
        {!supported ? (
          <p className="muted">Tento prohlížeč neumí předčítat text. Použijte Chrome nebo Edge.</p>
        ) : (
          <>
            {tts.status === 'idle' && (
              <button className="btn primary" onClick={playAll}>
                🔊 Přehrát celý návod
              </button>
            )}
            {tts.status === 'playing' && (
              <button className="btn primary" onClick={pauseSpeaking}>
                ⏸ Pozastavit
              </button>
            )}
            {tts.status === 'paused' && (
              <button className="btn primary" onClick={resumeSpeaking}>
                ▶ Pokračovat
              </button>
            )}
            {tts.status !== 'idle' && (
              <button className="btn" onClick={stopSpeaking}>
                ⏹ Zastavit
              </button>
            )}
            <label className="inline rate">
              Rychlost
              <select
                value={rate}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRateState(r);
                  setRate(r);
                }}
              >
                {RATES.map((r) => (
                  <option key={r} value={r}>
                    {String(r).replace('.', ',')}×
                  </option>
                ))}
              </select>
            </label>
            {tts.status !== 'idle' && tts.key && (
              <span className="muted now-reading">Čtu: {HELP.find((s) => s.id === tts.key)?.title}</span>
            )}
          </>
        )}
      </div>
      {supported && !hasCzech && (
        <p className="notice">
          V zařízení zatím není český hlas, čtení proto nemusí znít česky. Jak ho doinstalovat, popisuje poslední kapitola Předčítání nápovědy.
        </p>
      )}

      <nav className="help-toc" aria-label="Obsah nápovědy">
        {HELP.map((s) => (
          <a
            key={s.id}
            href={`#help-${s.id}`}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(`help-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            {s.icon} {s.title}
          </a>
        ))}
      </nav>

      {HELP.map((s) => {
        const reading = tts.status !== 'idle' && tts.key === s.id;
        return (
          <section key={s.id} id={`help-${s.id}`} className={`help-section ${reading ? 'reading' : ''}`}>
            <h2>
              <span aria-hidden="true">{s.icon}</span> {s.title}
              {supported && (
                <button
                  className="icon-btn small"
                  title={reading ? 'Zastavit čtení' : 'Přečíst kapitolu'}
                  aria-label={reading ? 'Zastavit čtení' : `Přečíst kapitolu ${s.title}`}
                  onClick={() => (reading ? stopSpeaking() : playOne(s))}
                >
                  {reading ? '⏹' : '🔊'}
                </button>
              )}
            </h2>
            {s.blocks.map((b, i) => (
              <Block key={i} b={b} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Block({ b }: { b: HelpBlock }) {
  if ('p' in b) return <p>{b.p}</p>;
  if ('tip' in b) return <p className="help-tip">💡 {b.tip}</p>;
  if ('list' in b)
    return (
      <ul>
        {b.list.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  if ('steps' in b)
    return (
      <ol>
        {b.steps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
    );
  return (
    <table className="help-examples">
      <thead>
        <tr>
          <th>Napíšete nebo řeknete</th>
          <th>Aplikace pochopí</th>
        </tr>
      </thead>
      <tbody>
        {b.examples.map((e) => (
          <tr key={e.say}>
            <td>
              <code>{e.say}</code>
            </td>
            <td>{e.result}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
