// Info-bulles : toucher (mobile) ou survoler (souris) un élément qui porte data-tip affiche une petite bulle juste à côté.
// - data-tip="texte" : le texte de la bulle (les retours à la ligne \n sont gardés) ;
// - data-tip-hold : la bulle n'apparaît qu'au toucher long (boutons qui agissent déjà au toucher : sac, carte…) ;
// - data-tip-hover : la bulle n'apparaît qu'au survol de la souris (boutons de combat, qu'un toucher ne doit pas gêner).
// Les attributs title des éléments marqués .tipme sont convertis en data-tip au démarrage.
import { LR } from '../../core/lr';

type Tips = { show(el: Element, text?: string): void; hide(): void; install(): void; shownFor: Element | null };

const HOLD_MS = 450, HOVER_MS = 350, LIFE_MS = 4500;

export const Tips: Tips = (function () {
  let box: HTMLDivElement | null = null, timer: ReturnType<typeof setTimeout> | null = null, life: ReturnType<typeof setTimeout> | null = null;
  let eatClick = false;
  const api: Tips = {
    shownFor: null,
    show(el: Element, text?: string) {
      const t = text ?? el.getAttribute('data-tip') ?? '';
      if (!t || !box) return;
      box.textContent = t;
      box.classList.add('on');
      api.shownFor = el;
      const r = el.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
      box.style.left = '0px'; box.style.top = '0px';
      const b = box.getBoundingClientRect();
      let x = r.left + r.width / 2 - b.width / 2, y = r.bottom + 8;
      if (y + b.height > H - 6) y = r.top - b.height - 8;                       // pas de place dessous : au-dessus
      if (y < 6) { y = Math.max(6, r.top + r.height / 2 - b.height / 2); x = r.right + 8; if (x + b.width > W - 6) x = r.left - b.width - 8; }
      x = Math.max(6, Math.min(W - b.width - 6, x)); y = Math.max(6, Math.min(H - b.height - 6, y));
      box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
      if (life) clearTimeout(life);
      life = setTimeout(api.hide, LIFE_MS + Math.min(4000, t.length * 25));
    },
    hide() {
      if (box) box.classList.remove('on');
      api.shownFor = null;
      if (life) { clearTimeout(life); life = null; }
    },
    install() {
      if (box) return;
      box = document.createElement('div'); box.id = 'tipBox'; box.setAttribute('role', 'tooltip');
      document.body.appendChild(box);
      Array.prototype.forEach.call(document.querySelectorAll('.tipme[title]'), (e: Element) => { e.setAttribute('data-tip', e.getAttribute('title') || ''); e.removeAttribute('title'); });
      const target = (ev: Event): Element | null => { const t = ev.target as Element | null; return t && t.closest ? t.closest('[data-tip]') : null; };
      const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
      document.addEventListener('pointerdown', (ev: PointerEvent) => {
        clear();
        const el = target(ev);
        if (!el) { if (!(ev.target as Element)?.closest?.('#tipBox')) api.hide(); return; }
        if (ev.pointerType === 'mouse') return;                                   // la souris passe par le survol
        const btn = (ev.target as Element).closest('button');                     // dans un bouton, le toucher garde son action
        if (btn && btn !== el && !btn.hasAttribute('data-tip')) return;
        if (el.hasAttribute('data-tip-hover')) return;
        if (el.hasAttribute('data-tip-hold')) { timer = setTimeout(() => { api.show(el); eatClick = true; }, HOLD_MS); return; }
        if (api.shownFor === el) { api.hide(); return; }
        api.show(el);
      }, true);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((k) => document.addEventListener(k, () => clear(), true));
      // après un toucher long, le relâcher ne doit pas ouvrir le sac ou la carte
      document.addEventListener('click', (ev) => { if (eatClick) { eatClick = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
      document.addEventListener('pointerover', (ev: PointerEvent) => {
        if (ev.pointerType !== 'mouse') return;
        const el = target(ev); clear();
        if (!el) return;
        timer = setTimeout(() => api.show(el), HOVER_MS);
      }, true);
      document.addEventListener('pointerout', (ev: PointerEvent) => {
        if (ev.pointerType !== 'mouse') return;
        const el = target(ev), to = (ev.relatedTarget as Element | null)?.closest?.('[data-tip]');
        if (el && to !== el) { clear(); if (api.shownFor === el) api.hide(); }
      }, true);
      window.addEventListener('resize', api.hide);
    }
  };
  return api;
})();

(LR as unknown as { Tips: Tips }).Tips = Tips;
