// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import { LR } from './lr';
import './rules';
/* Lune Rouge — inventaire, fabrication, amélioration, réparation, équipement du joueur humain. */
  var D = LR.D, R = LR.Rules;
  var Inv = LR.Inv = {};
  var CAP = 24;

  Inv.init = function (h) {
    h.inv = []; h.equip = [null, null, null, null]; h.stamina = 100; h.regenT = 0; h.weapon = -1;
    Inv.add(h, 'baie', 3);
    Inv.refresh(h);
  };
  Inv.count = function (h, id) {
    var n = 0;
    for (var i = 0; i < h.inv.length; i++) if (h.inv[i].id === id) n += h.inv[i].n || 1;
    return n;
  };
  Inv.add = function (h, id, n) {
    var it = D.ITEMS[id], left = n, i;
    if (it.stack === 1) return Inv.addGear(h, D.newGear(id)) ? 0 : n;
    for (i = 0; i < h.inv.length && left > 0; i++) {
      var s = h.inv[i];
      if (s.id === id && s.n < it.stack) { var k = Math.min(left, it.stack - s.n); s.n += k; left -= k; }
    }
    while (left > 0 && h.inv.length < CAP) { var k2 = Math.min(left, it.stack); h.inv.push({ id: id, n: k2 }); left -= k2; }
    return left;
  };
  Inv.addGear = function (h, g) {
    if (h.inv.length >= CAP) return false;
    h.inv.push(g); Inv.refresh(h); return true;
  };
  Inv.remove = function (h, id, n) {
    var left = n;
    for (var i = h.inv.length - 1; i >= 0 && left > 0; i--) {
      var s = h.inv[i];
      if (s.id !== id) continue;
      var k = Math.min(left, s.n || 1); s.n = (s.n || 1) - k; left -= k;
      if (s.n <= 0) h.inv.splice(i, 1);
    }
    return left === 0;
  };
  Inv.canPay = function (h, cost) {
    for (var k in cost) if (Inv.count(h, k) < cost[k]) return false;
    return true;
  };
  Inv.pay = function (h, cost) { for (var k in cost) Inv.remove(h, k, cost[k]); };
  Inv.bestTool = function (h, type) {
    var best = null;
    for (var i = 0; i < h.inv.length; i++) {
      var g = h.inv[i], it = D.ITEMS[g.id];
      if (it.kind === 'tool' && it.type === type && g.dur > 0 && (!best || it.tier > D.ITEMS[best.id].tier)) best = g;
    }
    return best;
  };
  Inv.toolTier = function (h, type) { var g = Inv.bestTool(h, type); return g ? D.ITEMS[g.id].tier : -1; };
  Inv.refresh = function (h) {
    h.weapon = Inv.toolTier(h, 'epee');
    R.refresh(h);
  };
  Inv.wear = function (g, n) {
    g.dur = Math.max(0, g.dur - (n || 1));
  };
  Inv.equip = function (h, g) {
    var it = D.ITEMS[g.id]; if (it.kind !== 'armor') return false;
    var idx = h.inv.indexOf(g); if (idx < 0) return false;
    var old = h.equip[it.slot];
    h.inv.splice(idx, 1);
    h.equip[it.slot] = g;
    if (old) h.inv.push(old);
    Inv.refresh(h); return true;
  };
  Inv.unequip = function (h, slot) {
    var g = h.equip[slot]; if (!g) return false;
    if (h.inv.length >= CAP) return false;
    h.equip[slot] = null; h.inv.push(g); Inv.refresh(h); return true;
  };
  Inv.bestFood = function (h) {
    var order = ['viande_cuite', 'baie', 'viande_crue'];
    for (var i = 0; i < order.length; i++) if (Inv.count(h, order[i]) > 0) return order[i];
    return null;
  };
  Inv.eat = function (h, id) {
    id = id || Inv.bestFood(h);
    if (!id || Inv.count(h, id) < 1 || h.hp >= h.maxHp && !D.ITEMS[id].regen) return false;
    var it = D.ITEMS[id];
    Inv.remove(h, id, 1);
    h.hp = Math.min(h.maxHp, h.hp + it.heal * (h.healMult === undefined ? 1 : h.healMult));
    if (it.regen) h.regenT = Math.max(h.regenT, it.regen);
    return it;
  };
  Inv.costText = function (cost) {
    var parts = [];
    for (var k in cost) parts.push(cost[k] + '× ' + D.ITEMS[k].name.toLowerCase());
    return parts.join(', ');
  };

  // st : { forge:bool, fire:bool }
  Inv.craft = function (h, recipe, st) {
    if (recipe.forge && !st.forge) return { ok: false, msg: 'Il faut être près d\'une forge.' };
    if (recipe.fire && !(st.fire || st.forge)) return { ok: false, msg: 'Il faut être près d\'un feu.' };
    if (!Inv.canPay(h, recipe.cost)) return { ok: false, msg: 'Matériaux insuffisants.' };
    if (recipe.place) return { ok: true, place: recipe.place, cost: recipe.cost };
    var out = D.ITEMS[recipe.out];
    if (out.stack === 1 && h.inv.length >= CAP + (Object.keys(recipe.cost).length)) return { ok: false, msg: 'Sac plein.' };
    Inv.pay(h, recipe.cost);
    var left = Inv.add(h, recipe.out, recipe.n || 1);
    if (left > 0) return { ok: false, msg: 'Sac plein.' };
    Inv.refresh(h);
    return { ok: true, msg: out.name + ' fabriqué.' };
  };
  Inv.upgradeInfo = function (g) {
    var it = D.ITEMS[g.id];
    if (it.kind !== 'armor' || it.tier >= D.NT - 1) return null;
    var cost = {}; cost[D.TIER_MAT[it.tier + 1]] = D.upgradeUnits(it.slot, it.tier + 1);
    return { to: D.SLOTS[it.slot] + '_' + (it.tier + 1), cost: cost };
  };
  Inv.upgrade = function (h, g, st) {
    var info = Inv.upgradeInfo(g); if (!info) return { ok: false, msg: 'Déjà au maximum.' };
    if (!st.forge) return { ok: false, msg: 'Il faut être près d\'une forge.' };
    if (!Inv.canPay(h, info.cost)) return { ok: false, msg: 'Matériaux insuffisants.' };
    Inv.pay(h, info.cost);
    var ratio = g.dur / g.max, nxt = D.newGear(info.to);
    g.id = nxt.id; g.max = nxt.max; g.dur = Math.max(1, Math.round(ratio * nxt.max));
    Inv.refresh(h);
    return { ok: true, msg: D.ITEMS[g.id].name + ' !' };
  };
  Inv.repairCost = function (g) {
    if (g.dur >= g.max) return null;
    var c = {}; c[D.repairMat(g.id)] = 1; return c;
  };
  Inv.repair = function (h, g, st) {
    var cost = Inv.repairCost(g); if (!cost) return { ok: false, msg: 'Rien à réparer.' };
    if (D.needsForge(g.id) && !st.forge) return { ok: false, msg: 'Il faut être près d\'une forge.' };
    if (!Inv.canPay(h, cost)) return { ok: false, msg: 'Matériaux insuffisants.' };
    Inv.pay(h, cost);
    g.dur = Math.min(g.max, g.dur + Math.ceil(g.max * 0.3));
    Inv.refresh(h);
    return { ok: true, msg: 'Réparé.' };
  };
  Inv.drop = function (h, g) {
    var i = h.inv.indexOf(g); if (i >= 0) { h.inv.splice(i, 1); Inv.refresh(h); }
  };
