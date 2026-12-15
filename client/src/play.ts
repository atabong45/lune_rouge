// @ts-nocheck — vue du jeu côté client (rendu Three.js, entrées, prédiction du déplacement). Hérité de la V1 puis réécrit
// autour du protocole : ce module n'a AUCUNE autorité. Il envoie des intentions à l'hôte (Room locale en solo, serveur en ligne)
// et affiche ce que l'hôte lui renvoie. Le « miroir » G garde la forme de l'ancien état pour que l'interface change peu.
import * as THREE from 'three';
import { LR } from '../../core/lr';
import '../../core/index';
import './audio';
import './fx';
import './models';
import './render';

  var D = LR.D, R = LR.Rules, Inv = LR.Inv, Mdl = LR.Models, Render = LR.Render, FX = LR.FX, Sfx = LR.Sfx;
  var clamp = LR.clamp, lerp = LR.lerp;
  var P = LR.Play = {};

  var G, me, host, rt, T, zone, grid = {}, ents = null;
  var cam = { yaw: 0.6, pitch: 0.36, dist: 5.2 };
  var gather = null, acc10 = 0, camPos = null, ambAcc = 0, mvAcc = 0, lastSent = { x: 1e9, z: 0, yaw: 0, f: 0 }, pendingZone = null;
  P.input = { mx: 0, mz: 0, sprint: false };
  P.hud = { label: null, labelOk: true, gather: 0, border: '', brume: false, heat: false, swimming: false, near: { forge: false, fire: false } };
  P.cam = cam;
  var BASE_SPEED = 4.3, SPRINT = 1.55;
  var F = { MOVE: 1, SPRINT: 2, SWIM: 4, ROLL: 8, SWING: 16, GL: 32, GT: 64, GO: 128, HOWL: 256, EAT: 512 };

  function toast(t, k) { if (LR.UI && LR.UI.toast) LR.UI.toast(t, k); }
  function mode() { return LR.UI ? LR.UI.mode : 'play'; }
  function angDiff(a, b) { return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }
  function send(m) { if (host) host.send(m); }
  P.send = send;

  // ---------- Démarrage : construit le miroir à partir du message d'initialisation ----------
  P.start = function (h, init) {
    host = h;
    var zones = init.zones.map(function (zi) {
      var sz = D.SIZES[zi.sizeIdx];
      return { id: zi.id, sizeIdx: zi.sizeIdx, size: sz.id, sizeLabel: sz.label, R: sz.R, mr: 1 + zi.sizeIdx * 0.5, mx: zi.mx, my: zi.my, neighbors: zi.neighbors.slice(), parent: zi.parent, dist: zi.dist,
        biome: zi.biome, biome2: zi.biome2, phi: zi.phi, name: zi.name, visited: false, known: false, brume: false, content: null, terrain: null };
    });
    var edges = [], maxDist = 0;
    zones.forEach(function (z) { maxDist = Math.max(maxDist, z.dist); z.neighbors.forEach(function (n) { if (n > z.id) edges.push([z.id, n]); }); });
    var players = init.players.map(function (p) {
      return { id: p.id, name: p.name, color: p.color, hat: p.hat, human: false, role: null, camp: null, alive: true, zone: -1, x: 0, z: 0, form: 'human', hp: 1, maxHp: 1,
        gear: [-1, -1, -1, -1], weapon: -1, equip: null, transit: 0, hurtT: 0, iframes: 0, fx: [], knows: {}, sawWolf: {}, sus: {}, ai: {} };
    });
    G = { seed: init.seed, cfg: init.cfg, world: { seed: init.seed, cfg: init.cfg, zones: zones, edges: edges, maxDist: maxDist }, players: players, n: players.length, time: init.time,
      phase: 'assembly', phaseT: init.cfg.assemblyLen, dayNum: 1, fights: [], council: null, over: null, log: [], seq: 0, events: [], hunter: null, brumeNext: [], claims: {},
      stats: { kills: 0, executed: 0 }, viewZone: -1, inspected: false, solo: init.solo, hooks: {} };
    me = G.human = players[init.you];
    me.human = true; me.role = init.role; me.camp = init.camp; me.zone = 0;
    me.inv = []; me.equip = [null, null, null, null]; me.hp = me.maxHp = D.BASE_HP; me.stamina = 100; me.regenT = 0;
    me.model = null; me.borderCd = 0; me.atkCd = 0; me.dodgeCd = 0; me.rollT = 0; me.swing = -1; me.eatCd = 0; me.hurtFlash = 0; me.arrive = 0; me.shield = 0;
    me.swingN = 0; me.winded = false; me.stamRest = 0; me.revertT = 0; me.revertWant = false; me.howlT = -1; me.eatT = 0; me.hurtA = 0; me.stepN = 0; camPos = null;
    me.moveAmt = 0; me.phase = 0; me.yaw = 0; me.spec = -1; me.mapLock = false;
    gather = null; pendingZone = null; rt = null; ents = null; lastSent = { x: 1e9, z: 0, yaw: 0, f: 0 };
    LR.G = G;
    return G;
  };
  P.game = function () { return G; };
  P.ready = function () { return !!rt; };

  // ---------- Messages de l'hôte ----------
  P.onMsg = function (m) {
    if (!G) return;
    if (m.t === 's') return onSnap(m);
    if (m.t === 'e') { m.ev.forEach(onEvent); return; }
    if (m.t === 'zone') { pendingZone = m; return; }
    if (m.t === 'inv') { me.inv = m.inv; me.equip = m.equip; me.weapon = m.weapon; me._sk = null; if (LR.UI && LR.UI.onInv) LR.UI.onInv(); return; }
    if (m.t === 'log') { m.l.forEach(function (l) { G.log.push(l); G.seq = Math.max(G.seq, l.id); }); if (G.log.length > 200) G.log.splice(0, G.log.length - 200); return; }
    if (m.t === 'know') { me.knows = m.knows; me.sawWolf = m.saw; m.dead.forEach(function (id) { markDead(id); }); return; }
    if (m.t === 'council') { G.council = m.c; return; }
    if (m.t === 'fix') { me.x = m.x; me.z = m.z; return; }
    if (m.t === 'over') {
      G.over = { winner: m.winner, reason: m.reason }; G.stats = m.stats; G.dayNum = m.day; G.story = m.story || null;
      m.roles.forEach(function (r, i) { G.players[i].role = r; G.players[i].camp = D.ROLES[r].camp; });
      if (LR.UI) LR.UI.onOver();
    }
  };
  // anim : la mort vient d'arriver sous nos yeux, le corps tombe avant de disparaître
  function markDead(id, anim) {
    var p = G.players[id]; if (!p || !p.alive) return;
    p.alive = false; var e = ents && ents.pl[id];
    if (e) { if (anim && id !== me.id) { e.dying = 0; e.sprite.visible = false; } else removeEnt(e); }
    if (id === me.id) { me.alive = false; }
  }
  function onSnap(m) {
    var ph = G.phase;
    G.phase = m.ph; G.phaseT = m.pt; G.dayNum = m.d; G.time = m.tm; G.brumeNext = m.bn || []; G.hunter = m.hu >= 0 ? { id: m.hu, t: m.ht } : null;
    var s = m.me;
    me.hp = s.hp; me.maxHp = s.mhp; me.hurtT = s.ht; me.regenT = s.rg; me.form = s.fm ? 'wolf' : 'human';
    me.fx = s.fx.filter(function (f) { return f[2] >= 0; }).map(function (f) { return { id: f[0], lvl: f[1], t: f[2], src: '' }; }); me.fxV = (me.fxV || 0) + 1;
    me.fxAll = s.fx; me.arrive = Math.max(me.arrive > 0 && s.ar > 0 ? Math.min(me.arrive, s.ar) : s.ar, 0); me.revertT = s.rv; P.hud.revert = s.rv; P.hud.revertWait = s.rw;
    G.inspected = !!s.insp; me.inspected = !!s.insp; me.safe = !!s.safe;
    if (s.ro && me.role !== s.ro) { me.role = s.ro; if (P.onRole) P.onRole(); }     // l'Apprentie devenue Voyante
    G.pw = s.pw || null; G.tq = s.tq || null;
    if (!s.al && me.alive) markDead(me.id);
    if (!rt || s.vz !== zone.id) return;
    var seen = {}, i, r, e;
    for (i = 0; i < m.pl.length; i++) {
      r = m.pl[i]; var p = G.players[r[0]]; if (!p) continue;
      seen[r[0]] = true; if (ents.pl[r[0]] && ents.pl[r[0]].dying >= 0) continue;
      e = ents.pl[r[0]] || addEnt(p, r);
      e.tx = r[1]; e.tz = r[2]; e.tyaw = r[3]; e.fl = r[4]; e.miss = 0; snap(e, r[1], r[2], r[3]);
      p.x = r[1]; p.z = r[2]; p.zone = zone.id; p.hp = r[5]; p.maxHp = 100; p.form = r[6] ? 'wolf' : 'human'; p.gear = [r[7], r[8], r[9], r[10]]; p.weapon = r[11];
    }
    for (var id in ents.pl) if (!seen[id]) { e = ents.pl[id]; if (e.dying >= 0) continue; e.miss++; if (e.miss > 3) { e.p.zone = -1; removeEnt(e); } }
    seen = {};
    for (i = 0; i < m.an.length; i++) {
      r = m.an[i]; seen[r[0]] = true; e = ents.an[r[0]] || addAnimal(r);
      if (!e) continue;
      e.tx = r[1]; e.tz = r[2]; e.tyaw = r[3]; e.hp = r[5]; snap(e, r[1], r[2], r[3]);
      if ((r[4] & 2) && !(e.fl & 2)) { FX.text(e.x, T.height(e.x, e.z) + e.def.size + 1.1, e.z, '!', '#ff5a4a', true); Sfx.at('vote', dist2me(e), 0.2); }
      if ((r[4] & 4) && !(e.fl & 4)) { e.leapT = 0.4; e.leap = 0.4; Sfx.at(e.kind === 'elephant' || e.kind === 'ours' ? 'roar' : 'growl', dist2me(e), 0.3); }
      if ((r[4] & 8) && !(e.fl & 8)) { e.atk = 1.15; Sfx.at(e.kind === 'elephant' || e.kind === 'ours' ? 'roar' : 'growl', dist2me(e), 0.3); }
      e.fl = r[4];
    }
    for (var ai in ents.an) if (!seen[ai]) removeAnimal(ents.an[ai]);
    if (ph !== G.phase && LR.UI) LR.UI.onPhase(G.phase);
  }
  function dist2me(e) { var v = viewPos(); return Math.hypot(e.x - v.x, e.z - v.z); }

  function onEvent(e) {
    var k = e.k, o, ent, d;
    if (k === 'toast') { toast(e.text, e.kind); if (e.sfx) Sfx.play(e.sfx); if (e.sfx === 'eat') { me.eatT = 0.6; FX.burst(me.x, T.height(me.x, me.z) + 1.6, me.z, { n: 5, color: 0x7ee08a, glow: true, speed: 0.8, up: 2, grav: -1, size: 0.1, life: 0.7 }); } if (LR.UI && LR.UI.onInv) LR.UI.onInv(); return; }
    if (k === 'sfx') { Sfx.play(e.s); return; }
    if (k === 'phase') return;
    if (k === 'brume') { e.zones.forEach(function (z) { G.world.zones[z].brume = true; }); if (LR.UI) LR.UI.onBrume(e.zones); return; }
    if (k === 'councilResult') { if (LR.UI) LR.UI.onCouncilResult(e.id); return; }
    if (k === 'witness') { toast('🐺 ' + G.players[e.id].name + ' est un loup-garou !', 'alert'); return; }
    if (k === 'vote' || k === 'over') return;
    if (k === 'death') {
      var wasMe = e.id === me.id && me.alive, here = rt && e.zone === zone.id, dd = here ? Math.hypot(e.x - me.x, e.z - me.z) : 99;
      if (here) {
        FX.burst(e.x, T.height(e.x, e.z) + 1.1, e.z, { n: 16, colors: [0xb3242a, 0x6e1016, 0xffd0c0], speed: 3.2, up: 3, size: 0.13, life: 0.7 });
        Sfx.at('death', dd, 0.25);
        if (!wasMe && dd < 16 && me.alive) { FX.stop(0.1); FX.shake(0.3); FX.haptic(30); }      // une mort tout près : un temps d'arrêt
      }
      markDead(e.id, here);
      if (wasMe) { Sfx.play('death'); FX.shake(0.9); FX.stop(0.15); FX.haptic(150); gather = null; if (LR.UI) LR.UI.onDeath(e.cause); }
      return;
    }
    if (!rt) return;
    if (k === 'hurt') {
      if (e.me) {
        me.hurtFlash = 0.25; me.hurtA = 1; Sfx.play('hurt', 1, 0.12); FX.shake(Math.min(0.6, 0.12 + e.amt * 0.04)); gather = null;
        if (e.kbx !== undefined) { me.kbx = (me.kbx || 0) + e.kbx; me.kbz = (me.kbz || 0) + e.kbz; FX.kick(e.kbx, e.kbz, 0.18 + Math.min(0.25, e.amt * 0.02)); }
        if (e.amt >= 2) { FX.stop(0.05); FX.haptic(e.amt >= 6 ? 70 : 40); }
        if (e.amt >= 1) FX.text(me.x, T.height(me.x, me.z) + 2.2, me.z, '-' + Math.round(e.amt), '#ff6a5c');
      } else if ((ent = ents.pl[e.id])) {
        ent.hurtA = 1; d = Math.hypot(ent.x - me.x, ent.z - me.z);
        if (e.from === me.id) { impact(ent.x, ent.z, 1.3, e.amt); }
        else if (d < 20) Sfx.at('hit', d, 0.04);
        if (d < 18) showBar(ent, ent.p.hp / 100, 2.75);
      }
      return;
    }
    if (k === 'ahit') { ent = ents.an[e.i]; if (ent) { ent.flash = 0.2; if (e.by === me.id) impact(ent.x, ent.z, ent.def.size, e.amt); showBar(ent, ent.hp / 100, ent.def.size + 1.0); if (ent.kind === 'poule') Sfx.at('cluck', dist2me(ent)); } return; }
    if (k === 'adead') {
      ent = ents.an[e.i];
      if (ent) { FX.burst(ent.x, T.height(ent.x, ent.z) + ent.def.size * 0.5, ent.z, { n: 16 + ent.def.size * 6, colors: [0xffffff, 0xe8e2d2, 0xd9c9a8], speed: 2.5 + ent.def.size, up: 3, size: 0.2 + ent.def.size * 0.06, life: 0.7, spread: ent.def.size * 0.4 }); Sfx.at('poof', dist2me(ent)); removeAnimal(ent); }
      if (rt.C.animals[e.i]) rt.C.animals[e.i].dead = true;
      if (e.by === me.id && e.got) { toast(e.got, 'loot'); Sfx.play('loot', 0.6); }
      return;
    }
    if (k === 'swing') {
      ent = ents.pl[e.id];
      if (ent) {
        // un bot annonce son coup (tel = durée de préparation) ; un humain frappe tout de suite
        var tel = e.tel || 0.11; ent.swing = 0; ent.swingDur = tel + 0.34; ent.swingWf = tel / ent.swingDur; ent.swingN = (ent.swingN || 0) + 1;
        d = Math.hypot(ent.x - me.x, ent.z - me.z);
        if (e.tgt === me.id && me.alive) { FX.text(ent.x, T.height(ent.x, ent.z) + 2.6, ent.z, '!', '#ff5a4a', true); Sfx.at('vote', d, 0.15); }
        if (e.tel) ent.swingSnd = true; else Sfx.at(ent.p.form === 'wolf' ? 'claw' : 'swing', d, 0.3);
      }
      return;
    }
    if (k === 'roll') { ent = ents.pl[e.id]; if (ent) ent.roll = 0; return; }
    if (k === 'eat') { ent = ents.pl[e.id]; if (ent) ent.eatT = 0.6; return; }
    if (k === 'transform') {
      if (e.id === me.id) { me.howlT = 0; Sfx.play('transform'); Sfx.play('howl'); smokePuff(me.x, me.z, true); FX.shake(0.5); toast('🐺 Tu te transformes ! Griffe les villageois.', 'alert'); gather = null; }
      else if ((ent = ents.pl[e.id])) { ent.howl = 0; d = Math.hypot(ent.x - me.x, ent.z - me.z); Sfx.at('transform', d); Sfx.at('howl', d * 0.6); smokePuff(ent.x, ent.z, true); if (d < 16) FX.shake(0.35); }
      else if (G.phase === 'night') Sfx.play('howl', 0.22, 4);
      return;
    }
    if (k === 'revert') { if (e.id === me.id) { Sfx.play('transform', 0.6); smokePuff(me.x, me.z, false); } else if ((ent = ents.pl[e.id])) { smokePuff(ent.x, ent.z, false); Sfx.at('transform', Math.hypot(ent.x - me.x, ent.z - me.z)); } return; }
    if (k === 'gstart') { if (gather) gather.dur = e.dur; return; }
    if (k === 'gstop') { gather = null; return; }
    if (k === 'gdone') { gather = null; if (e.got && e.got.length) { toast(e.got.join(', '), 'loot'); if (e.kind === 'tree' || e.kind === 'ore') Sfx.play('loot', 0.6); } return; }
    if (k === 'hitres') return;
    if (k === 'obj') return objEvent(e);
    if (k === 'chest') { forgetChest(G.viewZone, e.i); o = rt.C.chests[e.i]; if (o) { o.x = e.x; o.z = e.z; o.y = T.height(e.x, e.z); o.open = false; rt.refreshChest(o); buildGrid(); } return; }
    if (k === 'struct') {
      o = { id: e.s.id, k: e.s.k, x: e.s.x, z: e.s.z, y: T.height(e.s.x, e.s.z), perm: e.s.perm, until: e.s.until };
      rt.C.structs.push(o); rt.addStruct(o); addGridObj(o, 0.95); Sfx.at('place', dist2me(o)); FX.burst(o.x, o.y + 0.3, o.z, { n: 14, color: 0xd9d2c0, speed: 2.5, up: 2, grav: 3, size: 0.24, life: 0.6 });
      return;
    }
    if (k === 'structDel') { for (var i = rt.C.structs.length - 1; i >= 0; i--) if (rt.C.structs[i].id === e.id) { o = rt.C.structs[i]; rt.removeStruct(o); FX.burst(o.x, o.y + 0.4, o.z, { n: 10, color: 0x777777, speed: 1.5, up: 2, grav: 1, size: 0.3, life: 1 }); rt.C.structs.splice(i, 1); buildGrid(); } return; }
    if (k === 'tomb') { o = { id: e.tb.id, k: 'tomb', x: e.tb.x, z: e.tb.z, y: T.height(e.tb.x, e.tb.z), from: e.tb.from, until: e.tb.until }; rt.C.tombs.push(o); rt.addTomb(o); return; }
    if (k === 'tombDel') { for (var j = rt.C.tombs.length - 1; j >= 0; j--) if (rt.C.tombs[j].id === e.id) { o = rt.C.tombs[j]; rt.group.remove(o._mesh); rt.C.tombs.splice(j, 1); if (e.by !== undefined) { Sfx.at('loot', dist2me(o)); FX.burst(o.x, o.y + 0.4, o.z, { n: 12, color: 0x8a7a66, speed: 2, up: 2.5, size: 0.2, life: 0.7 }); } } return; }
  }
  // un objet du monde change d'état (coupé, miné, ramassé, repoussé) : c'est l'hôte qui le dit, pour tout le monde
  function objEvent(e) {
    var C = rt.C, kind = e.kind, o = (kind === 'tree' ? C.trees : kind === 'ore' ? C.ores : kind === 'pickup' ? C.pickups : kind === 'bush' ? C.bushes : C.chests)[e.i];
    if (!o) return;
    var d = dist2me(o), mine = e.by === me.id, vol = mine ? 1 : clamp(1 - d / 30, 0, 1);
    if (e.on) {
      if (kind === 'ore') o.depleted = false; else o.alive = true;
      rt.refresh(o); if (rt.grow) rt.grow(o);
      return;
    }
    if (kind === 'tree') {
      o.alive = false; var wi = rt.wobs.indexOf(o); if (wi >= 0) rt.wobs.splice(wi, 1); o._wob = 0; rt.refresh(o);
      var fdir = e.dir || 0, fa = rt.fallTree(o, fdir), fh = 3.2 * o.s; if (vol > 0) Sfx.play('treefall', vol);
      fa.onLand = function () { var lx = o.x + Math.sin(fdir) * fh, lz = o.z + Math.cos(fdir) * fh; FX.burst(lx, T.height(lx, lz) + 0.5, lz, { n: 22, colors: o.snow ? [0xffffff, 0x2f7d4a] : [0x3f9a40, 0x66c058, 0x7a5335], speed: 3.5, up: 3, size: 0.22, life: 0.9, spread: 1.4 }); if (mine) FX.shake(0.3); };
    } else if (kind === 'ore') {
      o.depleted = true; o._wob = 0; rt.refresh(o);
      if (vol > 0) Sfx.play('orebreak', vol); if (mine) FX.shake(0.25);
      FX.burst(o.x, o.y + 1.1, o.z, { n: 22, colors: [D.ORE_COLOR[o.ore], 0xffffff], glow: true, speed: 4.5, up: 4, size: 0.2, life: 0.8, spread: 0.8 }); FX.burst(o.x, o.y + 0.7, o.z, { n: 10, color: 0x8f8f95, speed: 3, up: 3, size: 0.2, life: 0.7 });
    } else if (kind === 'pickup') {
      o.alive = false; rt.refresh(o); if (vol > 0) Sfx.play('pick', vol);
      FX.burst(o.x, o.y + 0.3, o.z, { n: 6, color: o.k === 'branche' ? 0x8a6240 : 0xb0b0b6, speed: 1.8, up: 2.6, size: 0.12, life: 0.5 });
    } else if (kind === 'bush') {
      o.alive = false; rt.refresh(o); rt.wobble(o, 1); if (vol > 0) { Sfx.play('rustle', vol); Sfx.play('pick', vol); }
      FX.burst(o.x, o.y + 0.7, o.z, { n: 12, colors: [0xd4203f, 0x3a8a36, 0x4a9e42], speed: 2.2, up: 2.8, size: 0.13, life: 0.6, spread: 0.8 });
    } else if (kind === 'chest') {
      o.open = true; rt.refreshChest(o); forgetChest(G.viewZone, e.i); if (vol > 0) Sfx.play('chest', vol);
      FX.burst(o.x, o.y + 0.7, o.z, { n: 26, colors: [0xffe07a, 0xfff6c8, 0xffb830], glow: true, speed: 2.4, up: 4.5, grav: 5, size: 0.13, life: 1.1, spread: 0.5 });
    }
  }
  // Coffres aperçus : la carte les montre par zone ; un petit tintement quand on passe à moins de 20 m d'un coffre fermé
  function forgetChest(zid, i) { var s = G.chestSeen && G.chestSeen[zid]; if (s) delete s[i]; }
  function chestHints() {
    if (!rt) return;
    var seen = (G.chestSeen = G.chestSeen || {}), zs = seen[G.viewZone] || (seen[G.viewZone] = {});
    rt.C.chests.forEach(function (o, i) {
      if (o.open) { o._near = false; delete zs[i]; return; }
      var d = Math.hypot(o.x - me.x, o.z - me.z);
      if (d < 45) zs[i] = true;
      if (d < 20 && !o._near) { o._near = true; Sfx.play('twinkle', 0.7); }
      else if (d > 28) o._near = false;
    });
  }
  function smokePuff(x, z, red) { FX.burst(x, T.height(x, z) + 1.2, z, { n: 28, colors: [0x23262f, 0x3d4250, red ? 0xff3a2a : 0xffffff], speed: 4, up: 3, size: 0.26, life: 0.8 }); }

  // ---------- Chargement d'une zone (contenu fourni par l'hôte) ----------
  function loadZone(m) {
    if (rt) Render.disposeZone(rt);
    ents = { an: {}, pl: {} };
    zone = G.world.zones[m.id]; G.viewZone = m.id;
    zone.visited = true; zone.known = true;
    zone.neighbors.forEach(function (n) { G.world.zones[n].known = true; });
    G.world.zones.forEach(function (z) { z.brume = m.brume.indexOf(z.id) >= 0; });
    T = LR.terrainOf(G.world, zone);
    var c = m.content;
    ['trees', 'pickups', 'bushes', 'ores', 'chests', 'animals', 'structs', 'tombs', 'huts'].forEach(function (key) { c[key].forEach(function (o) { o.y = T.height(o.x, o.z); }); });
    c.chestSpots = [];
    zone.content = c;
    rt = Render.buildZone(G.world, zone);
    buildGrid();
    rt.refreshAll();
    me.model = null;
    if (me.alive) {
      me.zone = m.id; me.model = Mdl.stickman(me.color, me.hat); rt.group.add(me.model.root);
      if (m.spawn) { me.x = m.x; me.z = m.z; arriveFx(); }
    }
    gather = null; me.mapLock = false; lastSent.x = 1e9;
    if (LR.UI && LR.UI.onZone) LR.UI.onZone(m.id);
  }
  function arriveFx() {
    // on bouge tout de suite ; actions bloquées 0,5 s ; protection 3 s, perdue dès qu'on attaque
    me.arrive = 0.5; me.shield = 3; me.borderCd = 6; me.vx = me.vz = 0;
    var by = cam.yaw, bs = -1;
    for (var q = 0; q < 10; q++) {
      var yw = q / 10 * 6.283, cx = me.x + Math.sin(yw) * 7.4, cz = me.z + Math.cos(yw) * 7.4, md = 99;
      rt.C.huts.forEach(function (h) { md = Math.min(md, Math.hypot(h.x - cx, h.z - cz) - 2.6 * h.s, Math.hypot(h.x - (me.x + cx) / 2, h.z - (me.z + cz) / 2) - 2.6 * h.s); });
      rt.C.trees.forEach(function (tr) { if (tr.alive) md = Math.min(md, Math.hypot(tr.x - cx, tr.z - cz) + 1); });
      rt.C.structs.forEach(function (st) { md = Math.min(md, Math.hypot(st.x - cx, st.z - cz), Math.hypot(st.x - (me.x + cx) / 2, st.z - (me.z + cz) / 2)); });
      if (md > bs) { bs = md; by = yw; }
    }
    cam.yaw = by; camPos = null;
    FX.burst(me.x, T.height(me.x, me.z) + 1, me.z, { n: 14, colors: [0xffffff, 0xffe9a0], glow: true, speed: 2.2, up: 2.5, grav: 2, size: 0.14, life: 0.8 });
  }

  function buildGrid() {
    grid = {};
    function add(o, r) { var k = Math.floor(o.x / 8) + ',' + Math.floor(o.z / 8); (grid[k] = grid[k] || []).push({ o: o, x: o.x, z: o.z, r: r }); }
    rt.C.trees.forEach(function (t) { add(t, 0.42 * t.s); });
    rt.C.ores.forEach(function (o) { add(o, 0.95 * o.s); });
    rt.C.huts.forEach(function (h) { add(h, 2.3 * h.s); });
    rt.C.structs.forEach(function (s) { add(s, 0.95); });
    rt.C.chests.forEach(function (c) { add(c, 0.6); });
  }
  function addGridObj(o, r) { var k = Math.floor(o.x / 8) + ',' + Math.floor(o.z / 8); (grid[k] = grid[k] || []).push({ o: o, x: o.x, z: o.z, r: r }); }
  function blockedAt(x, z, rad) {
    var cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) {
      var l = grid[(cx + dx) + ',' + (cz + dz)]; if (!l) continue;
      for (var i = 0; i < l.length; i++) {
        var ob = l[i]; if (ob.o.alive === false || ob.o.depleted || ob.o.dead) continue;
        if (Math.hypot(x - ob.x, z - ob.z) < ob.r + rad) return true;
      }
    }
    return false;
  }
  function pushOut(e, rad) {
    var cx = Math.floor(e.x / 8), cz = Math.floor(e.z / 8);
    for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) {
      var l = grid[(cx + dx) + ',' + (cz + dz)]; if (!l) continue;
      for (var i = 0; i < l.length; i++) {
        var ob = l[i]; if (ob.o.alive === false || ob.o.depleted) continue;
        var ddx = e.x - ob.x, ddz = e.z - ob.z, d = Math.hypot(ddx, ddz), m = ob.r + rad;
        if (d < m && d > 0.001) { e.x += ddx / d * (m - d); e.z += ddz / d * (m - d); }
      }
    }
  }
  function tryPlace(e, nx, nz, o) {
    var rad = (o && o.rad) || 0.35, edge = o && o.edge !== undefined ? o.edge : 6;
    var a = Math.atan2(nz, nx), rb = T.radiusAt(a) - edge;
    if (Math.hypot(nx, nz) > rb) return false;
    var h0 = T.height(e.x, e.z), h1 = T.height(nx, nz), dist = Math.hypot(nx - e.x, nz - e.z) || 1e-4;
    var wet = h0 < -0.7 && h1 < -0.7;                      // on nage : le relief du fond ne compte pas
    if (!wet && (h1 - h0) / dist > 1.3) return false;
    if (!(o && o.water) && h1 < -0.7) return false;
    if (T.inLava(nx, nz) && !(o && o.lava)) return false;
    e.x = nx; e.z = nz; pushOut(e, rad);
    return true;
  }
  function moveSlide(e, dx, dz, o) {
    var ox = e.x, oz = e.z;
    if (!tryPlace(e, ox + dx, oz + dz, o)) {
      // contre un obstacle rond (arbre, rocher), les axes x/z bloquent souvent tous les deux : on essaie de contourner
      var ok = false, ang = [0.52, -0.52, 1.05, -1.05];
      for (var q = 0; q < ang.length && !ok; q++) {
        var cs = Math.cos(ang[q]), sn = Math.sin(ang[q]), f = q < 2 ? 0.9 : 0.6;
        ok = tryPlace(e, ox + (dx * cs - dz * sn) * f, oz + (dx * sn + dz * cs) * f, o);
      }
      if (!ok && !tryPlace(e, ox + dx, oz, o)) tryPlace(e, ox, oz + dz, o);
    }
    return Math.hypot(e.x - ox, e.z - oz);
  }

  // ---------- Entités affichées (autres joueurs, bots, faune) : interpolées entre deux instantanés ----------
  function addEnt(p, r) {
    var m = Mdl.stickman(p.color, p.hat), sp = Mdl.nameSprite(p.name, '#' + ('000000' + D.LOOK_COLORS[p.color].toString(16)).slice(-6));
    sp.position.y = 2.35; m.root.add(sp);
    var e = ents.pl[p.id] = { p: p, model: m, sprite: sp, x: r[1], z: r[2], yaw: r[3], tx: r[1], tz: r[2], tyaw: r[3], fl: 0, amt: 0, phase: Math.random() * 6, swing: -1, roll: -1, howl: -1, hurtA: 0, eatT: 0, miss: 0, stepN: 0 };
    m.root.position.set(e.x, Math.max(T.height(e.x, e.z), -0.7), e.z);
    rt.group.add(m.root);
    return e;
  }
  function removeEnt(e) { if (rt) rt.group.remove(e.model.root); delete ents.pl[e.p.id]; }
  function addAnimal(r) {
    var a = rt.C.animals[r[0]]; if (!a) return null;
    var def = D.ANIMALS[a.kind], m = Mdl.animal(a.kind);
    var e = ents.an[r[0]] = { i: r[0], obj: a, model: m, kind: a.kind, def: def, x: r[1], z: r[2], yaw: r[3], tx: r[1], tz: r[2], tyaw: r[3], fl: 0, hp: r[5], amt: 0, phase: Math.random() * 6, atk: 0, leap: 0, leapT: 0.4, flash: 0 };
    a.dead = false;
    m.root.position.set(e.x, T.height(e.x, e.z), e.z); rt.group.add(m.root);
    return e;
  }
  function removeAnimal(e) { if (rt) rt.group.remove(e.model.root); delete ents.an[e.i]; }
  // Les autres joueurs et les animaux sont affichés 100 ms dans le passé, entre deux instantanés reçus :
  // le mouvement est régulier (vitesse constante entre deux points) au lieu de rattraper par à-coups.
  var INTERP = 0.1;
  function clock() { return performance.now() / 1000; }
  function snap(e, x, z, yaw) {
    var b = e.buf || (e.buf = []), t = clock(), last = b[b.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) > 12) b.length = 0;              // téléportation : on ne glisse pas à travers la carte
    b.push({ t: t, x: x, z: z, yaw: yaw }); if (b.length > 8) b.shift();
  }
  function glide(e, dt) {
    var ox = e.x, oz = e.z, b = e.buf;
    if (b && b.length) {
      var rtm = clock() - INTERP;
      while (b.length > 2 && b[1].t <= rtm) b.shift();
      var a = b[0], c = b[1];
      if (c && a.t <= rtm) {
        var f = Math.min(1, (rtm - a.t) / Math.max(0.001, c.t - a.t));
        e.x = a.x + (c.x - a.x) * f; e.z = a.z + (c.z - a.z) * f;
        e.yaw += angDiff(e.yaw, a.yaw + angDiff(a.yaw, c.yaw) * f) * Math.min(1, dt * 18);
      } else if (!c || rtm < a.t) {
        var tgt = c && rtm < a.t ? a : b[b.length - 1], k = Math.min(1, dt * 11);
        e.x += (tgt.x - e.x) * k; e.z += (tgt.z - e.z) * k; e.yaw += angDiff(e.yaw, tgt.yaw) * Math.min(1, dt * 10);
      }
      if (Math.hypot(e.x - ox, e.z - oz) > 12) { ox = e.x; oz = e.z; }
      return Math.hypot(e.x - ox, e.z - oz);
    }
    var k2 = Math.min(1, dt * 11);
    if (Math.hypot(e.tx - e.x, e.tz - e.z) > 12) { e.x = e.tx; e.z = e.tz; } else { e.x += (e.tx - e.x) * k2; e.z += (e.tz - e.z) * k2; }
    e.yaw += angDiff(e.yaw, e.tyaw) * Math.min(1, dt * 10);
    return Math.hypot(e.x - ox, e.z - oz);
  }
  function updateAnimals(dt) {
    for (var i in ents.an) {
      var e = ents.an[i], moved = glide(e, dt), fl = e.fl;
      if (e.atk > 0) e.atk -= dt; if (e.leap > 0) e.leap -= dt; if (e.flash > 0) e.flash -= dt;
      tickBar(e, e.hp / 100, dt);
      e.amt += (((fl & 1) || moved > 0.004 ? 1 : 0) - e.amt) * Math.min(1, dt * 8);
      e.phase += moved * 2.2;
      var y = T.height(e.x, e.z), lp = e.leap > 0 ? 1 - e.leap / e.leapT : 0, wind = !!(fl & 2);
      if (e.kind === 'croco') y = Math.max(y, -0.35);
      e.model.root.position.set(e.x, y + (e.leap > 0 ? Math.sin(lp * Math.PI) * 0.9 : 0), e.z); e.model.root.rotation.y = e.yaw;
      e.model.root.scale.set(1, wind ? 0.78 : 1, wind ? 1.1 : 1);
      e.model.pose(e.phase, e.leap > 0 ? 1 : e.amt, G.time, e.leap > 0 ? 0.5 : e.atk > 0.75 ? 1 - (e.atk - 0.75) / 0.4 : 0);
      if (e.def.hostile === 2 && (fl & 16)) { var d = dist2me(e); if (d < 20) Sfx.at('growl', d, 2.6); }
      if (e.flash > 0 && !wind) e.model.root.scale.setScalar(1.08);
    }
  }
  function updateEnts(dt) {
    var night = G.phase === 'night', v = viewPos();
    for (var id in ents.pl) {
      var e = ents.pl[id], p = e.p;
      if (e.dying >= 0) {
        // le corps s'effondre, reste un instant au sol, puis part en fumée
        e.dying += dt;
        var mdd = e.model; mdd.root.position.set(e.x, Math.max(T.height(e.x, e.z), -0.7), e.z); mdd.root.rotation.y = e.yaw;
        mdd.pose({ phase: e.phase, amt: 0, t: G.time, swing: -1, roll: -1, howl: -1, hurt: Math.max(0, 1 - e.dying * 2), dead: Math.min(1, e.dying / 0.45) });
        if (e.dying > 1.7) { FX.burst(e.x, T.height(e.x, e.z) + 0.6, e.z, { n: 18, colors: [0x555a66, 0x2a2d36, 0xffffff], speed: 2.4, up: 2.6, size: 0.22, life: 0.9 }); Sfx.at('poof', Math.hypot(e.x - v.x, e.z - v.z)); removeEnt(e); }
        continue;
      }
      var moved = glide(e, dt), fl = e.fl, wolf = p.form === 'wolf';
      tickBar(e, p.hp / 100, dt);
      e.amt += (((fl & F.MOVE) && moved > 0.003 ? 1 : 0) - e.amt) * Math.min(1, dt * 8);
      e.phase += moved * 1.5;
      var m = e.model;
      m.setForm(wolf ? 'wolf' : 'human'); m.setGear(p.gear);
      var gk = (fl & F.GT) ? 'tree' : (fl & F.GO) ? 'ore' : (fl & F.GL) ? 'low' : null;
      m.setHeld(wolf ? null : gk === 'tree' ? 'hache' : gk === 'ore' ? 'pioche' : p.weapon >= 0 ? 'epee' : null, Math.max(0, p.weapon));
      var swim = !!(fl & F.SWIM) || T.height(e.x, e.z) < -0.7, y = Math.max(T.height(e.x, e.z), -0.7);
      m.root.position.set(e.x, y - (swim ? 0.25 : 0), e.z); m.root.rotation.y = e.yaw;
      // coups : soit un coup annoncé (humain), soit un combat en cours (bot)
      // coups : seulement ceux annoncés par l'hôte (plus de moulinet continu)
      var swing = -1;
      if (e.swing >= 0) {
        e.swing += dt / (e.swingDur || 0.45); if (e.swing >= 1) e.swing = -1; swing = e.swing;
        if (e.swingSnd && e.swing >= (e.swingWf || 0.25)) { e.swingSnd = false; Sfx.at(wolf ? 'claw' : 'swing', Math.hypot(e.x - v.x, e.z - v.z), 0.05); }
      }
      if (e.roll >= 0) { e.roll += dt / 0.34; if (e.roll >= 1) e.roll = -1; }
      if (e.howl >= 0) { e.howl += dt / 1.7; if (e.howl >= 1) e.howl = -1; }
      if (e.hurtA > 0) e.hurtA -= dt * 3.5; if (e.eatT > 0) e.eatT -= dt;
      m.pose({ phase: e.phase, amt: e.amt, t: G.time, swing: swing, wf: e.swingWf || 0.25, side: (e.swingN || 0) % 2, gather: gk, gp: (G.time * 1.5 + p.id) % 1,
        sprint: !!(fl & F.SPRINT), swim: swim, roll: e.roll, hurt: Math.max(0, e.hurtA), howl: e.howl, eat: Math.max(0, e.eatT) });
      var dm = Math.hypot(e.x - v.x, e.z - v.z), bsn = Math.floor(e.phase / Math.PI);
      if (bsn !== e.stepN && e.amt > 0.5) { e.stepN = bsn; if (wolf) Sfx.at('stepWolf', dm * 0.8); else if (dm < 10) Sfx.play('step', 0.25 * (1 - dm / 10), 0.08); }
      e.sprite.visible = (!night || dm < 7) && !wolf;
    }
  }

  function findInteract() {
    var best = null, bs = 1e9, fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), C = rt.C;
    function consider(o, rr, info) {
      var dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz);
      if (d > rr) return;
      var dot = (dx * fx + dz * fz) / (d || 1), score = d - dot * 1.2;
      if (dot < -0.2 && d > 1.4) return;
      if (score < bs) { bs = score; best = info; best.o = o; best.d = d; }
    }
    var i, o;
    if (me.form === 'wolf') return null;
    var axe = Inv.bestTool(me, 'hache'), pk = Inv.toolTier(me, 'pioche'), pkT = Inv.bestTool(me, 'pioche');
    for (i = 0; i < C.trees.length; i++) { o = C.trees[i]; if (!o.alive) continue; if (Math.abs(o.x - me.x) > 3.4 || Math.abs(o.z - me.z) > 3.4) continue; consider(o, 2.2 + 0.4 * o.s, axe ? { k: 'tree', label: 'Couper', ok: true } : { k: 'tree', label: 'Arbre : il faut une hache', ok: false }); }
    for (i = 0; i < C.ores.length; i++) {
      o = C.ores[i]; if (o.depleted) continue;
      if (Math.abs(o.x - me.x) > 3.6 || Math.abs(o.z - me.z) > 3.6) continue;
      var need = D.ORE[o.ore].minTool, okp = pkT && pk >= need, lab = okp ? 'Miner ' + o.ore : o.ore.charAt(0).toUpperCase() + o.ore.slice(1) + ' : pioche en ' + D.TOOL_LABEL[need] + ' requise';
      consider(o, 2.5 + 0.4 * o.s, { k: 'ore', label: lab, ok: !!okp });
    }
    for (i = 0; i < C.pickups.length; i++) { o = C.pickups[i]; if (!o.alive) continue; if (Math.abs(o.x - me.x) > 2.6 || Math.abs(o.z - me.z) > 2.6) continue; consider(o, 2.2, { k: o.k, label: o.k === 'caillou' ? 'Ramasser un caillou' : 'Ramasser des branches', ok: true }); }
    for (i = 0; i < C.bushes.length; i++) { o = C.bushes[i]; if (!o.alive) continue; if (Math.abs(o.x - me.x) > 2.8 || Math.abs(o.z - me.z) > 2.8) continue; consider(o, 2.3, { k: 'bush', label: 'Cueillir des baies', ok: true }); }
    for (i = 0; i < C.chests.length; i++) { o = C.chests[i]; if (o.open) continue; consider(o, 2.5, { k: 'chest', label: 'Ouvrir le coffre', ok: true }); }
    for (i = 0; i < C.tombs.length; i++) { o = C.tombs[i]; consider(o, 2.5, { k: 'tomb', label: 'Fouiller la tombe de ' + o.from, ok: true }); }
    for (i = 0; i < C.structs.length; i++) { o = C.structs[i]; consider(o, 3.2, { k: 'station', label: o.k === 'forge' ? 'Utiliser la forge' : 'Utiliser le feu', ok: true }); }
    return best;
  }

  // aide à la visée : le coup part vers la cible la plus proche à moins de 3,5 m (indispensable au tactile)
  function aimAssist() {
    var best = null, bd = 3.5, id;
    for (id in ents.pl) {
      var b = ents.pl[id];
      if (!b.p.alive || (me.camp === 'loups' && me.knows[b.p.id] === 'loup')) continue;
      var d = Math.hypot(b.x - me.x, b.z - me.z); if (d < bd) { bd = d; best = b; }
    }
    Object.keys(ents.an).forEach(function (ai) { var a = ents.an[ai]; var d2 = Math.hypot(a.x - me.x, a.z - me.z) - a.def.size * 0.3; if (d2 < bd) { bd = d2; best = a; } });
    if (best) me.turnTo = Math.atan2(best.x - me.x, best.z - me.z);
    return best;
  }
  P.aimAssist = aimAssist;
  // barre de vie affichée quelques secondes au-dessus d'une cible touchée
  function showBar(e, ratio, y) {
    if (!e.bar) {
      var g = new THREE.Group(), bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x14161b, depthTest: false, transparent: true, opacity: 0.85 })), fg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff5a4a, depthTest: false }));
      bg.scale.set(1.12, 0.15, 1); bg.renderOrder = 998; fg.renderOrder = 999; g.add(bg); g.add(fg);
      e.bar = { g: g, fg: fg }; e.model.root.add(g);
    }
    e.bar.g.position.y = y; e.bar.g.visible = true; e.barT = 4; tickBar(e, ratio, 0);
  }
  function tickBar(e, ratio, dt) {
    if (!e.bar || !(e.barT > 0)) return;
    e.barT -= dt; if (e.barT <= 0) { e.bar.g.visible = false; return; }
    var r = clamp(ratio, 0.02, 1); e.bar.fg.scale.set(1.04 * r, 0.09, 1); e.bar.fg.center.set(0.5 / r, 0.5);
    e.bar.fg.material.color.setHex(r > 0.5 ? 0x6fdc6f : r > 0.25 ? 0xffc34a : 0xff5a4a);
  }

  // ---------- Actions du joueur (intentions envoyées à l'hôte) ----------
  function stationNear() {
    var f = { forge: false, fire: false };
    rt.C.structs.forEach(function (s) { if (Math.hypot(s.x - me.x, s.z - me.z) < 4.8) { if (s.k === 'forge') { f.forge = true; f.fire = true; } else f.fire = true; } });
    return f;
  }
  P.station = function () { return rt ? stationNear() : { forge: false, fire: false }; };
  function startGather(it) {
    var o = it.o, dur, kind = it.k === 'caillou' || it.k === 'branche' ? 'pickup' : it.k, idx;
    if (kind === 'tree') { var ax = Inv.bestTool(me, 'hache'); dur = D.TREE.time / D.TOOL_SPEED[D.ITEMS[ax.id].tier]; idx = rt.C.trees.indexOf(o); }
    else if (kind === 'ore') { var pk = Inv.bestTool(me, 'pioche'); dur = D.ORE[o.ore].hard / D.TOOL_SPEED[D.ITEMS[pk.id].tier]; idx = rt.C.ores.indexOf(o); }
    else if (kind === 'bush') { dur = D.BUSH.time; idx = rt.C.bushes.indexOf(o); }
    else if (kind === 'chest') { dur = 0.7; idx = rt.C.chests.indexOf(o); }
    else if (kind === 'tomb') { dur = 0.8; idx = o.id; }
    else { dur = D.PICK.time; idx = rt.C.pickups.indexOf(o); }
    gather = { o: o, k: kind, t: 0, dur: dur, x: me.x, z: me.z, gp: 0 };
    me.yaw = Math.atan2(o.x - me.x, o.z - me.z);
    flushMove(true);
    send({ t: 'gather', k: kind, i: idx });
  }
  P.action = function () {
    if (!me.alive || mode() !== 'play' || !rt || me.arrive > 0) return;
    if (gather) { gather = null; send({ t: 'gcancel' }); return; }
    var it = findInteract();
    if (!it) return;
    if (it.k === 'station') { LR.UI.openBag('craft'); return; }
    if (!it.ok) { toast(it.label, 'warn'); return; }
    startGather(it);
  };
  P.attack = function () {
    if (!me.alive || me.atkCd > 0 || me.arrive > 0 || mode() !== 'play' || me.rollT > 0 || !rt) return;
    if (G.phase === 'assembly') { toast('⚔️ Combat interdit pendant l\'assemblée : attends l\'ouverture des portes.', 'warn'); Sfx.play('error'); me.atkCd = 0.5; return; }
    if (gather) send({ t: 'gcancel' });
    gather = null; me.shield = 0;
    aimAssist();
    var wolf = me.form === 'wolf';
    me.atkCd = R.hitInterval(me) + 0.03; me.swing = 0; me.swingN++; Sfx.play(wolf ? 'claw' : 'swing');
    flushMove(true);
    send({ t: 'atk', yaw: me.turnTo !== undefined && me.turnTo !== null ? me.turnTo : me.yaw });
  };
  function impact(x, z, size, dmg) {
    var y = T.height(x, z) + size * 0.6;
    FX.burst(x, y, z, { n: 9, colors: [0xffffff, 0xffe9a0, 0xff8a5a], glow: true, speed: 4, up: 2.5, size: 0.13, life: 0.3 });
    if (dmg >= 0.5) FX.text(x, y + size * 0.6 + 0.4, z, '' + Math.round(dmg), '#ffe9a0');
    Sfx.play('hit', 1, 0.04); FX.shake(0.16); FX.stop(0.07); FX.haptic(18);
    FX.kick(x - me.x, z - me.z, 0.12);
  }
  P.dodge = function () {
    if (!me.alive || me.dodgeCd > 0 || me.stamina < 22 || mode() !== 'play' || me.arrive > 0 || !rt) return;
    Sfx.play('dodge'); FX.burst(me.x, T.height(me.x, me.z) + 0.15, me.z, { n: 8, color: 0xd9d2c0, speed: 2, up: 1.2, grav: 2, size: 0.2, life: 0.5 });
    me.stamina -= 22; me.dodgeCd = 0.9; me.rollT = 0.34; gather = null;
    var ix = P.input.mx, iz = P.input.mz, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    var dx = -s * iz + c * ix, dz = -c * iz - s * ix;
    if (Math.hypot(dx, dz) < 0.1) { dx = Math.sin(me.yaw); dz = Math.cos(me.yaw); }
    var l = Math.hypot(dx, dz); me.rvx = dx / l; me.rvz = dz / l;
    send({ t: 'dodge' });
  };
  P.eat = function () {
    if (!me.alive || me.eatCd > 0) return;
    if (!Inv.bestFood(me)) { Sfx.play('error'); toast('Plus de nourriture.', 'warn'); return; }
    me.eatCd = 0.8; send({ t: 'eat' });
  };
  P.transform = function () { if (me.alive && me.camp === 'loups') send({ t: 'tf' }); };
  P.power = function (id) { if (me.alive) send({ t: 'power', id: id }); };
  P.travelTo = function (zid) { me.mapLock = true; flushMove(true); send({ t: 'travel', to: zid }); setTimeout(function () { if (me && zone && zone.id !== zid) me.mapLock = false; }, 1500); };
  P.effects = function () { return me && me.fxAll ? me.fxAll : []; };

  function flushMove(force) {
    if (!me.alive || !rt) return;
    var swim = T.height(me.x, me.z) < -0.7, f = (me.sprinting ? 1 : 0) | (swim ? 2 : 0) | (me.rollT > 0 ? 4 : 0);
    if (!force && Math.abs(me.x - lastSent.x) < 0.01 && Math.abs(me.z - lastSent.z) < 0.01 && Math.abs(angDiff(me.yaw, lastSent.yaw)) < 0.05 && f === lastSent.f) return;
    lastSent.x = me.x; lastSent.z = me.z; lastSent.yaw = me.yaw; lastSent.f = f;
    send({ t: 'mv', x: Math.round(me.x * 100) / 100, z: Math.round(me.z * 100) / 100, yaw: Math.round(me.yaw * 100) / 100, f: f });
  }

  function updatePlayer(dt) {
    var st = R.statsOf(me), md = mode(), wolf = me.form === 'wolf', mods = R.mods(G, me), frozen = G.phase === 'council';
    me.atkCd -= dt; me.dodgeCd -= dt; me.eatCd -= dt; me.borderCd -= dt; if (me.arrive > 0) me.arrive -= dt; if (me.shield > 0) me.shield -= dt; if (me.hurtFlash > 0) me.hurtFlash -= dt;
    if (me.swing >= 0) { me.swing += dt / 0.45; if (me.swing >= 1) me.swing = -1; }
    // déplacement prédit localement ; l'hôte borne la vitesse et corrige si besoin
    var ix = 0, iz = 0, moved = 0, sprint = false;
    if (md === 'play' && !me.mapLock && !frozen) { ix = P.input.mx; iz = P.input.mz; }
    var l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; l = 1; }
    var swimming = T.height(me.x, me.z) < -0.7;
    var maxStam = st.endu * mods.endu;      // st.endu vaut déjà 100 + les bonus d'armure (ce n'est pas un multiplicateur)
    if (me.stamina <= 0.5) me.winded = true; else if (me.stamina >= maxStam * D.SPRINT_MIN) me.winded = false;
    // au tactile, le sprint ne part qu'après une demi-seconde stick au bord (plus de sprint par accident)
    me.edgeT = P.input.touch && l > 0.93 ? (me.edgeT || 0) + dt : 0;
    var yaw0 = me.yaw, vx0 = me.vx || 0, vz0 = me.vz || 0;
    if (me.rollT > 0) {
      me.rollT -= dt; moved = moveSlide(me, me.rvx * 11 * dt, me.rvz * 11 * dt, { rad: 0.35, water: true, edge: 0 });
      me.vx = me.rvx * BASE_SPEED; me.vz = me.rvz * BASE_SPEED;      // on sort de la roulade au pas, pas lancé à pleine vitesse
    } else {
      // vitesse voulue, atteinte avec une accélération (départ en ~0,15 s, arrêt en ~0,1 s) : le personnage a du poids
      var wx = 0, wz = 0;
      if (l > 0.05) {
        sprint = (P.input.sprint || me.edgeT > 0.5) && me.stamina > 0 && !me.winded && !swimming;
        var sp = BASE_SPEED * (1 + st.spd) * (sprint ? SPRINT : 1) * mods.speed * (swimming ? 0.6 : 1);
        var s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), dx = -s * iz + c * ix, dz = -c * iz - s * ix, dl = Math.hypot(dx, dz) || 1;
        wx = dx / dl * sp * l; wz = dz / dl * sp * l;
        var ty = Math.atan2(dx, dz); if (!(me.swing >= 0 && me.turnTo != null)) me.yaw += angDiff(me.yaw, ty) * Math.min(1, dt * 14);
      }
      var ddx = wx - vx0, ddz = wz - vz0, dd = Math.hypot(ddx, ddz), acc = (Math.hypot(wx, wz) >= Math.hypot(vx0, vz0) ? 30 : 42) * dt;
      if (dd > acc) { ddx *= acc / dd; ddz *= acc / dd; }
      me.vx = vx0 + ddx; me.vz = vz0 + ddz;
      if (Math.abs(me.vx) + Math.abs(me.vz) > 0.01) {
        var px = me.x, pz = me.z;
        moved = moveSlide(me, me.vx * dt, me.vz * dt, { rad: 0.35, water: true, edge: 0 });
        if (dt > 0) { me.vx = (me.x - px) / dt; me.vz = (me.z - pz) / dt; }      // contre un mur, la vitesse tombe vraiment
      } else me.vx = me.vz = 0;
      me.phase += moved * (wolf ? 1.15 : 1.45);
      if (moved > 0 && gather && Math.hypot(me.x - gather.x, me.z - gather.z) > 0.7) { gather = null; send({ t: 'gcancel' }); }
    }
    // inclinaison : vers l'avant quand on accélère et qu'on court, dans le virage quand on tourne
    var spd = Math.hypot(me.vx, me.vz), fwdA = dt > 0 ? ((me.vx - vx0) * Math.sin(me.yaw) + (me.vz - vz0) * Math.cos(me.yaw)) / dt : 0;
    var turn = dt > 0 ? angDiff(yaw0, me.yaw) / dt : 0, lq = Math.min(1, dt * 10);
    me.lean = (me.lean || 0) + (clamp(spd * 0.018 + fwdA * 0.004, -0.12, 0.2) * (me.rollT > 0 || swimming ? 0 : 1) - (me.lean || 0)) * lq;
    me.bank = (me.bank || 0) + (clamp(-turn * spd * 0.012, -0.22, 0.22) * (me.rollT > 0 || swimming ? 0 : 1) - (me.bank || 0)) * lq;
    // recul reçu (envoyé par l'hôte avec le coup) et rotation rapide vers la cible de la visée assistée
    if (me.kbx || me.kbz) {
      var kq = Math.min(1, dt * 14); moved += moveSlide(me, me.kbx * kq, me.kbz * kq, { rad: 0.35, water: true, edge: 0 });
      me.kbx *= 1 - kq; me.kbz *= 1 - kq; if (Math.abs(me.kbx) + Math.abs(me.kbz) < 0.01) me.kbx = me.kbz = 0;
    }
    if (me.turnTo != null) { me.yaw += angDiff(me.yaw, me.turnTo) * Math.min(1, dt * 35); if (me.swing < 0) me.turnTo = null; }
    if (sprint) me.stamRest = 0.8; else if (me.stamRest > 0) me.stamRest -= dt;
    me.stamina = clamp(me.stamina + (sprint ? -D.SPRINT_DRAIN : me.stamRest > 0 ? 0 : 16 * mods.stamRegen * (maxStam / 100)) * dt, 0, maxStam);
    P.hud.maxStam = maxStam; P.hud.winded = me.winded;
    me.moveAmt += ((moved > 0.0005 ? 1 : 0) - me.moveAmt) * Math.min(1, dt * 10);
    me.sprinting = sprint;
    mvAcc += dt; if (mvAcc >= 0.1) { mvAcc = 0; flushMove(false); }
    // récolte : la barre avance localement, le butin vient de l'hôte
    P.hud.gather = 0;
    if (gather) {
      var per = gather.k === 'tree' ? 0.62 : 0.7, gp0 = (gather.t / per) % 1;
      gather.t += dt; P.hud.gather = Math.min(1, gather.t / gather.dur);
      var gp1 = (gather.t / per) % 1; gather.gp = gp1;
      if ((gather.k === 'tree' || gather.k === 'ore') && gp0 < 0.57 && gp1 >= 0.57 && gather.t < gather.dur) {
        var go = gather.o, hx = go.x + (me.x - go.x) * 0.35, hz = go.z + (me.z - go.z) * 0.35;
        rt.wobble(go, 1); FX.shake(0.1);
        if (gather.k === 'tree') { Sfx.play('chop'); FX.burst(hx, go.y + 1.1, hz, { n: 7, colors: [0xc9a573, 0x7a5335, 0x9a7048], speed: 2.6, up: 2.4, size: 0.12, life: 0.5 }); if (Math.random() < 0.6) FX.burst(go.x, go.y + 3.2 * go.s, go.z, { n: 4, colors: go.snow ? [0xffffff] : [0x3f9a40, 0x66c058], speed: 1.2, up: 0.3, grav: 2.5, size: 0.16, life: 1.4, spread: 1.6 }); }
        else { Sfx.play('mine'); FX.burst(hx, go.y + 0.9, hz, { n: 6, colors: [D.ORE_COLOR[go.ore], 0xffffff], glow: true, speed: 3.4, up: 2.6, size: 0.1, life: 0.35 }); FX.burst(hx, go.y + 0.8, hz, { n: 4, color: 0x8f8f95, speed: 2.4, up: 2.4, size: 0.13, life: 0.5 }); }
      }
      if (gather.k === 'bush' && Math.floor(gather.t * 6) !== Math.floor((gather.t - dt) * 6)) { rt.wobble(gather.o, 0.6); Sfx.play('rustle', 0.6, 0.12); }
      if (gather.t > gather.dur + 1.5) gather = null;       // l'hôte n'a pas confirmé : on abandonne
    }
    // dangers (les dégâts sont appliqués par l'hôte, ici seulement l'affichage)
    var h = T.height(me.x, me.z);
    P.hud.swimming = swimming; P.hud.heat = !!(T.lava && (T.inLava(me.x, me.z) || T.heat(me.x, me.z))); P.hud.brume = !!zone.brume;
    // frontière : on ne change de zone qu'au bout d'un chemin (entrée directe dans la zone de la pancarte) ;
    // ailleurs, le bord de la zone arrête simplement le joueur (tryPlace), sans message
    var nearEx = T.exitAt(me.x, me.z, 15);
    P.hud.border = nearEx >= 0 ? G.world.zones[nearEx].name : '';
    if (nearEx >= 0 && me.borderCd <= 0 && !me.mapLock && md === 'play' && !frozen && G.phase !== 'council') {
      var ex = T.exitAt(me.x, me.z, 5);
      if (ex >= 0) {
        me.borderCd = 3;
        if (G.phase === 'assembly') toast('Les portes du village s\'ouvrent à la fin de l\'assemblée.', 'warn');
        else if (G.world.zones[ex].brume && !zone.brume) toast('☠️ La Brume a englouti ' + G.world.zones[ex].name + ' : ce chemin est fermé.', 'warn');
        else { me.mapLock = true; LR.UI.travelPath(ex); }
      }
    }
    acc10 += dt;
    if (acc10 > 0.1) { acc10 = 0; var it = findInteract(); P.hud.label = it ? it.label : null; P.hud.labelOk = it ? it.ok : true; P.hud.near = stationNear(); }
    // visuel
    var m = me.model;
    if (m) {
      m.setForm(wolf ? 'wolf' : 'human'); m.setGear(R.tiersOf(me));
      var ws = Inv.bestTool(me, gather && gather.k === 'ore' ? 'pioche' : gather && gather.k === 'tree' ? 'hache' : 'epee');
      m.setHeld(!wolf && ws ? D.ITEMS[ws.id].type : null, ws ? D.ITEMS[ws.id].tier : 0);
      var y = Math.max(h, -0.62);
      m.root.position.set(me.x, y - (swimming ? 0.25 : 0), me.z); m.root.rotation.order = 'YXZ'; m.root.rotation.set(me.lean || 0, me.yaw, me.bank || 0);
      if (me.hurtA > 0) me.hurtA -= dt * 3.5; if (me.eatT > 0) me.eatT -= dt; if (me.howlT >= 0) { me.howlT += dt / 1.7; if (me.howlT >= 1) me.howlT = -1; }
      if (!(FX.hitStop > 0)) m.pose({ phase: me.phase, amt: me.moveAmt, t: G.time, swing: me.swing, side: me.swingN % 2, gather: gather ? (gather.k === 'tree' ? 'tree' : gather.k === 'ore' ? 'ore' : 'low') : null, gp: gather ? gather.gp : 0,
        sprint: sprint, swim: swimming, bank: me.bank || 0, roll: me.rollT > 0 ? 1 - me.rollT / 0.34 : -1, hurt: Math.max(0, me.hurtA), eat: me.eatT, howl: me.howlT });
      var sn = Math.floor(me.phase / Math.PI);
      if (sn !== me.stepN && me.moveAmt > 0.4) {
        me.stepN = sn;
        var bio = T.biomeAt(me.x, me.z);
        if (swimming || h < -0.1) { Sfx.play('splash', swimming ? 0.8 : 0.5); FX.burst(me.x, 0.05, me.z, { n: 5, colors: [0xbfe6ff, 0xffffff], speed: 1.6, up: 2.4, size: 0.1, life: 0.4 }); }
        else {
          Sfx.play(wolf ? 'stepWolf' : bio === 'neige' ? 'stepSnow' : bio === 'desert' ? 'stepSand' : (bio === 'montagne' || bio === 'volcan') ? 'stepRock' : 'step', sprint || wolf ? 1 : 0.7);
          if (sprint || wolf) FX.burst(me.x - Math.sin(me.yaw) * 0.3, h + 0.08, me.z - Math.cos(me.yaw) * 0.3, { n: 3, color: bio === 'neige' ? 0xffffff : bio === 'desert' ? 0xe3c878 : bio === 'volcan' ? 0x5a4a4a : 0xb8c8a0, speed: 0.9, up: 1.1, grav: 2, size: 0.17, life: 0.45 });
        }
      }
      m.root.visible = true;
      if (me.shield > 0 && Math.floor(me.shield * 7) !== Math.floor((me.shield + dt) * 7)) FX.burst(me.x + (Math.random() - 0.5) * 0.8, y + 0.2, me.z + (Math.random() - 0.5) * 0.8, { n: 3, colors: [0xffffff, 0xffe9a0], glow: true, speed: 0.4, up: 2.2, grav: -0.5, size: 0.09, life: 0.7 });
    }
  }

  // ---------- Spectateur ----------
  P.nextSpectate = function () {
    var al = G.players.filter(function (p) { return p.alive && p.id !== me.id; });
    if (!al.length) return;
    var i = al.findIndex(function (p) { return p.id === me.spec; });
    me.spec = al[(i + 1) % al.length].id; send({ t: 'spec', id: me.spec });
  };
  P.spectateName = function () { var t = G.players[me.spec]; return t ? t.name : ''; };
  function updateSpectate() {
    if (me.model) { if (rt) rt.group.remove(me.model.root); me.model = null; }
    var t = G.players[me.spec];
    if (!t || !t.alive || !ents.pl[me.spec]) {
      // on suit quelqu'un de visible dans la zone regardée ; à défaut on demande à suivre un vivant
      var here = Object.keys(ents.pl); if (here.length && (!t || !t.alive)) me.spec = +here[0];
      else if (!t || !t.alive) { var al = G.players.filter(function (p) { return p.alive; }); if (al.length && me.specAsk !== al[0].id) { me.specAsk = al[0].id; me.spec = al[0].id; send({ t: 'spec', id: al[0].id }); } }
    }
  }

  // ---------- Caméra / ambiance ----------
  P.camSens = 1;
  P.autoCam = true;
  var lookIdle = 9;
  P.look = function (dx, dy) { var k = P.camSens || 1; cam.yaw -= dx * 0.0062 * k; cam.pitch = clamp(cam.pitch + dy * 0.005 * k, -0.1, 1.35); lookIdle = 0; };
  P.zoom = function (d) { cam.dist = clamp(cam.dist + d, 3.5, 16); };
  function viewPos() {
    if (!rt) return { x: 0, y: 0, z: 0 };
    if (me.alive) return { x: me.x, z: me.z, y: Math.max(T.height(me.x, me.z), -0.6) };
    var e = ents.pl[me.spec]; if (e) return { x: e.x, z: e.z, y: Math.max(T.height(e.x, e.z), -0.6) };
    return { x: 0, z: 0, y: T.height(0, 0) };
  }
  P.view = viewPos;
  function updateCamera(dt) {
    var v = viewPos(), ty = v.y + 1.55 + (me.alive && me.form === 'wolf' ? 0.3 : 0);
    lookIdle += dt;
    if (me.alive) {
      // le point regardé part un peu devant soi quand on court : on voit où l'on va
      var spd = Math.hypot(me.vx || 0, me.vz || 0);
      v = { x: v.x + (me.vx || 0) * 0.18, y: v.y, z: v.z + (me.vz || 0) * 0.18 };
      // sans geste de caméra depuis 1 s, elle revient doucement dans le dos quand on avance (pas en reculant)
      if (P.autoCam && lookIdle > 1 && spd > 2 && mode() === 'play') {
        var behind = Math.atan2(me.vx, me.vz) + Math.PI, dfy = angDiff(cam.yaw, behind);
        if (Math.abs(dfy) < 2.3) cam.yaw += dfy * Math.min(1, dt * 0.9 * Math.min(1, (lookIdle - 1) * 2) * Math.min(1, spd / 4));
      }
    }
    var cp = Math.cos(cam.pitch);
    if (!camPos) camPos = { x: v.x, y: ty, z: v.z };
    var k = Math.min(1, dt * 11);
    camPos.x += (v.x - camPos.x) * k; camPos.z += (v.z - camPos.z) * k; camPos.y += (ty - camPos.y) * Math.min(1, dt * 7);
    if (Math.hypot(v.x - camPos.x, v.z - camPos.z) > 6) { camPos.x = v.x; camPos.z = v.z; camPos.y = ty; }
    var dist = cam.dist * (me.alive && me.sprinting ? 1.06 : 1);
    // la caméra passe devant les huttes et la forge au lieu de se retrouver dedans
    var sy = Math.sin(cam.yaw), cyw = Math.cos(cam.yaw), hd = cp * dist, lim = dist;
    function block(ox, oz, rad) {
      var rx = ox - camPos.x, rz = oz - camPos.z, along = rx * sy + rz * cyw, perp = Math.abs(rx * cyw - rz * sy);
      if (perp < rad && along > 0.3 && along - rad < hd) lim = Math.min(lim, Math.max(1.8, (along - Math.sqrt(rad * rad - perp * perp) - 0.4) / Math.max(0.3, cp)));
    }
    rt.C.huts.forEach(function (h) { block(h.x, h.z, 2.5 * h.s); });
    rt.C.structs.forEach(function (st) { if (st.k === 'forge') block(st.x, st.z, 1.3); });
    rt.C.trees.forEach(function (tr) { if (tr.alive && Math.abs(tr.x - camPos.x) < hd + 2 && Math.abs(tr.z - camPos.z) < hd + 2) block(tr.x, tr.z, 0.55 * (tr.s || 1)); });
    cam.lim = cam.lim === undefined ? lim : cam.lim + (lim - cam.lim) * Math.min(1, dt * (lim < cam.lim ? 20 : 4));
    dist = Math.min(dist, cam.lim);
    var cx = camPos.x + Math.sin(cam.yaw) * cp * dist, cz = camPos.z + Math.cos(cam.yaw) * cp * dist, cy = camPos.y + Math.sin(cam.pitch) * dist;
    cy = Math.max(cy, T.height(cx, cz) + 0.8, 0.5);
    var cm = Render.camera; cm.position.set(cx + FX.shakeX + FX.kickX, cy + FX.shakeY + FX.kickY, cz + FX.shakeX * 0.5 + FX.kickZ); cm.lookAt(camPos.x + FX.shakeX * 0.4, camPos.y + FX.shakeY * 0.4, camPos.z);
    Render.fov(me.alive && me.sprinting ? 68 : me.alive && me.form === 'wolf' ? 66 : 62);
    // lumière de torche
    Render.torch.position.set(v.x, v.y + 2.2, v.z);
  }
  function daylight() {
    var ph = G.phase, t = G.phaseT;
    if (ph === 'day') {
      var len = G.dayNum === 1 ? G.cfg.day1Len : G.cfg.dayLen - G.cfg.councilLen, el = len - t;
      if (el < 15 && G.dayNum > 1) return 0.3 + 0.7 * (el / 15);
      if (t < 20) return lerp(1, 0.55, (20 - t) / 20);
      return 1;
    }
    if (ph === 'council') return lerp(0.55, 0.3, 1 - clamp(t / G.cfg.councilLen, 0, 1));
    if (t < 12) return lerp(0.08, 0.3, 1 - t / 12);
    return Math.min(0.3, lerp(0.3, 0.08, clamp((G.cfg.nightLen - t) / 10, 0, 1)));
  }
  P.daylight = daylight;
  function updateAtmosphere() {
    var k = daylight(), night = k < 0.45, wolfView = me.alive ? me.form === 'wolf' : (G.players[me.spec] && G.players[me.spec].form === 'wolf');
    var st = { vis: me.alive ? Math.max(-15, R.statsOf(me).vis + R.mods(G, me).vis) : 0 };
    var far = clamp(zone.R * 2.3, 120, 240), near = 70;
    if (night) {
      if (wolfView) { near = 22; far = 78; } else { near = 3; far = 26 + st.vis * 1.4; }
    } else if (k < 1) { var q = clamp((k - 0.3) / 0.7, 0, 1); near = lerp(10, 70, q); far = lerp(60, far, q); }
    if (zone.brume) far = Math.min(far, 42);
    // près de la frontière, le brouillard s'épaissit : le monde se perd dans la brume au lieu de buter sur un mur
    if (me.alive && T) {
      var de = T.radiusAt(Math.atan2(me.z, me.x)) - Math.hypot(me.x, me.z), ek = clamp((24 - de) / 24, 0, 1);
      if (ek > 0) { far = Math.min(far, lerp(far, 45, ek * 0.6)); near = Math.min(near, lerp(near, 5, ek * 0.8)); }
    }
    Render.atmosphere(k, D.BIOMES[zone.biome].sky, near, far, zone.brume);
    Render.torch.intensity = (night && !wolfView) ? 1.15 + Math.sin(G.time * 13) * 0.06 + Math.sin(G.time * 29) * 0.04 : 0; Render.torch.distance = 15 + st.vis;
    var v = viewPos(), bio = T.biomeAt(v.x, v.z);
    FX.setAmbient(zone.brume ? 'spores' : bio === 'neige' ? 'snow' : bio === 'volcan' ? 'embers' : night ? (bio === 'desert' || bio === 'montagne' ? '' : 'fireflies') : bio === 'foret' ? 'leaves' : bio === 'desert' ? 'dust' : bio === 'montagne' ? '' : 'pollen');
    P.hud.bio = bio; P.hud.night = night;
    P.hud.k = k;
  }


  // ---------- Boucle ----------
  P.update = function (dt, realDt) {
    if (!G) return;
    if (pendingZone) { var pz = pendingZone; pendingZone = null; loadZone(pz); }
    if (!rt) return;
    if (!G.over) { if (me.alive) { updatePlayer(dt); chestHints(); } else updateSpectate(); }
    else if (me.model && me.alive) { me.model.pose({ phase: me.phase, amt: 0, t: G.time, swing: -1, roll: -1 }); }
    var vdt = FX.hitStop > 0 ? dt * 0.06 : dt;
    updateAnimals(vdt);
    updateEnts(vdt);
    updateCamera(realDt || dt);
    updateAtmosphere();
    var vp = viewPos();
    Render.tick(dt, G.time, rt, vp.x, vp.y, vp.z);
    ambAcc += dt;
    if (ambAcc > 0.2) { Sfx.ambient(ambAcc, { night: P.hud.night, biome: P.hud.bio, brume: !!zone.brume, fire: P.hud.near && (P.hud.near.fire || P.hud.near.forge), active: mode() !== 'menu' && mode() !== 'end', ph: G.phase, soon: G.phase === 'day' && G.phaseT < 60 }); ambAcc = 0; }
  };
  P.stop = function () { if (rt) Render.disposeZone(rt); rt = null; G = null; LR.G = null; ents = null; host = null; pendingZone = null; FX.setAmbient(''); };
  // écran de révélation du rôle : la caméra tourne doucement autour du joueur
  P.idle = function (realDt) {
    if (!G) return;
    if (pendingZone) { var pz = pendingZone; pendingZone = null; loadZone(pz); }
    if (!rt) return;
    cam.yaw += realDt * 0.25;
    if (me.model) { var h = Math.max(T.height(me.x, me.z), -0.62); me.model.root.position.set(me.x, h, me.z); me.model.root.rotation.set(0, cam.yaw + 0.4, 0); me.model.root.visible = true; me.model.setGear(R.tiersOf(me)); me.model.pose({ phase: 0, amt: 0, t: G.time, swing: -1, roll: -1 }); }
    updateEnts(realDt); updateAnimals(realDt); updateCamera(realDt); updateAtmosphere();
    var vp = viewPos(); Render.tick(realDt, G.time, rt, vp.x, vp.y, vp.z);
  };
  P.zoneRt = function () { return rt; };
  P.setYaw = function (y) { cam.yaw = y; };
  P.clearGather = function () { if (gather) send({ t: 'gcancel' }); gather = null; };
  P.me = function () { return me; };
  P.debug = function () { return { zone: zone ? zone.id : -1, players: ents ? Object.keys(ents.pl).map(Number) : [], animals: ents ? Object.keys(ents.an).length : 0, gather: !!gather, x: me ? me.x : 0, z: me ? me.z : 0 }; };
