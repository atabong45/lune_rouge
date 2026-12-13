// @ts-nocheck — boucle principale, scène du menu, cycle de vie d'une partie (solo locale ou salon en ligne), PWA.
import { LR } from '../../core/lr';
import '../../core/index';
import './audio';
import './fx';
import './models';
import './render';
import './play';
import './tips';
import './ui';
import { SettingsUI } from './settings';
import { LocalHost } from './host';
import { LobbyUI } from './lobby';
import { initPwa, keepAwake } from './pwa';

  var P = LR.Play, UI = LR.UI, Render = LR.Render, Mdl = LR.Models, FX = LR.FX, Sfx = LR.Sfx, D = LR.D;
  var G = null, host = null, last = 0, lastOpts = null, menu = null, mt = 0, prevNow = 0, attachPending = false, gotKnow = false, online = false, lobby = null;

  // ---------- Scène vivante derrière le menu ----------
  function buildMenu() {
    if (menu) return;
    var world = LR.generateWorld(20261110, 8), zone = world.zones[0], rt = Render.buildZone(world, zone), T = rt.T, i;
    function spot(r0, a0) { for (var k = 0; k < 40; k++) { var a = a0 + k * 0.4, r = r0 + (k % 5), x = Math.cos(a) * r, z = Math.sin(a) * r, ok = T.land(x, z); rt.C.huts.forEach(function (h) { if (Math.hypot(h.x - x, h.z - z) < 4 * h.s) ok = false; }); rt.C.trees.forEach(function (t) { if (Math.hypot(t.x - x, t.z - z) < 2.5) ok = false; }); if (ok) return { x: x, z: z }; } return { x: 0, z: 6 }; }
    var wp = spot(7, 1.0), wolf = Mdl.werewolf(D.LOOK_COLORS[0]);
    wolf.root.position.set(wp.x, T.height(wp.x, wp.z), wp.z); wolf.root.rotation.y = Math.atan2(0.42, 0.62) + 0.5; rt.group.add(wolf.root);
    var folks = [];
    for (i = 0; i < 4; i++) {
      var m = Mdl.stickman(D.LOOK_COLORS[(i * 3 + 1) % 16], i + 1), a = i * 1.7 + 0.4, c = rt.C.structs[1] || rt.C.structs[0] || { x: 0, z: 0 };
      var f = { m: m, cx: c.x, cz: c.z, a: a, r: 2.3 + (i % 2) * 0.5, walk: i === 3, ph: 0 };
      if (i === 1) m.setGear([1, 1, 1, 1]); if (i === 2) { m.setGear([2, 2, -1, 2]); m.setHeld('epee', 2); }
      rt.group.add(m.root); folks.push(f);
    }
    Render.setClouds(false);
    menu = { rt: rt, T: T, wolf: wolf, wp: wp, folks: folks, zone: zone };
    mt = 0;
  }
  function disposeMenu() { if (!menu) return; Render.disposeZone(menu.rt); Render.setClouds(true); menu = null; }
  function tickMenu(dt) {
    mt += dt;
    var T = menu.T, wp = menu.wp, wy = T.height(wp.x, wp.z), cyc = mt % 9, howl = cyc > 5.2 && cyc < 7.4 ? (cyc - 5.2) / 2.2 : -1, swing = cyc > 2 && cyc < 2.4 ? (cyc - 2) / 0.4 : cyc > 2.6 && cyc < 3 ? (cyc - 2.6) / 0.4 : -1;
    if (howl >= 0 && !menu.howled) { menu.howled = true; Sfx.play('howl', 0.5); } if (howl < 0) menu.howled = false;
    menu.wolf.pose({ phase: 0, amt: 0, t: mt, swing: swing, side: cyc > 2.5 ? 1 : 0, howl: howl });
    menu.folks.forEach(function (f, i) {
      var x, z, yaw, amt = 0;
      if (f.walk) { f.a += dt * 0.35; x = f.cx + Math.cos(f.a) * 5.5; z = f.cz + Math.sin(f.a) * 5.5; yaw = Math.atan2(-Math.sin(f.a), Math.cos(f.a)); amt = 1; f.ph += dt * 5.5 * 0.35 * 1.45; }
      else { x = f.cx + Math.cos(f.a) * f.r; z = f.cz + Math.sin(f.a) * f.r; yaw = Math.atan2(f.cx - x, f.cz - z); }
      f.m.root.position.set(x, T.height(x, z), z); f.m.root.rotation.y = yaw;
      f.m.pose({ phase: f.ph, amt: amt, t: mt + i * 3, swing: -1, roll: -1, gather: i === 0 && (mt % 6) > 4 ? 'low' : null, eat: i === 1 && (mt % 7) > 5.5 ? 0.3 : 0 });
    });
    // caméra : le loup à droite, la lune rouge dans son dos
    var portrait = window.innerHeight > window.innerWidth, sway = Math.sin(mt * 0.12) * 0.28, by = Math.atan2(0.42, 0.62) + sway, d = portrait ? 8.5 : 6.6;
    var cx = wp.x + Math.sin(by) * d, cz = wp.z + Math.cos(by) * d, cy = Math.max(wy + 0.55, T.height(cx, cz) + 0.5);
    var lx = -Math.cos(by), lz = Math.sin(by), off = portrait ? 0 : 2.1;
    var cam = Render.camera; cam.position.set(cx + lx * off, cy, cz + lz * off); cam.lookAt(wp.x + lx * off, wy + 2.7, wp.z + lz * off);
    Render.fov(portrait ? 70 : 58);
    Render.torch.intensity = 0;
    Render.atmosphere(0.3, 0x9fd3ee, 16, 130, false);
    FX.setAmbient('fireflies');
    Render.tick(dt, mt, menu.rt, wp.x, wy, wp.z);
  }


  // ---------- Partie : tous les messages de l'hôte passent par ici, en solo comme en ligne ----------
  function onHostMsg(m, h) {
    if (m.t === 'init') {
      // nouvelle partie, ou reprise après une reconnexion : on reconstruit la vue
      var resume = !!G && online && G.seed === m.seed && !G.over;
      disposeMenu(); P.stop(); host = h;
      G = P.start(h, m); attachPending = resume ? 'resume' : 'new'; gotKnow = false;
      keepAwake(true);
      return;
    }
    if (!G) return;
    if (m.t === 'know') gotKnow = true;
    P.onMsg(m);
  }
  function startSolo(opts) {
    lastOpts = opts; online = false;
    if (lobby) lobby.close(true);
    host = new LocalHost({ n: opts.n, role: opts.role === 'random' ? undefined : opts.role, humans: [{ name: opts.name }], cfg: opts.cfg }, function (m) { onHostMsg(m, host); });
  }
  function toMenu() {
    if (host && host.close && !online) host.close();
    G = null; host = null; LR.G = null; P.stop(); keepAwake(false); buildMenu();
    if (online && lobby) { if (lobby.state) lobby.back(); else lobby.close(true); }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var real = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
    if (G && host) {
      var running = UI.mode !== 'menu' && UI.mode !== 'reveal' && !attachPending;
      host.timeScale = (!G.human.alive && !G.over) ? UI.timeScale : 1;
      host.update(real, running || online);
      if (!G) { Render.draw(); return; }
      if (attachPending) {
        P.idle(real);
        if (P.ready() && gotKnow) { var kind = attachPending; attachPending = false; UI.attach(G); if (kind === 'resume') { var go = document.getElementById('bGo'); if (go) go.click(); } }
      } else if (running) {
        var n = Math.max(1, Math.ceil(real / 0.05)), i;
        for (i = 0; i < n; i++) P.update(real / n, real / n);
        UI.update(real);
      } else { P.idle(real); UI.update(real); }
    } else if (menu) tickMenu(real);
    Render.draw();
    if (document.visibilityState !== 'hidden') Render.perf((now - prevNow) / 1000 || 0); prevNow = now;
  }

  function boot() {
    var canvas = document.getElementById('c');
    Render.init(canvas);
    SettingsUI.apply();
    window.addEventListener('resize', function () { Render.resize(); UI.onResize(); });
    UI.init({
      start: startSolo, menu: toMenu,
      again: function () { if (online) toMenu(); else startSolo(lastOpts || { n: 8, role: 'random', name: 'Joueur' }); }
    });
    lobby = new LobbyUI({
      onGameMsg: function (m, net) { online = true; onHostMsg(m, net); },
      onClosed: function () { online = false; },
      sfx: function (s) { Sfx.init(); Sfx.play(s); }
    });
    function nameNow() { var v = (document.getElementById('inName').value || 'Joueur').trim().slice(0, 14) || 'Joueur'; try { localStorage.setItem('lr_name', v); } catch (e) { } return v; }
    document.getElementById('bMulti').onclick = function () { Sfx.init(); Sfx.play('open'); online = true; lobby.open(nameNow(), ''); };
    window.LR = LR; LR.lobby = lobby;        // accès console pour le débogage et les tests de bout en bout
    buildMenu();
    // lien d'invitation : on ouvre directement le salon
    var code = LobbyUI.codeFromUrl();
    if (code) { online = true; lobby.open(nameNow(), code); }
    initPwa();
    requestAnimationFrame(function (t) { last = t; requestAnimationFrame(frame); });
  }
  if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
