import type { CapacitorConfig } from '@capacitor/cli';

// Application Android : les fichiers du client (dist/client) sont embarqués dans l'APK, le solo marche sans internet.
// Le multijoueur se connecte au serveur dont l'adresse est figée à la construction (VITE_SERVER_URL)
// ou choisie par le joueur dans l'écran Multijoueur (« Serveur de jeu »). Voir ANDROID.md.
const config: CapacitorConfig = {
  appId: 'io.github.atabong45.lunerouge',
  appName: 'Lune Rouge',
  webDir: 'dist/client',
  backgroundColor: '#0b1226',
  server: {
    androidScheme: 'https',          // l'application tourne sur https://localhost (contexte sécurisé : audio, presse-papiers)
    cleartext: true                  // autorise un serveur ws:// sur le réseau local pour les essais entre amis
  },
  android: {
    allowMixedContent: true,         // idem : ws://192.168.x.x depuis https://localhost
    webContentsDebuggingEnabled: false
  }
};

export default config;
