/**
 * Version « aperçu » publiée comme page claude.ai : pas de GPS, pas de service worker,
 * pas de fond de carte distant. Les données sont regroupées en paquets.
 * Activée à la construction par VITE_PREVIEW=1 (npm run build:preview).
 */
export const PREVIEW = import.meta.env.VITE_PREVIEW === '1';

/**
 * Applis iPhone et Android (Capacitor) : données embarquées, pas de service worker, GPS, boussole, écran allumé
 * et partage natifs (lib/natif.ts). Activée à la construction par VITE_NATIF=1 (npm run build:natif).
 */
export const NATIF = import.meta.env.VITE_NATIF === '1';
