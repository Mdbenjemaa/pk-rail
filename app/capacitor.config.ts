import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Applis iPhone et Android de PK Rail (Capacitor). Le même code que le site, construit avec VITE_NATIF=1 :
 * chemins relatifs, pas de service worker, données embarquées dans l'appli.
 *
 *   npm run build:natif && npx cap sync
 */
const config: CapacitorConfig = {
  appId: 'fr.pkrail.app',
  appName: 'PK Rail',
  webDir: 'dist-natif',
  // Fond du bandeau sombre : pas d'éclair blanc au lancement.
  backgroundColor: '#0b1220',
  ios: {
    // Le contenu passe sous la barre d'état et l'encoche : l'appli gère déjà les marges (env(safe-area-inset-*)).
    contentInset: 'never',
  },
  plugins: {
    SplashScreen: { launchAutoHide: true, launchShowDuration: 600, backgroundColor: '#0b1220', showSpinner: false },
    // Android bord à bord : la page reçoit les vraies marges dans env(safe-area-inset-*), comme sur iPhone.
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
