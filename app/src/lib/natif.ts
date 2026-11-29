/**
 * Couche native (applis iPhone et Android, Capacitor) : les quelques fonctions où le navigateur ne suffit pas
 * dans une appli de store. Le site web n'y passe jamais (NATIF vaut false) ; les plugins sont chargés à la
 * demande, donc absents du site.
 *
 * - Stockage durable : le système peut vider le localStorage d'une vue web quand la place manque. Chaque
 *   écriture est recopiée dans les préférences natives, et rechargée au lancement avant le premier affichage.
 * - GPS : le plugin natif, avec la même interface que navigator.geolocation (lib/gps.ts ne change presque pas).
 * - Boussole : le cap du capteur (CoreLocation sur iPhone), au lieu des événements d'orientation du navigateur.
 * - Écran allumé pendant le suivi, partage de fichiers (photos des signalements), lancement (écran de démarrage,
 *   bouton retour Android).
 */
import { NATIF } from './env';

/* ---------- Stockage durable ---------- */

/**
 * Au lancement : remet dans localStorage ce que les préférences natives ont gardé, puis recopie toute écriture
 * suivante. À attendre avant le premier affichage (main.tsx).
 */
export async function preparerStockage(): Promise<void> {
  if (!NATIF) return;
  const { Capacitor } = await import('@capacitor/core');
  // Version native ouverte dans un navigateur (essais) : les préférences y sont déjà dans localStorage.
  if (!Capacitor.isNativePlatform()) return;
  const { Preferences } = await import('@capacitor/preferences');
  try {
    const { keys } = await Preferences.keys();
    for (const key of keys) {
      if (localStorage.getItem(key) !== null) continue;
      const { value } = await Preferences.get({ key });
      if (value !== null) localStorage.setItem(key, value);
    }
    // Première ouverture avec cette version : ce qui n'était que dans localStorage passe aussi côté natif.
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null && !keys.includes(key)) void Preferences.set({ key, value: localStorage.getItem(key) ?? '' });
    }
  } catch {
    // Préférences illisibles : l'appli marche quand même avec localStorage seul.
  }
  const proto = Storage.prototype;
  const set = proto.setItem;
  const remove = proto.removeItem;
  const clear = proto.clear;
  proto.setItem = function (this: Storage, key: string, value: string) {
    set.call(this, key, value);
    if (this === localStorage) void Preferences.set({ key, value: String(value) }).catch(() => undefined);
  };
  proto.removeItem = function (this: Storage, key: string) {
    remove.call(this, key);
    if (this === localStorage) void Preferences.remove({ key }).catch(() => undefined);
  };
  proto.clear = function (this: Storage) {
    clear.call(this);
    if (this === localStorage) void Preferences.clear().catch(() => undefined);
  };
}

/* ---------- Lancement ---------- */

/** Écran de démarrage retiré, bouton retour Android relié à l'historique (fenêtres, écrans). */
export async function demarrerNatif(): Promise<void> {
  if (!NATIF) return;
  const [{ App }, { SplashScreen }] = await Promise.all([import('@capacitor/app'), import('@capacitor/splash-screen')]);
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) history.back();
    else void App.minimizeApp();
  });
  void SplashScreen.hide().catch(() => undefined);
}

/* ---------- GPS ---------- */

type Succes = (p: GeolocationPosition) => void;
type Echec = (e: GeolocationPositionError) => void;

