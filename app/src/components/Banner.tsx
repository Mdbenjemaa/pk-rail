import type { CSSProperties } from 'react';
import type { Manifest } from '../lib/data';
import { fmtDist, fmtLine, fmtPk } from '../lib/format';
import { lineChips, shortLineName } from '../lib/lineinfo';
import type { Away } from '../lib/locate';
import type { PkEstimate } from '../lib/pkfilter';
import type { AwakeStatus } from '../lib/wakelock';
import { PkCounter } from './PkCounter';
import { useSince } from './hooks';
import { Icon } from './parts';
import type { LocateResult, LocateState } from './state';

interface Props {
  state: LocateState;
  manifest: Manifest | null;
  following: boolean;
  followPk: PkEstimate | null;
  /** Suivi : problème en cours (données de la zone indisponibles sans réseau…). */
  followIssue: string | null;
  awake: AwakeStatus | null;
  onMenu: () => void;
  /** Toucher le PK : détails de la ligne. */
  onDetails: () => void;
  /** Repérage en cours : garder la position actuelle sans attendre. */
  onUseFix: () => void;
}

/** Précision du GPS en couleur : vert (bonne), orange (moyenne), rouge (faible). */
function GpsPill({ accuracy, compact }: { accuracy: number; compact?: boolean }) {
  const a = Math.round(accuracy);
  const level = a <= 10 ? '' : a <= 25 ? 'moyen' : 'faible';
  return (
    <span className={`gps-pill ${level}`} title="Précision du GPS">
      <i />
      {compact ? '' : 'GPS '}± {a} m
    </span>
  );
}

function MenuButton({ onMenu }: { onMenu: () => void }) {
  return (
    <button className="round-btn" onClick={onMenu} aria-label="Menu : affichage jour ou nuit, effacer ma position, installer, à propos">
      <Icon name="dots" size={22} />
    </button>
  );
}

/**
 * Aucune ligne dans le rayon : ce qu'on dit à l'agent.
 * À l'étranger, on ne parle pas de « 60 m » : on dit qu'on est hors du réseau.
 */
function awayText(away: Away | null | undefined, radius: number, lines?: Manifest['lines'] | null, manual = false) {
  if (away?.kind === 'hors') {
    return {
      eyebrow: 'Hors réseau',
      big: 'Hors du réseau ferré français',
      sub: manual ? 'PK Rail couvre seulement les lignes de France.' : 'PK Rail couvre seulement les lignes de France. Ta position reste affichée sur la carte.',
    };
  }
  if (away?.kind === 'loin' && away.line) {
    const name = lines?.[away.line.code]?.n;
    return {
      eyebrow: 'Aucune ligne ici',
      big: `Voie la plus proche à ${fmtDist(away.line.dist)}`,
      sub: `Ligne ${fmtLine(away.line.code)}${name ? ` · ${shortLineName(name)}` : ''}. Rapproche-toi des voies, ou appuie longuement sur la carte près des voies pour te placer.`,
    };
  }
  if (away?.kind === 'loin') {
    return {
      eyebrow: 'Aucune ligne ici',
      big: `Aucune voie ferrée à moins de ${fmtDist(away.max)}`,
      sub: 'Appuie longuement sur la carte près des voies pour te placer.',
    };
  }
  return {
    eyebrow: 'Aucune ligne trouvée',
    big: `Pas de ligne à moins de ${radius} m`,
    sub: 'Rapproche-toi des voies, ou appuie longuement sur la carte près des voies pour te placer.',
  };
}

/** Voie la plus proche sur la ligne retenue. */
function nearestTrack(res: LocateResult) {
  const code = res.chosen?.code;
  return code ? (res.match.tracks.find((t) => t.code === code) ?? null) : null;
}

