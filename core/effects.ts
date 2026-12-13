// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import { LR } from './lr';
import effectsCfg from './config/effects.json';
/* Lune Rouge — système d'effets (bonus / malus à niveaux, façon Minecraft). Logique pure, aucune dépendance.
   Un effet = identifiant + niveau (1 à 5) + durée restante + source. Chaque statistique a un effet positif et un négatif.
   Calcul final d'une statistique : base, puis équipement, puis effets, avec plafond absolu. */
  var E = LR.Effects = {};
  E.MAX_LEVEL = effectsCfg.maxLevel;
  E.ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

  // regen : fraction des PV max rendue par seconde (Régénération I = 5 %/s) ; taken à 0 = immunité.
  // stat : statistique modifiée ; step : variation par niveau (signée) ; mode : 'mult' (1 + n*step) ou 'add' (n*step)
  E.DEFS = effectsCfg.defs;
  // plafonds absolus des modificateurs issus des effets
  E.CAPS = effectsCfg.caps;

  // Effets passifs conditionnels : accordés tant que la condition (rôle + forme + phase) est vraie.
  // De nouveaux rôles s'ajoutent ici (ou via E.addPassive) sans toucher au moteur.
  E.PASSIVES = [];
  E.addPassive = function (p) { E.PASSIVES.push(p); return p; };
  effectsCfg.passives.forEach(function (p) { E.addPassive(p); });

  function clampLevel(l) { l = Math.round(+l || 1); return l < 1 ? 1 : l > E.MAX_LEVEL ? E.MAX_LEVEL : l; }
  function matches(w, p, phase) {
    if (w.role && p.role !== w.role) return false;
    if (w.roles && w.roles.indexOf(p.role) < 0) return false;
    if (w.camp && p.camp !== w.camp) return false;
    if (w.form && p.form !== w.form) return false;
    if (w.phase && w.phase.indexOf(phase) < 0) return false;
    return true;
  }

  // Ajoute (ou remplace) un effet temporaire. dur en secondes ; une même source ne cumule pas le même effet.
  E.add = function (p, id, level, dur, src) {
    if (!E.DEFS[id]) return null;
    p.fx = p.fx || [];
    src = src || '';
    for (var i = 0; i < p.fx.length; i++) {
      var f = p.fx[i];
      if (f.id === id && f.src === src) { f.lvl = Math.max(f.lvl, clampLevel(level)); f.t = Math.max(f.t, dur); return f; }
    }
    var nf = { id: id, lvl: clampLevel(level), t: dur, src: src };
    p.fx.push(nf); return nf;
  };
  E.remove = function (p, id, src) {
    if (!p.fx) return 0;
    var n = p.fx.length;
    p.fx = p.fx.filter(function (f) { return !(f.id === id && (src === undefined || f.src === src)); });
    return n - p.fx.length;
  };
  E.clear = function (p, src) { if (!p.fx) return; p.fx = src === undefined ? [] : p.fx.filter(function (f) { return f.src !== src; }); };
  // Fait s'écouler les durées ; renvoie true si un effet vient d'expirer.
  E.tick = function (p, dt) {
    if (!p.fx || !p.fx.length) return false;
    var ended = false;
    for (var i = p.fx.length - 1; i >= 0; i--) { p.fx[i].t -= dt; if (p.fx[i].t <= 0) { p.fx.splice(i, 1); ended = true; } }
    return ended;
  };
  // Effets actifs (temporaires + passifs), un seul par identifiant : le plus haut niveau l'emporte.
  // t = durée restante, -1 pour un effet passif (tant que la condition tient).
  E.active = function (p, phase) {
    var best = {}, out = [], i, j;
    function take(id, lvl, t, src) {
      var b = best[id];
      if (!b) { b = best[id] = { id: id, lvl: lvl, t: t, src: src }; out.push(b); }
      else if (lvl > b.lvl || (lvl === b.lvl && (t < 0 || (b.t >= 0 && t > b.t)))) { b.lvl = lvl; b.t = t; b.src = src; }
    }
    if (p.fx) for (i = 0; i < p.fx.length; i++) take(p.fx[i].id, p.fx[i].lvl, p.fx[i].t, p.fx[i].src);
    if (phase) for (i = 0; i < E.PASSIVES.length; i++) {
      var ps = E.PASSIVES[i];
      if (!matches(ps.when, p, phase)) continue;
      for (j = 0; j < ps.effects.length; j++) take(ps.effects[j][0], clampLevel(ps.effects[j][1]), -1, ps.src);
    }
    return out;
  };
  // Modificateurs à appliquer après l'équipement. Positif et négatif d'une même statistique coexistent et se combinent.
  E.mods = function (p, phase) {
    var m = { dmg: 1, speed: 1, endu: 1, stamRegen: 1, hp: 1, taken: 1, regen: 0, natRegen: 1, vis: 0, luck: 0 };
    var act = E.active(p, phase), k;
    for (var i = 0; i < act.length; i++) {
      var d = E.DEFS[act[i].id];
      if (d.mode === 'mult') m[d.stat] *= Math.max(0, 1 + d.step * act[i].lvl); else m[d.stat] += d.step * act[i].lvl;
    }
    for (k in E.CAPS) { if (m[k] < E.CAPS[k][0]) m[k] = E.CAPS[k][0]; else if (m[k] > E.CAPS[k][1]) m[k] = E.CAPS[k][1]; }
    return m;
  };
  // Forme compacte pour le réseau : [[id, niveau, durée restante arrondie (-1 = passif)], ...]
  E.serialize = function (p, phase) {
    return E.active(p, phase).map(function (f) { return [f.id, f.lvl, f.t < 0 ? -1 : Math.ceil(f.t)]; });
  };
  E.label = function (f) { var d = E.DEFS[f[0] || f.id]; return d.name + ' ' + E.ROMAN[f[1] || f.lvl]; };
