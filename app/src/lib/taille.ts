/**
 * Réglage « Taille » : texte et boutons en Compact, Normal ou Grand.
 * Gardé sur le téléphone ; posé sur <html data-taille="…"> avant le premier affichage. Les feuilles de style
 * lisent --fs (échelle du texte) et --btn-h, --btn-h-2, --btn-h-big (hauteurs des boutons) : voir le haut des styles.
 */
export type Taille = 'compact' | 'normal' | 'grand';

export const TAILLES: [Taille, string][] = [
  ['compact', 'Compact'],
  ['normal', 'Normal'],
  ['grand', 'Grand'],
];

const KEY = 'pkr-taille';

export function lireTaille(): Taille {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'compact' || v === 'grand' ? v : 'normal';
  } catch {
    return 'normal';
  }
}

/** Applique la taille tout de suite (et la garde si demandé). */
export function appliquerTaille(t: Taille, garder = true): void {
  if (t === 'normal') delete document.documentElement.dataset.taille;
  else document.documentElement.dataset.taille = t;
  if (!garder) return;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // Navigation privée : le réglage vaut pour cette visite.
  }
}
