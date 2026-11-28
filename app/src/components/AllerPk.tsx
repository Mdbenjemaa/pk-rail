import { useMemo, useState } from 'react';
import type { Manifest } from '../lib/data';
import { fmtLine } from '../lib/format';
import { bestMatches } from '../lib/search';
import { Icon, PkForm } from './parts';
import { Modal } from './Sheets';

/**
 * « Aller au PK » depuis l'écran principal : la ligne (celle où l'on est, ou une autre à choisir par son numéro
 * ou son nom), puis le PK en kilomètres et mètres.
 */
export function AllerPkSheet(p: {
  manifest: Manifest | null;
  currentLine: string | null;
  onGo: (code: string, pk: string) => void;
  onClose: () => void;
}) {
  const lines = p.manifest?.lines ?? null;
  const [code, setCode] = useState<string | null>(p.currentLine && lines?.[p.currentLine] ? p.currentLine : null);
  const [q, setQ] = useState('');
  const entries = useMemo(() => Object.entries(lines ?? {}), [lines]);

  const found = useMemo(() => {
    const t = q.trim();
    if (!t) return [];
    const digits = t.replace(/\s/g, '');
    if (/^\d{1,6}$/.test(digits)) return entries.filter(([c]) => c.startsWith(digits)).slice(0, 8);
    if (t.length < 2) return [];
    return bestMatches(t, entries, ([, info]) => info.n ?? '', 8);
  }, [q, entries]);

  return (
    <Modal title="Aller au PK" onClose={p.onClose}>
      {code ? (
        <>
          <div className="allerpk-ligne">
            <span>
              <b>Ligne {fmtLine(code)}</b>
              <small>{lines?.[code]?.n ?? 'Ligne sans nom'}</small>
            </span>
            <button className="link-btn" onClick={() => setCode(null)}>
              Changer
            </button>
          </div>
          <PkForm onGo={(text) => p.onGo(code, text)} />
        </>
      ) : (
        <>
          <input
            className="acces-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Numéro ou nom de la ligne"
            aria-label="Ligne : numéro (830000) ou nom (Paris-Lyon)"
            enterKeyHint="search"
            autoComplete="off"
            autoFocus
          />
          {!lines && <p className="muted small">Chargement des lignes…</p>}
          {q.trim() && lines && !found.length && <p className="muted small">Aucune ligne ne correspond.</p>}
          {!q.trim() && <p className="muted small">Tape le numéro de la ligne (830000) ou un nom (Paris-Lyon).</p>}
          <ul className="results-list">
            {found.map(([c, info]) => (
              <li key={c}>
                <button className="result" onClick={() => setCode(c)}>
                  <span className="result-ico">
                    <Icon name="line" size={22} />
                  </span>
                  <span className="result-main">
                    <b>Ligne {fmtLine(c)}</b>
                    <small>{info.n ?? 'Ligne sans nom'}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