/** Erreur du plugin rendue comme celle du navigateur (lib/gps.ts sait déjà l'expliquer). */
function erreurGeo(e: unknown): GeolocationPositionError {
  const message = e instanceof Error ? e.message : String(e ?? '');
  const code = /permis|denied|refus|disabled|désactiv/i.test(message) ? 1 : /time ?out|délai/i.test(message) ? 3 : 2;
  return { code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError;
}

let prochainId = 1;
const suivis = new Map<number, Promise<string | null>>();

/** Même interface que navigator.geolocation (watchPosition, clearWatch), servie par le GPS natif. */
const geoNatif = {
  watchPosition(ok: Succes, ko?: Echec | null, options?: PositionOptions): number {
    const id = prochainId++;
    const demarre = (async () => {
      const { Geolocation } = await import('@capacitor/geolocation');
      try {
        const etat = await Geolocation.checkPermissions();
        if (etat.location !== 'granted') {
          const r = await Geolocation.requestPermissions({ permissions: ['location'] });
          if (r.location !== 'granted') throw new Error('Localisation refusée (permission denied)');
        }
      } catch (e) {
        ko?.(erreurGeo(e));
        return null;
      }
      return Geolocation.watchPosition(
        { enableHighAccuracy: options?.enableHighAccuracy ?? true, timeout: options?.timeout, maximumAge: options?.maximumAge ?? 0 },
        (pos, err) => {
          if (!suivis.has(id)) return;
          if (err || !pos) ko?.(erreurGeo(err));
          else ok(pos as unknown as GeolocationPosition);
        },
      );
    })().catch((e) => {
      ko?.(erreurGeo(e));
      return null;
    });
    suivis.set(id, demarre);
    return id;
  },
  clearWatch(id: number): void {
    const p = suivis.get(id);
    suivis.delete(id);
    void p?.then(async (callbackId) => {
      if (!callbackId) return;
      const { Geolocation } = await import('@capacitor/geolocation');
      await Geolocation.clearWatch({ id: callbackId });
    });
  },
};

/** Le GPS à utiliser : natif dans l'appli, celui du navigateur sur le site. */
export function geo(): Pick<Geolocation, 'watchPosition' | 'clearWatch'> | null {
  if (NATIF) return geoNatif;
  return typeof navigator !== 'undefined' && 'geolocation' in navigator ? navigator.geolocation : null;
}

/* ---------- Boussole ---------- */

/**
 * Démarre le cap natif. Rend « ok » si les mesures vont arriver, « denied » si l'autorisation est refusée,
 * « unsupported » sans capteur.
 */
export async function demarrerBoussole(onCap: (h: number) => void): Promise<'ok' | 'denied' | 'unsupported'> {
  try {
    const { CapgoCompass } = await import('@capgo/capacitor-compass');
    const etat = await CapgoCompass.checkPermissions();
    if (etat.compass !== 'granted') {
      const r = await CapgoCompass.requestPermissions();
      if (r.compass === 'denied') return 'denied';
    }
    await CapgoCompass.addListener('headingChange', (e) => {
      if (Number.isFinite(e.value)) onCap(e.value);
    });
    await CapgoCompass.startListening({ minInterval: 100, minHeadingChange: 1 });
    return 'ok';
  } catch {
    return 'unsupported';
  }
}

/* ---------- Écran allumé ---------- */

export async function ecranAllume(on: boolean): Promise<boolean> {
  try {
    const { KeepAwake } = await import('@capacitor-community/keep-awake');
    if (on) await KeepAwake.keepAwake();
    else await KeepAwake.allowSleep();
    return true;
  } catch {
    return false;
  }
}

/* ---------- Partage ---------- */

function enBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/**
 * Partage du système avec des fichiers (photos, PDF) : ils sont d'abord écrits dans le cache de l'appli.
 * Rend « annule » si la personne ferme le partage.
 */
export async function partager(o: { title: string; text: string; files: File[] }): Promise<'partage' | 'annule'> {
  const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')]);
  const uris: string[] = [];
  for (const f of o.files) {
    const r = await Filesystem.writeFile({ path: `partage/${Date.now()}-${f.name}`, data: await enBase64(f), directory: Directory.Cache, recursive: true });
    uris.push(r.uri);
  }
  try {
    await Share.share({ title: o.title, text: o.text, dialogTitle: o.title, ...(uris.length ? { files: uris } : {}) });
    return 'partage';
  } catch (e) {
    if (/cancel|annul/i.test(e instanceof Error ? e.message : String(e))) return 'annule';
    throw e;
  }
}
