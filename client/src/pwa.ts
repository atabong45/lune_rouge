// PWA : service worker (cache des fichiers statiques, solo hors ligne), verrou d'écran, déblocage de l'audio sur iOS.
import { LR } from '../../core/lr';

/** vrai dans l'application Android (Capacitor) : les fichiers du jeu sont embarqués, il n'y a ni service worker ni site derrière */
export function isNativeApp(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

type WakeLockSentinel = { release(): Promise<void>; addEventListener(t: string, f: () => void): void };
let lock: WakeLockSentinel | null = null, wantAwake = false;

async function acquire(): Promise<void> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinel> } }).wakeLock;
  if (!wl || lock || !wantAwake || document.visibilityState !== 'visible') return;
  try { lock = await wl.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { /* refusé (batterie faible, onglet caché) : sans gravité */ }
}
/** garde l'écran allumé pendant une partie (le navigateur relâche le verrou quand l'onglet est caché : on le reprend au retour) */
export function keepAwake(on: boolean): void {
  wantAwake = on;
  if (on) void acquire(); else if (lock) { void lock.release().catch(() => { /* déjà relâché */ }); lock = null; }
}

export function initPwa(): void {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { void acquire(); LR.Sfx?.resume?.(); } });
  // iOS ne lance l'audio qu'après un geste : on (re)débloque le contexte au premier toucher, et après chaque retour d'arrière-plan
  const unlock = (): void => { LR.Sfx?.resume?.(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchend', unlock, { passive: true });
  if ('serviceWorker' in navigator && !isNativeApp() && location.protocol !== 'file:' && !/[?&]nosw/.test(location.search) && (import.meta as unknown as { env: { PROD: boolean } }).env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        // une nouvelle version publiée s'installe en arrière-plan ; elle s'applique au prochain lancement (jamais en pleine partie)
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => { /* hors ligne */ }); });
      }).catch(() => { /* hors HTTPS ou navigation privée */ });
    });
  }
}