/** Suivi en direct : gros compteur PK, sens de marche, vitesse, état du GPS et de l'écran. */
function LiveBanner({
  res,
  followPk,
  issue,
  awake,
  lines,
}: {
  lines: Manifest['lines'] | null;
  res: LocateResult | null;
  followPk: PkEstimate | null;
  issue: string | null;
  awake: AwakeStatus | null;
}) {
  const live = res?.mode === 'suivi' ? res : null;
  const chosen = live?.chosen ?? null;
  const fix = live?.fix ?? null;
  // Heure de réception (horloge du téléphone) : l'heure GPS peut être décalée.
  const since = useSince(fix?.received ?? 0);
  const pk = chosen ? (followPk?.pk ?? chosen.pk) : null;
  const dir = followPk?.dir ?? 0;
  const kmh = followPk && dir !== 0 ? Math.round(Math.abs(followPk.v) * 3.6) : 0;
  // Le sens se confirme après quelques secondes de déplacement : en attendant, on ne dit pas « à l'arrêt ».
  const moving = !!followPk && Math.abs(followPk.v) >= 1;
  const track = live ? nearestTrack(live) : null;
  return (
    <header className="banner live">
      <div className="banner-row">
        <span className="live-pill">
          <span className="live-dot" />
          EN DIRECT
        </span>
        <span className="banner-pills">
          {awake === 'on' && (
            <span className="pill-dark" title="L’écran reste allumé pendant le suivi">
              <Icon name="sun" size={16} />
              <span className="hide-narrow">Écran allumé</span>
            </span>
          )}
          {fix && <GpsPill accuracy={fix.accuracy} compact />}
        </span>
      </div>
      {chosen && pk !== null ? (
        <>
          <div className="pk-row">
            <span className="pk-label">PK</span>
            <PkCounter value={pk} className="pk-digits live" />
          </div>
          <div className="dir-row">
            {dir === 0 ? (
              <span>{moving ? 'En mouvement · sens des PK en cours de calcul' : 'À l’arrêt · le sens s’affiche quand tu avances'}</span>
            ) : (
              <>
                <Icon name={dir === 1 ? 'up' : 'dn'} size={20} />
                <b>{dir === 1 ? 'Vers les PK croissants' : 'Vers les PK décroissants'}</b>
                {kmh >= 2 && <span>· {kmh} km/h</span>}
              </>
            )}
          </div>
          <div className="banner-sub">
            Ligne {fmtLine(chosen.code)}
            {track ? ` · voie ${track.name} à ${Math.round(track.dist)} m` : ''}
          </div>
        </>
      ) : live && !chosen ? (
        <div className="banner-wait">{awayText(live.away, live.radius, lines).big}</div>
      ) : (
        <div className="banner-wait">{issue ? 'PK indisponible ici' : 'Recherche du GPS…'}</div>
      )}
      {issue ? (
        <div className="banner-warn">{issue} Le PK n’avance plus.</div>
      ) : (
        fix && since >= 8 && <div className="banner-warn">GPS perdu depuis {since} s : le PK n’avance plus.</div>
      )}
      {awake && awake !== 'on' && (
        <div className="banner-note">Pense à couper la mise en veille de l’écran pendant le suivi.</div>
      )}
    </header>
  );
}

/** Bandeau du haut : le PK en très gros, la ligne, la voie et les caractéristiques utiles. */
export function Banner(p: Props) {
  const { state } = p;
  if (p.following) return <LiveBanner res={state.phase === 'result' ? state : null} followPk={p.followPk} issue={p.followIssue} awake={p.awake} lines={p.manifest?.lines ?? null} />;

  if (state.phase === 'acquiring') {
    const { fix } = state;
    if (state.computing) {
      return (
        <header className="banner">
          <div className="banner-row">
            <span className="banner-eyebrow">Position prise</span>
            <span className="banner-pills">
              {fix && <GpsPill accuracy={fix.accuracy} />}
              <MenuButton onMenu={p.onMenu} />
            </span>
          </div>
          <div className="banner-big">Calcul du PK…</div>
        </header>
      );
    }
    return (
      <header className="banner">
        <div className="banner-row">
          <span className="banner-eyebrow">Repérage GPS…</span>
          <span className="banner-pills">
            {fix && <GpsPill accuracy={fix.accuracy} />}
            <MenuButton onMenu={p.onMenu} />
          </span>
        </div>
        <div className="banner-big">{fix ? `± ${Math.round(fix.accuracy)} m` : 'Recherche des satellites'}</div>
        <div className="banner-sub wrap">
          {fix ? `${fix.samples} mesure(s) · ${Math.round(state.elapsed / 1000)} s · ` : ''}Reste immobile, téléphone vers le ciel.
        </div>
        {fix && (
          <button className="banner-btn" onClick={p.onUseFix}>
            Utiliser cette position
          </button>
        )}
      </header>
    );
  }

  if (state.phase !== 'result') return null;
  const { chosen, doc, fix, mode, radius } = state;
  const name = chosen ? (p.manifest?.lines[chosen.code]?.n ?? doc?.name) : null;
  const track = nearestTrack(state);
  const chips = chosen && doc ? lineChips(doc, chosen.pk) : [];
  const far = chosen ? null : awayText(state.away, radius, p.manifest?.lines, mode === 'manuel');
  return (
    <header className="banner">
      <div className="banner-row">
        <span className="banner-eyebrow">{chosen ? `Ligne ${fmtLine(chosen.code)}` : far?.eyebrow}</span>
        <span className="banner-pills">
          {mode === 'manuel' ? <span className="pill-dark">Placé à la main</span> : <GpsPill accuracy={fix.accuracy} />}
          <MenuButton onMenu={p.onMenu} />
        </span>
      </div>
      {chosen ? (
        <button className="banner-main" onClick={p.onDetails} aria-label={`PK ${fmtPk(chosen.pk)} : voir les détails de la ligne`}>
          <span className="pk-row">
            <span className="pk-label">PK</span>
            <span className="pk-digits" style={{ '--n': String(fmtPk(chosen.pk).length) } as CSSProperties}>
              {fmtPk(chosen.pk)}
            </span>
          </span>
          <span className="banner-sub">
            {shortLineName(name)} · {track ? `voie ${track.name} à ${Math.round(track.dist)} m` : `à ${Math.round(chosen.dist)} m de l’axe`}
          </span>
          {chips.length > 0 && (
            <span className="banner-chips">
              {chips.map((c) => (
                <span key={c.text} className={`bchip ${c.warn ? 'warn' : ''}`}>
                  {c.text}
                </span>
              ))}
            </span>
          )}
        </button>
      ) : (
        <div className="banner-main">
          <div className="banner-big">{far?.big}</div>
          <div className="banner-sub wrap">{far?.sub}</div>
        </div>
      )}
    </header>
  );
}
