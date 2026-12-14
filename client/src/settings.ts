// Réglages du joueur : volumes (général, musique, effets), sensibilité de la caméra, qualité graphique, taille du texte.
// Mémorisés dans le navigateur (localStorage) et appliqués dès le démarrage.
import { LR } from '../../core/lr';

export interface Settings {
  main: number; music: number; sfx: number; cam: number; quality: 'auto' | 'low' | 'mid' | 'high'; text: 'small' | 'normal' | 'big';
  vib: 'on' | 'off'; autoCam: 'on' | 'off'; night: 'dark' | 'normal' | 'bright'; run: 'on' | 'off';
}
const DEF: Settings = { main: 100, music: 60, sfx: 100, cam: 100, quality: 'auto', text: 'normal', vib: 'on', autoCam: 'on', night: 'normal', run: 'on' };
const NIGHT: Record<Settings['night'], number> = { dark: 0, normal: 1, bright: 2 };
const KEY = 'lr_settings';
const TEXT_ZOOM: Record<Settings['text'], number> = { small: 0.9, normal: 1, big: 1.15 };

/* eslint-disable @typescript-eslint/no-explicit-any */
const L = LR as any;
function load(): Settings {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && typeof v === 'object') return { ...DEF, ...v }; } catch { /* réglages illisibles : défauts */ }
  return { ...DEF };
}
const cur = load();

export function apply(): void {
  L.Sfx?.setVolumes?.({ main: cur.main / 100, music: cur.music / 100, sfx: cur.sfx / 100 });
  if (L.Play) { L.Play.camSens = cur.cam / 100; L.Play.autoCam = cur.autoCam === 'on'; L.Play.runDefault = cur.run === 'on'; }
  if (L.FX) L.FX.vibOn = cur.vib === 'on';
  if (L.Render) L.Render.nightLum = NIGHT[cur.night] ?? 1;
  L.Render?.setQuality?.(cur.quality);
  document.documentElement.style.setProperty('--uiz', String(TEXT_ZOOM[cur.text] || 1));
}
function save(): void { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* stockage plein ou interdit */ } }

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
function slider(k: 'main' | 'music' | 'sfx' | 'cam', label: string, min: number, max: number, unit: string): string {
  return '<div class="srow"><label>' + esc(label) + '</label><input type="range" data-k="' + k + '" min="' + min + '" max="' + max + '" step="5" value="' + cur[k] + '"><span class="val" data-v="' + k + '">' + cur[k] + unit + '</span></div>';
}
function chips(k: 'quality' | 'text' | 'vib' | 'autoCam' | 'night' | 'run', label: string, opts: [string, string][]): string {
  return '<div class="srow"><label>' + esc(label) + '</label><div class="seg">' + opts.map(([v, t]) => '<button class="chip' + (cur[k] === v ? ' on' : '') + '" data-c="' + k + '" data-v="' + v + '">' + esc(t) + '</button>').join('') + '</div></div>';
}

function render(body: HTMLElement): void {
  body.innerHTML =
    '<div class="sect">🔊 Son</div>' + slider('main', 'Volume général', 0, 100, ' %') + slider('music', 'Musique', 0, 100, ' %') + slider('sfx', 'Effets sonores', 0, 100, ' %') +
    '<div class="srow"><label>Son</label><button class="btn" id="setMute">' + (L.Sfx?.muted ? '🔇 Remettre le son' : '🔊 Couper le son') + '</button></div>' +
    '<div class="sect" style="margin-top:10px">⌨️ Clavier</div>' + chips('run', 'Courir par défaut', [['on', 'Oui (Maj pour marcher)'], ['off', 'Non (Maj pour courir)']]) +
    '<div class="sect" style="margin-top:10px">🎥 Caméra et affichage</div>' + slider('cam', 'Sensibilité caméra', 40, 200, ' %') +
    chips('autoCam', 'Caméra derrière moi', [['on', 'Oui'], ['off', 'Non']]) +
    chips('quality', 'Graphismes', [['auto', 'Auto'], ['low', 'Bas'], ['mid', 'Moyen'], ['high', 'Élevé']]) +
    chips('night', 'Nuits', [['dark', 'Sombres'], ['normal', 'Normales'], ['bright', 'Claires']]) +
    chips('text', 'Taille du texte', [['small', 'Petite'], ['normal', 'Normale'], ['big', 'Grande']]) +
    chips('vib', 'Vibrations', [['on', 'Oui'], ['off', 'Non']]) +
    '<div class="srow"><label>Écran</label><button class="btn" id="setFull">⛶ Plein écran</button></div>' +
    '<div class="dim" style="font-size:11px;margin-top:8px">« Auto » baisse la résolution si l\'appareil rame. « Caméra derrière moi » la ramène doucement dans ton dos quand tu cours. Tes réglages sont gardés sur cet appareil.</div>';
  body.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
    inp.oninput = () => {
      const k = inp.dataset.k as 'main' | 'music' | 'sfx' | 'cam'; cur[k] = +inp.value;
      const v = body.querySelector('[data-v="' + k + '"]'); if (v) v.textContent = inp.value + ' %';
      apply(); save();
    };
    inp.onchange = () => { L.Sfx?.init?.(); L.Sfx?.play?.('click'); };
  });
  body.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => {
    b.onclick = () => { (cur as any)[b.dataset.c as string] = b.dataset.v; apply(); save(); L.Sfx?.play?.('click'); render(body); };
  });
  (body.querySelector('#setMute') as HTMLElement).onclick = () => { L.Sfx?.init?.(); L.Sfx?.setMuted?.(!L.Sfx.muted); L.UI?.syncSound?.(); render(body); };
  (body.querySelector('#setFull') as HTMLElement).onclick = () => {
    try { const d = document.documentElement; if (document.fullscreenElement) void document.exitFullscreen(); else void d.requestFullscreen?.(); } catch { /* refusé par le navigateur */ }
  };
}

export const SettingsUI = {
  get: (): Settings => ({ ...cur }),
  apply,
  open(): void { const p = document.getElementById('settings'), b = document.getElementById('setBody'); if (!p || !b) return; render(b); p.classList.add('on'); },
  close(): void { document.getElementById('settings')?.classList.remove('on'); },
  isOpen(): boolean { return !!document.getElementById('settings')?.classList.contains('on'); }
};
L.Settings = SettingsUI;
