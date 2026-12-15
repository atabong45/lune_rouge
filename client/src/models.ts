// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import * as THREE from 'three';
import { LR } from '../../core/lr';
import '../../core/index';
/* Lune Rouge — modèles 3D animés (stickmen, loups-garous bipèdes, animaux, décors). Dépend de THREE. */
  var D = LR.D;
  var M = LR.Models = {};
  var PI = Math.PI;

  var matCache = {}, geoCache = {};
  function mat(color, emissive) {
    var key = color + '_' + (emissive || 0);
    if (!matCache[key]) matCache[key] = new THREE.MeshPhongMaterial({ color: color, flatShading: true, shininess: 6, emissive: emissive || 0x000000 });
    return matCache[key];
  }
  function geo(kind, a, b, c, d) {
    var key = kind + [a, b, c, d].join('_');
    if (!geoCache[key]) {
      var g;
      if (kind === 'box') g = new THREE.BoxGeometry(a, b, c);
      else if (kind === 'sph') g = new THREE.SphereGeometry(a, b || 10, c || 7);
      else if (kind === 'ico') g = new THREE.IcosahedronGeometry(a, b || 0);
      else if (kind === 'cyl') g = new THREE.CylinderGeometry(a, b, c, d || 8);
      else if (kind === 'cone') g = new THREE.ConeGeometry(a, b, c || 6);
      else if (kind === 'limb') { g = new THREE.CylinderGeometry(a, b, c, d || 7); g.translate(0, -c / 2, 0); }
      else if (kind === 'tor') g = new THREE.TorusGeometry(a, b, 6, c || 12);
      else if (kind === 'circ') { g = new THREE.CircleGeometry(a, 14); g.rotateX(-PI / 2); }
      else if (kind === 'hsph') g = new THREE.SphereGeometry(a, 10, 6, 0, PI * 2, 0, PI / 2);
      g.userData.shared = true;
      geoCache[key] = g;
    }
    return geoCache[key];
  }
  M.mat = mat; M.geo = geo;
  function mesh(g, m, x, y, z, parent) {
    var o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0);
    if (parent) parent.add(o);
    return o;
  }
  function grp(x, y, z, parent) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(g); return g; }
  function box(w, h, d, color, x, y, z, parent, em) { return mesh(geo('box', w, h, d), mat(color, em), x, y, z, parent); }
  function cone(r, h, color, x, y, z, parent, seg, em) { return mesh(geo('cone', r, h, seg || 6), mat(color, em), x, y, z, parent); }
  function sph(r, color, x, y, z, parent, em) { return mesh(geo('sph', r, 10, 7), mat(color, em), x, y, z, parent); }
  function limb(len, r1, r2, color, parent) {   // membre qui pend depuis l'origine, avec articulation au bout
    var m = mesh(geo('limb', r1, r2, len, 7), mat(color), 0, 0, 0, parent);
    sph(r2 * 1.05, color, 0, -len, 0, m);
    return m;
  }
  var shadowMat = null;
  function blob(r, parent) {
    if (!shadowMat) shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var s = mesh(geo('circ', 1), shadowMat, 0, 0.05, 0, parent); s.scale.set(r, 1, r); s.renderOrder = 1;
    return s;
  }
  function ease(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  // frappe : part vite et arrive sèchement (sortie cubique), puis reste au contact un court instant
  function strike(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; x = Math.min(1, x / 0.75); var u = 1 - x; return 1 - u * u * u; }

  // ---------- Stickman ----------
  var INK = 0x1b202c;
  function twoPart(len, rad, color, parent, x, y, z) {
    var root = grp(x, y, z, parent); limb(len, rad, rad * 0.92, color || INK, root);
    var piv = grp(0, -len, 0, root); limb(len, rad * 0.92, rad * 0.85, color || INK, piv);
    root.userData.bend = piv; root.userData.len = len;
    return root;
  }
  function armorMat(color) { return new THREE.MeshPhongMaterial({ color: color, flatShading: true, shininess: 40, specular: 0x444444 }); }

  function buildTool(held, kind, tier) {
    while (held.children.length) held.remove(held.children[0]);
    if (!kind) return;
    var col = D.TOOL_COLOR[Math.max(0, tier)], wood = 0x7a5535, em = tier >= 2 ? 0x0a3a38 : 0;
    if (kind === 'epee') {
      box(0.045, 0.2, 0.045, wood, 0, 0.02, 0, held); sph(0.04, 0xd4a017, 0, -0.09, 0, held);
      box(0.24, 0.045, 0.07, 0xd4a017, 0, 0.13, 0, held);
      box(0.085, 0.56, 0.022, col, 0, 0.43, 0, held, em); cone(0.043, 0.13, col, 0, 0.775, 0, held, 4, em).scale.z = 0.5;
    } else if (kind === 'hache') {
      box(0.05, 0.72, 0.05, wood, 0, 0.26, 0, held);
      box(0.06, 0.2, 0.16, col, 0, 0.52, 0.1, held, em); box(0.035, 0.3, 0.1, col, 0, 0.52, 0.2, held, em); box(0.07, 0.12, 0.07, col, 0, 0.52, -0.02, held, em);
    } else {
      box(0.05, 0.74, 0.05, wood, 0, 0.27, 0, held);
      box(0.06, 0.07, 0.3, col, 0, 0.6, 0, held, em);
      var t1 = box(0.05, 0.055, 0.2, col, 0, 0.56, 0.22, held, em); t1.rotation.x = 0.5;
      var t2 = box(0.05, 0.055, 0.2, col, 0, 0.56, -0.22, held, em); t2.rotation.x = -0.5;
    }
  }

  M.stickman = function (color, hatIdx) {
    var hex = typeof color === 'number' && color < 32 ? D.LOOK_COLORS[color] : color;
    color = hex;
    var root = new THREE.Group(), human = grp(0, 0, 0, root), seed = Math.random() * 100;
    var shadow = blob(0.42, root);
    var flip = grp(0, 0.6, 0, human), inner = grp(0, -0.6, 0, flip);
    var hips = grp(0, 0.84, 0, inner), spine = grp(0, 0, 0, hips);
    // tronc : trait d'encre + tunique colorée + ceinture
    mesh(geo('cyl', 0.05, 0.05, 0.62, 7), mat(INK), 0, 0.31, 0, spine);
    var tunic = mesh(geo('cyl', 0.155, 0.115, 0.44, 8), mat(color), 0, 0.37, 0, spine); tunic.scale.z = 0.72;
    var skirt = mesh(geo('cyl', 0.115, 0.17, 0.16, 8), mat(color), 0, 0.09, 0, spine); skirt.scale.z = 0.75;
    box(0.25, 0.05, 0.19, 0x3a2a1c, 0, 0.17, 0, spine); box(0.06, 0.06, 0.02, 0xd4a017, 0, 0.17, 0.1, spine);
    // tête
    var headG = grp(0, 0.86, 0, spine);
    mesh(geo('sph', 0.23, 16, 12), mat(INK), 0, 0, 0, headG);
    var eyeL = box(0.05, 0.075, 0.04, 0xffffff, 0.085, 0.03, 0.2, headG, 0xbbbbbb), eyeR = box(0.05, 0.075, 0.04, 0xffffff, -0.085, 0.03, 0.2, headG, 0xbbbbbb);
    // écharpe + pan qui flotte
    var scarf = mesh(geo('tor', 0.125, 0.045, 12), mat(color), 0, 0.63, 0, spine); scarf.rotation.x = PI / 2;
    var tail1 = grp(0.05, 0.62, -0.12, spine); box(0.1, 0.22, 0.035, color, 0, -0.11, 0, tail1);
    var tail2 = grp(0, -0.22, 0, tail1); box(0.09, 0.2, 0.03, color, 0, -0.1, 0, tail2);
    // chapeau
    var hat = grp(0, 0, 0, headG);
    switch (hatIdx % 5) {
      case 0: mesh(geo('hsph', 0.25), mat(color), 0, 0.02, 0, hat); box(0.3, 0.03, 0.2, color, 0, 0.03, 0.22, hat); sph(0.035, 0xffffff, 0, 0.27, 0, hat); break;
      case 1: mesh(geo('cyl', 0.15, 0.16, 0.32, 10), mat(0x22242c), 0, 0.3, 0, hat); mesh(geo('cyl', 0.3, 0.3, 0.03, 12), mat(0x22242c), 0, 0.15, 0, hat); mesh(geo('cyl', 0.165, 0.165, 0.07, 10), mat(color), 0, 0.2, 0, hat); break;
      case 2: cone(0.24, 0.52, color, 0, 0.38, 0, hat, 9); mesh(geo('cyl', 0.34, 0.34, 0.025, 12), mat(color), 0, 0.14, 0, hat); break;
      case 3: var bn = mesh(geo('sph', 0.25, 12, 8), mat(color), 0, 0.04, 0, hat); bn.scale.y = 0.85; sph(0.075, 0xffffff, 0, 0.28, 0, hat); mesh(geo('tor', 0.235, 0.035, 12), mat(0xffffff), 0, 0.02, 0, hat).rotation.x = PI / 2; break;
      default: var band = mesh(geo('tor', 0.235, 0.04, 14), mat(color), 0, 0.07, 0, hat); band.rotation.x = PI / 2; var kn = box(0.06, 0.2, 0.03, color, 0.06, -0.02, -0.25, hat); kn.rotation.x = -0.4; break;
    }
    var legL = twoPart(0.42, 0.052, INK, hips, 0.085, 0, 0), legR = twoPart(0.42, 0.052, INK, hips, -0.085, 0, 0);
    box(0.1, 0.06, 0.2, INK, 0, -0.42, 0.05, legL.userData.bend); box(0.1, 0.06, 0.2, INK, 0, -0.42, 0.05, legR.userData.bend);
    var armL = twoPart(0.32, 0.046, INK, spine, 0.185, 0.56, 0), armR = twoPart(0.32, 0.046, INK, spine, -0.185, 0.56, 0);
    sph(0.062, INK, 0, -0.33, 0, armL.userData.bend); sph(0.062, INK, 0, -0.33, 0, armR.userData.bend);

    // pièces d'armure
    var aM = [armorMat(0x999999), armorMat(0x999999), armorMat(0x999999), armorMat(0x999999)];
    function am(g, slot, x, y, z, parent) { var o = mesh(g, aM[slot], x, y, z, parent); o.userData.slot = slot; return o; }
    var pieces = [
      am(geo('hsph', 0.27), 0, 0, 0.02, 0, headG), am(geo('box', 0.05, 0.16, 0.05), 0, 0, -0.02, 0.25, headG), am(geo('box', 0.04, 0.12, 0.3), 0, 0, 0.28, -0.02, headG),
      am(geo('cyl', 0.19, 0.14, 0.46, 8), 1, 0, 0.38, 0, spine), am(geo('sph', 0.105, 8, 6), 1, 0.03, 0, 0, armL), am(geo('sph', 0.105, 8, 6), 1, -0.03, 0, 0, armR),
      am(geo('cyl', 0.08, 0.068, 0.34, 8), 2, 0, -0.2, 0, legL), am(geo('cyl', 0.08, 0.068, 0.34, 8), 2, 0, -0.2, 0, legR),
      am(geo('cyl', 0.068, 0.06, 0.3, 8), 2, 0, -0.18, 0, legL.userData.bend), am(geo('cyl', 0.068, 0.06, 0.3, 8), 2, 0, -0.18, 0, legR.userData.bend),
      am(geo('box', 0.13, 0.12, 0.24), 3, 0, -0.4, 0.05, legL.userData.bend), am(geo('box', 0.13, 0.12, 0.24), 3, 0, -0.4, 0.05, legR.userData.bend)
    ];
    pieces[3].scale.z = 0.8;
    pieces.forEach(function (p) { p.visible = false; });

    // objet tenu (main droite)
    var held = grp(0, -0.33, 0.02, armR.userData.bend); held.rotation.x = 1.25; held.visible = false;
    var wolf = M.werewolf(color); wolf.root.visible = false; root.add(wolf.root);
    var formAt = -1, lastT = 0, wasRoll = false;
    function ap(o, x, y, z, k) { var r = o.rotation; r.x += (x - r.x) * k; r.y += ((y || 0) - r.y) * k; r.z += ((z || 0) - r.z) * k; }

    var model = {
      root: root, human: human, held: held, wolf: wolf, form: 'human', kind: 'human', _gear: '', shadow: shadow,
      setGear: function (tiers) {
        var key = tiers.join(','); if (key === model._gear) return; model._gear = key;
        for (var s = 0; s < 4; s++) if (tiers[s] >= 0) { aM[s].color.setHex(D.TIER_COLOR[tiers[s]]); aM[s].emissive.setHex(tiers[s] === 2 ? 0x0a3432 : tiers[s] === 3 ? 0x1c0f24 : 0); aM[s].shininess = 50; }
        pieces.forEach(function (p) { p.visible = tiers[p.userData.slot] >= 0; });
        hat.visible = tiers[0] < 0;
      },
      setHeld: function (kind, tier) {
        var k = kind + '_' + tier; if (k === model._held) return; model._held = k;
        buildTool(held, kind, tier); held.visible = !!kind;
      },
      setForm: function (f) {
        if (f === model.form) return; model.form = f; formAt = -1;
        human.visible = f === 'human'; wolf.root.visible = f === 'wolf'; shadow.scale.set(f === 'wolf' ? 0.75 : 0.42, 1, f === 'wolf' ? 0.75 : 0.42);
      },
      // s : {phase, amt, t, swing, gather:'tree'|'ore'|'low', gp, sprint, swim, roll, hurt, eat, dead, howl, side}
      pose: function (s) {
        var dtp = Math.min(0.1, Math.max(0.001, s.t - lastT)); lastT = s.t;
        if (formAt < 0) formAt = s.t;
        var pop = Math.min(1, (s.t - formAt) / 0.45), pm = pop - 1, ps = pop < 1 ? 0.45 + 0.55 * (1 + 2.7 * pm * pm * pm + 1.7 * pm * pm) : 1;
        if (model.form === 'wolf') { wolf.root.scale.setScalar(Math.max(0.3, ps)); wolf.pose(s); return; }
        human.scale.setScalar(pop < 1 ? 0.8 + 0.2 * ease(pop) : 1);
        var k = Math.min(1, dtp * 24), t = s.t + seed, ph = s.phase, a = s.amt, run = s.sprint ? 1 : 0, sw = Math.sin(ph), cw = Math.cos(ph);
        var idle = 1 - a, br = Math.sin(t * 2.1), tool = held.visible;
        var hy = 0.84 + Math.abs(cw) * 0.07 * a * (1 + run * 0.7) - 0.03 * a + br * 0.012 * idle;
        var spx = (0.14 + 0.26 * run) * a + br * 0.018 * idle, spy = -sw * 0.24 * a, spz = Math.sin(t * 0.9) * 0.025 * idle, hipY = sw * 0.14 * a, flipX = 0, flipY = 0.6;
        var st = (0.74 + 0.32 * run) * a;
        var lLx = sw * st, lRx = -sw * st, kL = Math.max(0, cw) * 1.25 * a * (1 + 0.4 * run) + 0.04, kR = Math.max(0, -cw) * 1.25 * a * (1 + 0.4 * run) + 0.04;
        var aLx = -sw * st * 0.95, aRx = sw * st * 0.95, eL = -(0.3 + 0.9 * run) * a - 0.12, eR = eL, aLz = 0.13, aRz = -0.13;
        var hdx = -spx * 0.6, hdy = Math.sin(t * 0.55) * 0.42 * idle, v, c;
        if (tool) { aRx = aRx * 0.45 - 0.3; eR = -0.75 - 0.2 * a; }
        if (s.swim) {
          flipX = 1.25; hy = 0.84; spx = 0; spy = Math.sin(t * 5) * 0.2;
          aLx = -1.7 + Math.sin(t * 5) * 1.5; aRx = -1.7 - Math.sin(t * 5) * 1.5; eL = eR = -0.2; lLx = Math.sin(t * 9) * 0.4; lRx = -lLx; kL = kR = 0.2; hdx = -0.9;
        }
        if (s.gather === 'tree') {
          v = chop(s.gp || 0); spy = v * 0.8; spx = 0.12 + 0.12 * Math.max(0, v); aRx = -1.35 + 0.3 * v; aLx = -1.2 + 0.3 * v; eR = eL = -0.5; aLz = -0.3; aRz = 0.1; hdy = 0; lLx = -0.15; lRx = 0.2; hy -= 0.03;
        } else if (s.gather === 'ore') {
          v = chop(s.gp || 0); aRx = aLx = -2.0 + 1.15 * v; eR = eL = -0.35; aLz = -0.25; aRz = 0.12; spx = 0.12 + 0.33 * Math.max(0, v) - 0.18 * Math.max(0, -v); hdy = 0; lLx = -0.2; lRx = 0.25; kL = kR = 0.25; hy -= 0.05 + 0.04 * Math.max(0, v);
        } else if (s.gather === 'low') {
          hy -= 0.34; lLx = lRx = -1.0; kL = kR = 1.9; spx = 0.72; aRx = -0.95 + Math.sin(t * 13) * 0.28; aLx = -0.95 - Math.sin(t * 13) * 0.28; eL = eR = -0.4; hdx = -0.25; hdy = 0;
        }
        if (s.eat > 0) { aRx = -1.55; eR = -2.05 + Math.sin(t * 20) * 0.12; hdx += 0.12 + Math.sin(t * 20) * 0.05; aRz = 0.25; }
        if (s.swing >= 0) {
          k = Math.max(k, Math.min(1, dtp * 45));     // les coups claquent : les articulations suivent plus vite
          var wf = s.wf || 0.25, se = wf + (1 - wf) * 0.4, q = s.swing, w = ease(q / wf), e = q < wf ? 0 : strike((q - wf) / (se - wf)), rc = q < se ? 0 : ease((q - se) / (1 - se));
          aRx = -2.9 * w + 3.75 * e - 0.85 * rc; aRz = -0.55 * w * (1 - e); eR = -0.25;
          spy = 0.65 * w - 1.25 * e + 0.6 * rc; spx += 0.32 * Math.sin(Math.min(1, e + rc * 0.3) * PI) * (1 - rc); aLx = 0.5 * e * (1 - rc) - 0.2; hdy = 0;
          if (a < 0.3) { lLx = 0.3 * e * (1 - rc); lRx = -0.35 * e * (1 - rc); kL = 0.3 * e * (1 - rc); }
        }
        if (s.roll >= 0) { flipX = s.roll * PI * 2; hy -= 0.22; lLx = lRx = -1.5; kL = kR = 2.1; spx = 0.9; aLx = aRx = -0.9; eL = eR = -1.7; hdx = 0.4; k = 1; }
        if (s.hurt > 0) { spx -= 0.5 * s.hurt; hdx -= 0.4 * s.hurt; aLz += 0.7 * s.hurt; aRz -= 0.7 * s.hurt; }
        if (s.dead) { var df = ease(Math.min(1, s.dead)); flipX = -1.5 * df; flipY = 0.6 - 0.35 * df; k = Math.max(k, 0.35); }
        hips.position.y += (hy - hips.position.y) * Math.min(1, k * 1.4);
        ap(hips, 0, hipY, 0, k); ap(spine, spx, spy, spz, k);
        ap(legL, lLx, 0, 0, k); ap(legR, lRx, 0, 0, k); ap(legL.userData.bend, kL, 0, 0, k); ap(legR.userData.bend, kR, 0, 0, k);
        ap(armL, aLx, 0, aLz, k); ap(armR, aRx, 0, aRz, k); ap(armL.userData.bend, eL, 0, 0, k); ap(armR.userData.bend, eR, 0, 0, k);
        ap(headG, hdx, hdy, 0, k);
        if (s.roll >= 0) { flip.rotation.x = flipX; wasRoll = true; } else { if (wasRoll) { flip.rotation.x = 0; wasRoll = false; } flip.rotation.x += (flipX - flip.rotation.x) * k; }
        flip.position.y += (flipY - flip.position.y) * k;
        tail1.rotation.x = -(0.25 + a * (0.95 + 0.4 * run) + Math.sin(t * 7.3) * 0.13 * (a + 0.25)); tail2.rotation.x = -(0.15 + Math.sin(t * 7.3 - 1) * 0.25 * (a + 0.2));
        var bl = ((t * 0.31) % 1) > 0.965 ? 0.12 : 1; eyeL.scale.y = eyeR.scale.y = s.hurt > 0.3 ? 0.3 : bl;
      }
    };
    function chop(gp) { if (gp < 0.45) return -ease(gp / 0.45); if (gp < 0.57) return -1 + 2 * ((gp - 0.45) / 0.12); return 1 - ease((gp - 0.57) / 0.43); }
    return model;
  };

  // ---------- Loup-garou (bipède) ----------
  M.werewolf = function (color) {
    if (typeof color === 'number' && color < 32) color = D.LOOK_COLORS[color];
    var FUR = 0x3d4250, DARK = 0x23262f, BELLY = 0x70768a, BONE = 0xece5d0, CLAW = 0xf6f2e6;
    var root = new THREE.Group(), g = grp(0, 0, 0, root), seed = Math.random() * 50;
    var hips = grp(0, 1.1, 0, g);
    mesh(geo('cyl', 0.25, 0.2, 0.3, 7), mat(FUR), 0, 0.02, 0, hips).scale.z = 0.8;
    var spine = grp(0, 0.1, 0, hips);
    mesh(geo('cyl', 0.31, 0.23, 0.44, 7), mat(FUR), 0, 0.2, 0, spine).scale.z = 0.78;
    mesh(geo('cyl', 0.24, 0.17, 0.4, 6), mat(BELLY), 0, 0.2, 0.08, spine).scale.z = 0.6;
    var chest = grp(0, 0.4, 0, spine);
    mesh(geo('cyl', 0.6, 0.3, 0.64, 7), mat(FUR), 0, 0.3, 0, chest).scale.z = 0.68;          // torse large en V
    mesh(geo('cyl', 0.44, 0.24, 0.5, 6), mat(BELLY), 0, 0.28, 0.13, chest).scale.z = 0.5;    // poitrail
    sph(0.23, DARK, 0.55, 0.52, 0, chest); sph(0.23, DARK, -0.55, 0.52, 0, chest);          // épaules
    var mane = cone(0.36, 0.56, DARK, 0, 0.74, -0.1, chest, 7); mane.rotation.x = -0.55;
    cone(0.16, 0.34, DARK, 0.36, 0.7, -0.06, chest, 5).rotation.z = -0.7; cone(0.16, 0.34, DARK, -0.36, 0.7, -0.06, chest, 5).rotation.z = 0.7;
    // pics dorsaux
    var spikes = [];
    for (var i = 0; i < 6; i++) {
      var sp = cone(0.085 - i * 0.007, 0.46 - i * 0.05, BONE, 0, 0.7 - i * 0.21, -0.36 + i * 0.035, chest, 5); sp.rotation.x = -1.05 - i * 0.06; spikes.push(sp);
      if (i < 4) { var s2 = cone(0.05, 0.22, BONE, 0.17, 0.62 - i * 0.2, -0.3 + i * 0.03, chest, 4); s2.rotation.set(-1.0, 0, -0.5); var s3 = cone(0.05, 0.22, BONE, -0.17, 0.62 - i * 0.2, -0.3 + i * 0.03, chest, 4); s3.rotation.set(-1.0, 0, 0.5); }
    }
    // lambeau d'écharpe aux couleurs du joueur
    var sc = mesh(geo('tor', 0.23, 0.05, 10), mat(color), 0, 0.66, 0.08, chest); sc.rotation.x = PI / 2 - 0.35;
    var rag = grp(0.14, 0.6, 0.3, chest); box(0.11, 0.3, 0.03, color, 0, -0.15, 0, rag);
    // tête
    var head = grp(0, 0.74, 0.17, chest);
    box(0.37, 0.33, 0.36, FUR, 0, 0.1, 0.02, head);
    box(0.21, 0.16, 0.36, FUR, 0, 0.06, 0.35, head); box(0.11, 0.07, 0.07, 0x0c0c10, 0, 0.11, 0.54, head);
    box(0.22, 0.05, 0.3, DARK, 0, 0.15, 0.3, head);
    var em = new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false });
    var eL = mesh(geo('box', 0.1, 0.045, 0.03), em, 0.105, 0.15, 0.2, head); eL.rotation.z = 0.4; var eR = mesh(geo('box', 0.1, 0.045, 0.03), em, -0.105, 0.15, 0.2, head); eR.rotation.z = -0.4;
    var bL = box(0.16, 0.06, 0.1, DARK, 0.1, 0.205, 0.19, head); bL.rotation.z = 0.4; var bR = box(0.16, 0.06, 0.1, DARK, -0.1, 0.205, 0.19, head); bR.rotation.z = -0.4;
    var earL = cone(0.085, 0.34, DARK, 0.15, 0.38, -0.08, head, 4); earL.rotation.set(-0.3, 0, -0.28); var earR = cone(0.085, 0.34, DARK, -0.15, 0.38, -0.08, head, 4); earR.rotation.set(-0.3, 0, 0.28);
    cone(0.08, 0.26, FUR, 0.23, 0.02, 0, head, 4).rotation.z = -1.95; cone(0.08, 0.26, FUR, -0.23, 0.02, 0, head, 4).rotation.z = 1.95;
    var j;
    for (j = 0; j < 4; j++) { cone(0.024, 0.085, CLAW, 0.088, -0.055, 0.25 + j * 0.075, head, 4).rotation.x = PI; cone(0.024, 0.085, CLAW, -0.088, -0.055, 0.25 + j * 0.075, head, 4).rotation.x = PI; }
    cone(0.034, 0.17, CLAW, 0.08, -0.09, 0.5, head, 4).rotation.x = PI; cone(0.034, 0.17, CLAW, -0.08, -0.09, 0.5, head, 4).rotation.x = PI;
    var jaw = grp(0, -0.04, 0.15, head);
    box(0.18, 0.06, 0.36, DARK, 0, -0.03, 0.2, jaw); box(0.12, 0.02, 0.28, 0x8a1f25, 0, 0.005, 0.2, jaw);
    for (j = 0; j < 3; j++) { cone(0.022, 0.075, CLAW, 0.072, 0.035, 0.14 + j * 0.08, jaw, 4); cone(0.022, 0.075, CLAW, -0.072, 0.035, 0.14 + j * 0.08, jaw, 4); }
    cone(0.03, 0.13, CLAW, 0.06, 0.06, 0.36, jaw, 4); cone(0.03, 0.13, CLAW, -0.06, 0.06, 0.36, jaw, 4);
    // bras
    function arm(sx) {
      var a = grp(sx * 0.6, 0.5, 0, chest); limb(0.5, 0.115, 0.095, FUR, a);
      var b = grp(0, -0.5, 0, a); limb(0.48, 0.1, 0.135, DARK, b); cone(0.09, 0.24, FUR, 0, -0.04, -0.1, b, 4).rotation.x = -2.0;
      var h = grp(0, -0.5, 0, b); box(0.22, 0.15, 0.2, DARK, 0, -0.04, 0.02, h);
      for (var c = 0; c < 4; c++) { var cl = cone(0.03, 0.26, CLAW, -0.085 + c * 0.057, -0.2, 0.09, h, 4); cl.rotation.x = PI - 0.45; }
      a.userData.bend = b; a.userData.hand = h; return a;
    }
    var armL = arm(1), armR = arm(-1);
    // jambes digitigrades
    function leg(sx) {
      var a = grp(sx * 0.2, 0, 0, hips); limb(0.5, 0.16, 0.115, FUR, a);
      var b = grp(0, -0.5, 0, a); limb(0.45, 0.105, 0.075, FUR, b);
      var c = grp(0, -0.45, 0, b); limb(0.35, 0.075, 0.07, DARK, c);
      var p = grp(0, -0.36, 0, c); box(0.2, 0.09, 0.32, DARK, 0, 0, 0.08, p); p.rotation.x = 0.4;
      for (var q = 0; q < 3; q++) cone(0.026, 0.14, CLAW, -0.065 + q * 0.065, -0.01, 0.27, p, 4).rotation.x = PI / 2;
      a.userData.knee = b; a.userData.ankle = c; return a;
    }
    var legL = leg(1), legR = leg(-1);
    // queue
    var tail = grp(0, 0.06, -0.2, hips); box(0.15, 0.15, 0.4, FUR, 0, 0, -0.2, tail);
    var tl2 = grp(0, 0, -0.4, tail); box(0.19, 0.19, 0.4, DARK, 0, 0, -0.2, tl2);
    var tl3 = grp(0, 0, -0.4, tl2); cone(0.11, 0.34, DARK, 0, 0, -0.15, tl3, 5).rotation.x = -PI / 2;
    var lastT = 0;
    function ap(o, x, y, z, k) { var r = o.rotation; r.x += (x - r.x) * k; r.y += ((y || 0) - r.y) * k; r.z += ((z || 0) - r.z) * k; }
    var w = {
      root: root, head: head, jaw: jaw,
      // s : {phase, amt, t, swing, side, howl, hurt, dead}
      pose: function (s) {
        var dtp = Math.min(0.1, Math.max(0.001, s.t - lastT)); lastT = s.t;
        var k = Math.min(1, dtp * 22), t = s.t + seed, ph = s.phase * 0.82, a = s.amt, sw = Math.sin(ph), cw = Math.cos(ph), br = Math.sin(t * 2.6), idle = 1 - a;
        var hy = 1.1 + Math.abs(cw) * 0.14 * a - 0.07 * a + br * 0.018, spx = 0.3 + 0.32 * a, spy = -sw * 0.26 * a, hdx = -0.22 - 0.28 * a, hdy = Math.sin(t * 0.7) * 0.32 * idle, jw = 0.1 + Math.max(0, br) * 0.09 + a * 0.12;
        var tLx = -0.6 + sw * 0.8 * a, tRx = -0.6 - sw * 0.8 * a, kL = 1.3 + Math.max(0, cw) * 0.65 * a, kR = 1.3 + Math.max(0, -cw) * 0.65 * a, anL = -1.1 - Math.max(0, cw) * 0.3 * a, anR = -1.1 - Math.max(0, -cw) * 0.3 * a;
        var aLx = -0.2 - sw * 0.95 * a + br * 0.03, aRx = -0.2 + sw * 0.95 * a - br * 0.03, eL = -0.42 - 0.55 * a, eR = eL, aLz = 0.2, aRz = -0.2, cs = 1 + br * 0.028;
        var tx = -0.65 + 0.6 * a, ty = Math.sin(t * 3.1) * (0.3 + 0.2 * a);
        if (s.swing >= 0) {
          k = Math.max(k, Math.min(1, dtp * 45));
          var wf = s.wf || 0.25, se = wf + (1 - wf) * 0.4, q = s.swing, wd = ease(q / wf), e = q < wf ? 0 : strike((q - wf) / (se - wf)), rc = q < se ? 0 : ease((q - se) / (1 - se)), sd = s.side ? 1 : -1;
          var ax = -2.5 * wd + 3.2 * e - 0.9 * rc, az = (0.75 * wd - 1.3 * e + 0.55 * rc);
          if (sd > 0) { aLx = ax; aLz = 0.2 + az; eL = -0.3; aRx = 0.45 * wd * (1 - rc); } else { aRx = ax; aRz = -0.2 - az; eR = -0.3; aLx = 0.45 * wd * (1 - rc); }
          spy = sd * (-0.55 * wd + 1.1 * e - 0.55 * rc); spx += 0.3 * Math.sin(Math.min(1, q * 1.3) * PI); jw = 0.25 + 0.6 * wd * (1 - rc); hdy = 0;
        }
        if (s.howl > 0 && s.howl < 1) {
          var hb = s.howl < 0.18 ? ease(s.howl / 0.18) : s.howl > 0.82 ? ease((1 - s.howl) / 0.18) : 1;
          spx = lerp(spx, -0.32, hb); hdx = lerp(hdx, -1.05, hb); jw = lerp(jw, 0.85 + Math.sin(t * 30) * 0.03, hb); hdy = 0;
          aLx = lerp(aLx, 0.35, hb); aRx = lerp(aRx, 0.35, hb); aLz = lerp(aLz, 0.95, hb); aRz = lerp(aRz, -0.95, hb); eL = eR = lerp(eL, -0.35, hb); cs += 0.08 * hb; tx = lerp(tx, 0.3, hb);
        }
        if (s.hurt > 0) { spx -= 0.3 * s.hurt; hdx += 0.3 * s.hurt; }
        hips.position.y += (hy - hips.position.y) * k;
        ap(spine, spx, spy, 0, k); ap(head, hdx, hdy, 0, k); ap(jaw, jw, 0, 0, k); chest.scale.setScalar(cs);
        ap(legL, tLx, 0, 0, k); ap(legR, tRx, 0, 0, k); ap(legL.userData.knee, kL, 0, 0, k); ap(legR.userData.knee, kR, 0, 0, k); ap(legL.userData.ankle, anL, 0, 0, k); ap(legR.userData.ankle, anR, 0, 0, k);
        ap(armL, aLx, 0, aLz, k); ap(armR, aRx, 0, aRz, k); ap(armL.userData.bend, eL, 0, 0, k); ap(armR.userData.bend, eR, 0, 0, k);
        ap(tail, tx, ty, 0, k); tl2.rotation.y = Math.sin(t * 3.1 - 0.8) * 0.4; tl3.rotation.y = Math.sin(t * 3.1 - 1.6) * 0.4;
        earL.rotation.x = -0.3 + Math.sin(t * 1.3) * 0.08; earR.rotation.x = -0.3 + Math.cos(t * 1.1) * 0.08;
        root.rotation.z = s.dead ? 1.5 * ease(Math.min(1, s.dead)) : (s.bank || 0);
      }
    };
    return w;
  };
  M.wolf = M.werewolf;

  // ---------- Animaux ----------
  function beast(o) {
    var root = new THREE.Group(), g = grp(0, 0, 0, root), legH = o.legH, by = legH + o.bh / 2;
    blob(Math.max(o.bw, o.bd * 0.6) * 0.75, root);
    var body = grp(0, by, 0, g);
    if (o.round) { var bm = mesh(geo('ico', 0.5, 1), mat(o.color), 0, 0, 0, body); bm.scale.set(o.bw, o.bh, o.bd); }
    else box(o.bw, o.bh, o.bd, o.color, 0, 0, 0, body);
    var head = grp(0, o.bh * 0.22 + (o.headUp || 0), o.bd / 2 - 0.02, body);
    var tail = grp(0, o.bh * 0.25, -o.bd / 2, body);
    var legs = [], lw = o.legW || 0.12, n = o.two ? 2 : 4;
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].slice(0, n).forEach(function (p) {
      var piv = grp(p[0] * (o.bw / 2 - lw * 0.55), legH, o.two ? 0 : p[1] * (o.bd / 2 - lw * 0.9), g);
      box(lw, legH, lw, o.legColor || o.color, 0, -legH / 2, 0, piv);
      if (o.hoof) box(lw * 1.1, legH * 0.18, lw * 1.15, o.hoof, 0, -legH * 0.92, 0, piv);
      legs.push(piv);
    });
    return { root: root, g: g, body: body, head: head, legs: legs, tail: tail, by: by, o: o };
  }
  function eyes(q, x, y, z, s, col, em) { box(s, s, s * 0.6, col || 0x111111, x, y, z, q.head, em); box(s, s, s * 0.6, col || 0x111111, -x, y, z, q.head, em); }
  function ears(q, x, y, z, w, h, col, tilt) { var a = box(w, h, w * 0.5, col, x, y, z, q.head); a.rotation.z = -(tilt || 0); var b = box(w, h, w * 0.5, col, -x, y, z, q.head); b.rotation.z = tilt || 0; return [a, b]; }

  M.animal = function (kind) {
    var q, x = {}, i, seed = Math.random() * 100;
    switch (kind) {
      case 'poule':
        q = beast({ bw: 0.3, bh: 0.3, bd: 0.42, color: 0xf6f3ea, legH: 0.2, legW: 0.04, legColor: 0xe6a020, two: true, round: true, headUp: 0.12 });
        sph(0.1, 0xf6f3ea, 0, 0.1, 0.04, q.head); box(0.03, 0.08, 0.12, 0xd62828, 0, 0.21, 0.04, q.head); cone(0.035, 0.1, 0xf0a818, 0, 0.09, 0.15, q.head, 4).rotation.x = PI / 2;
        box(0.03, 0.05, 0.03, 0xd62828, 0, 0.02, 0.12, q.head); eyes(q, 0.07, 0.13, 0.09, 0.03);
        var tf = box(0.2, 0.22, 0.04, 0xe8e2d2, 0, 0.1, -0.02, q.tail); tf.rotation.x = -0.6;
        x.wings = [box(0.04, 0.16, 0.26, 0xe6e0d0, 0.15, 0.02, -0.02, q.body), box(0.04, 0.16, 0.26, 0xe6e0d0, -0.15, 0.02, -0.02, q.body)];
        x.graze = 2; break;
      case 'mouton':
        q = beast({ bw: 0.66, bh: 0.56, bd: 0.92, color: 0xf3efe4, legH: 0.34, legW: 0.09, legColor: 0x35312e, round: true });
        mesh(geo('ico', 0.3, 1), mat(0xfaf7ee), 0.14, 0.2, 0.2, q.body); mesh(geo('ico', 0.28, 1), mat(0xe9e4d6), -0.15, 0.2, -0.2, q.body); mesh(geo('ico', 0.2, 1), mat(0xfaf7ee), 0, 0.16, 0.06, q.head);
        box(0.24, 0.26, 0.3, 0x35312e, 0, 0, 0.14, q.head); ears(q, 0.17, 0.04, 0.06, 0.12, 0.07, 0x35312e, 0.3); eyes(q, 0.1, 0.05, 0.28, 0.04, 0xffffff);
        sph(0.09, 0xf3efe4, 0, 0, -0.04, q.tail); x.graze = 1; break;
      case 'vache':
        q = beast({ bw: 0.74, bh: 0.68, bd: 1.3, color: 0xf5f3ee, legH: 0.55, legW: 0.14, legColor: 0xf0eee8, hoof: 0x2c2826 });
        box(0.76, 0.34, 0.4, 0x24211f, 0, 0.14, 0.2, q.body); box(0.76, 0.3, 0.36, 0x24211f, 0, -0.06, -0.36, q.body); box(0.3, 0.12, 0.26, 0xf2a3b4, 0, -0.38, -0.3, q.body);
        box(0.36, 0.38, 0.44, 0xf5f3ee, 0, 0.02, 0.2, q.head); box(0.3, 0.2, 0.14, 0xf2b8c0, 0, -0.08, 0.44, q.head); box(0.36, 0.2, 0.2, 0x24211f, 0, 0.14, 0.1, q.head);
        cone(0.04, 0.2, 0xe9e2cf, 0.16, 0.3, 0.1, q.head, 5).rotation.z = -0.5; cone(0.04, 0.2, 0xe9e2cf, -0.16, 0.3, 0.1, q.head, 5).rotation.z = 0.5;
        ears(q, 0.25, 0.12, 0.08, 0.16, 0.09, 0x24211f, 0.2); eyes(q, 0.19, 0.08, 0.3, 0.05);
        box(0.05, 0.5, 0.05, 0xf5f3ee, 0, -0.25, -0.02, q.tail); sph(0.07, 0x24211f, 0, -0.52, -0.02, q.tail); x.graze = 1; x.tailHang = true; break;
      case 'lion':
        q = beast({ bw: 0.56, bh: 0.52, bd: 1.15, color: 0xdba646, legH: 0.5, legW: 0.15, legColor: 0xd09a3c });
        mesh(geo('ico', 0.46, 1), mat(0x8f5a1c), 0, 0.12, 0.02, q.head); mesh(geo('ico', 0.36, 1), mat(0xa46a22), 0, -0.02, -0.14, q.head);
        box(0.36, 0.36, 0.36, 0xdba646, 0, 0.1, 0.22, q.head); box(0.22, 0.17, 0.16, 0xf0d9a0, 0, 0.02, 0.44, q.head); box(0.09, 0.06, 0.04, 0x2a1a10, 0, 0.09, 0.53, q.head);
        ears(q, 0.16, 0.32, 0.16, 0.1, 0.1, 0x8f5a1c); eyes(q, 0.1, 0.17, 0.41, 0.045, 0xffd23a, 0x664400);
        x.jaw = grp(0, -0.06, 0.34, q.head); box(0.18, 0.05, 0.16, 0xc48f38, 0, -0.03, 0.08, x.jaw); cone(0.02, 0.07, 0xffffff, 0.06, 0.03, 0.13, x.jaw, 4); cone(0.02, 0.07, 0xffffff, -0.06, 0.03, 0.13, x.jaw, 4);
        box(0.07, 0.07, 0.6, 0xdba646, 0, 0, -0.3, q.tail); sph(0.09, 0x8f5a1c, 0, 0, -0.62, q.tail); break;
      case 'tigre':
        q = beast({ bw: 0.56, bh: 0.52, bd: 1.2, color: 0xe8862a, legH: 0.5, legW: 0.15, legColor: 0xe07e24 });
        for (i = 0; i < 5; i++) box(0.58, 0.3, 0.07, 0x18130f, 0, 0.12, -0.44 + i * 0.22, q.body);
        box(0.5, 0.1, 1.0, 0xf6ead8, 0, -0.23, 0, q.body);
        box(0.4, 0.38, 0.38, 0xe8862a, 0, 0.1, 0.2, q.head); box(0.24, 0.18, 0.16, 0xf6ead8, 0, 0.02, 0.43, q.head); box(0.09, 0.06, 0.04, 0x3a1a1a, 0, 0.09, 0.52, q.head);
        box(0.42, 0.05, 0.1, 0x18130f, 0, 0.3, 0.16, q.head); ears(q, 0.16, 0.33, 0.12, 0.11, 0.11, 0x18130f); eyes(q, 0.1, 0.17, 0.4, 0.045, 0xb8ff5a, 0x335500);
        x.jaw = grp(0, -0.06, 0.34, q.head); box(0.2, 0.05, 0.16, 0xf0e2cc, 0, -0.03, 0.08, x.jaw); cone(0.02, 0.07, 0xffffff, 0.06, 0.03, 0.13, x.jaw, 4); cone(0.02, 0.07, 0xffffff, -0.06, 0.03, 0.13, x.jaw, 4);
        box(0.08, 0.08, 0.66, 0xe8862a, 0, 0, -0.33, q.tail); box(0.09, 0.09, 0.14, 0x18130f, 0, 0, -0.66, q.tail); break;
      case 'elephant':
        q = beast({ bw: 1.5, bh: 1.45, bd: 2.2, color: 0x8f9298, legH: 1.05, legW: 0.46, legColor: 0x858890, hoof: 0xd9d5c8, round: true });
        mesh(geo('ico', 0.62, 1), mat(0x8f9298), 0, 0.1, 0.38, q.head).scale.set(1, 1.1, 1);
        x.ears = [grp(0.5, 0.2, 0.3, q.head), grp(-0.5, 0.2, 0.3, q.head)];
        box(0.75, 0.95, 0.07, 0x7f8289, 0.36, -0.1, 0, x.ears[0]); box(0.75, 0.95, 0.07, 0x7f8289, -0.36, -0.1, 0, x.ears[1]);
        x.trunk = [grp(0, -0.12, 0.9, q.head)]; mesh(geo('cyl', 0.2, 0.16, 0.6, 7), mat(0x8f9298), 0, -0.3, 0, x.trunk[0]);
        x.trunk.push(grp(0, -0.6, 0, x.trunk[0])); mesh(geo('cyl', 0.16, 0.12, 0.55, 7), mat(0x8f9298), 0, -0.27, 0, x.trunk[1]);
        x.trunk.push(grp(0, -0.55, 0, x.trunk[1])); mesh(geo('cyl', 0.12, 0.1, 0.45, 7), mat(0x858890), 0, -0.22, 0, x.trunk[2]);
        var tk1 = cone(0.08, 0.8, 0xf7f2e0, 0.33, -0.36, 0.95, q.head, 6); tk1.rotation.x = 1.9; var tk2 = cone(0.08, 0.8, 0xf7f2e0, -0.33, -0.36, 0.95, q.head, 6); tk2.rotation.x = 1.9;
        eyes(q, 0.42, 0.28, 0.82, 0.07); box(0.07, 0.6, 0.07, 0x858890, 0, -0.3, 0, q.tail); x.tailHang = true; break;
      case 'ours':
        q = beast({ bw: 1.0, bh: 0.95, bd: 1.6, color: 0xf4f8fb, legH: 0.6, legW: 0.28, legColor: 0xe9eef3, round: true });
        mesh(geo('ico', 0.4, 1), mat(0xf4f8fb), 0, 0.1, 0.28, q.head); box(0.26, 0.2, 0.26, 0xe6ecf2, 0, 0.0, 0.56, q.head); box(0.12, 0.08, 0.06, 0x16161a, 0, 0.06, 0.7, q.head);
        sph(0.1, 0xe2e8ee, 0.25, 0.42, 0.2, q.head); sph(0.1, 0xe2e8ee, -0.25, 0.42, 0.2, q.head); eyes(q, 0.16, 0.2, 0.6, 0.05);
        x.jaw = grp(0, -0.1, 0.46, q.head); box(0.22, 0.06, 0.22, 0xdfe5ea, 0, -0.03, 0.1, x.jaw); cone(0.025, 0.08, 0xffffff, 0.07, 0.03, 0.18, x.jaw, 4); cone(0.025, 0.08, 0xffffff, -0.07, 0.03, 0.18, x.jaw, 4);
        sph(0.12, 0xf4f8fb, 0, 0, -0.03, q.tail); break;
      case 'croco':
        q = beast({ bw: 0.6, bh: 0.3, bd: 1.7, color: 0x4f7d3a, legH: 0.18, legW: 0.13, legColor: 0x47703a });
        box(0.5, 0.06, 1.5, 0x8fa860, 0, -0.14, 0, q.body);
        for (i = 0; i < 7; i++) cone(0.07, 0.14, 0x3d6430, (i % 2 ? 0.1 : -0.1), 0.2, -0.7 + i * 0.22, q.body, 4);
        box(0.42, 0.2, 0.9, 0x4f7d3a, 0, 0.0, 0.45, q.head); sph(0.08, 0x47703a, 0.14, 0.13, 0.1, q.head); sph(0.08, 0x47703a, -0.14, 0.13, 0.1, q.head);
        eyes(q, 0.14, 0.15, 0.16, 0.055, 0xffe14a, 0x886600);
        for (i = 0; i < 5; i++) { cone(0.025, 0.08, 0xffffff, 0.17, -0.12, 0.2 + i * 0.15, q.head, 4).rotation.x = PI; cone(0.025, 0.08, 0xffffff, -0.17, -0.12, 0.2 + i * 0.15, q.head, 4).rotation.x = PI; }
        x.jaw = grp(0, -0.1, 0.05, q.head); box(0.38, 0.08, 0.85, 0x8fa860, 0, -0.04, 0.42, x.jaw);
        x.tailSeg = [q.tail]; box(0.4, 0.22, 0.6, 0x4f7d3a, 0, -0.06, -0.3, q.tail);
        x.tailSeg.push(grp(0, -0.06, -0.6, q.tail)); box(0.26, 0.18, 0.55, 0x47703a, 0, 0, -0.27, x.tailSeg[1]);
        x.tailSeg.push(grp(0, 0, -0.55, x.tailSeg[1])); box(0.14, 0.12, 0.5, 0x3d6430, 0, 0, -0.25, x.tailSeg[2]); x.low = true; break;
      case 'salamandre':
        q = beast({ bw: 0.46, bh: 0.28, bd: 1.15, color: 0xb5381c, legH: 0.18, legW: 0.11, legColor: 0x8c2a14 });
        for (i = 0; i < 4; i++) box(0.14, 0.05, 0.14, 0xffc83a, (i % 2 ? 0.08 : -0.08), 0.15, -0.4 + i * 0.26, q.body, 0xff8a00);
        box(0.38, 0.24, 0.42, 0xb5381c, 0, 0.02, 0.2, q.head); eyes(q, 0.14, 0.12, 0.3, 0.06, 0xffe680, 0xffaa00);
        x.jaw = grp(0, -0.08, 0.05, q.head); box(0.34, 0.06, 0.38, 0x8c2a14, 0, -0.03, 0.18, x.jaw);
        x.tailSeg = [q.tail]; box(0.26, 0.18, 0.45, 0xb5381c, 0, -0.03, -0.22, q.tail);
        x.tailSeg.push(grp(0, -0.03, -0.45, q.tail)); box(0.16, 0.13, 0.42, 0x8c2a14, 0, 0, -0.2, x.tailSeg[1]);
        x.tailSeg.push(grp(0, 0, -0.42, x.tailSeg[1])); cone(0.07, 0.3, 0xffc83a, 0, 0, -0.14, x.tailSeg[2], 5, 0xff8a00).rotation.x = -PI / 2; x.low = true; break;
    }
    var gait = [0, PI, PI, 0], hx0 = q.head.rotation.x;
    return {
      root: q.root, legs: q.legs, kind: kind,
      // atk : 0..1 (élan d'attaque) ; flee : vrai si panique
      pose: function (phase, amt, t, atk) {
        t += seed; atk = atk || 0;
        var n = q.legs.length, i2, idle = 1 - amt, br = Math.sin(t * 2.2);
        for (i2 = 0; i2 < n; i2++) q.legs[i2].rotation.x = Math.sin(phase + (n === 2 ? i2 * PI : gait[i2])) * 0.8 * amt;
        q.g.position.y = Math.abs(Math.cos(phase)) * (x.low ? 0.02 : 0.05) * amt; q.g.position.z = Math.sin(atk * PI) * 0.45;
        q.body.rotation.z = Math.sin(phase) * 0.045 * amt; q.body.rotation.x = -Math.sin(atk * PI) * 0.18;
        q.body.scale.y = 1 + br * 0.02 * idle;
        var hx = Math.sin(phase * 2) * 0.05 * amt, hy = 0;
        if (x.graze) {
          var gz = ease((Math.sin(t * 0.45) - 0.2) * 3) * idle;
          hx += gz * (x.graze === 2 ? 0.5 + Math.abs(Math.sin(t * 7)) * 0.6 : 0.85 + Math.sin(t * 5) * 0.05);
          if (x.graze === 2 && !gz) hy = Math.sin(t * 2.3) > 0.6 ? 0.5 : Math.sin(t * 1.7) < -0.6 ? -0.5 : 0;
        } else hy = Math.sin(t * 0.6) * 0.35 * idle;
        hx -= Math.sin(atk * PI) * 0.25;
        q.head.rotation.x += (hx0 + hx - q.head.rotation.x) * 0.25; q.head.rotation.y += (hy - q.head.rotation.y) * 0.15;
        if (x.jaw) x.jaw.rotation.x = Math.sin(atk * PI) * 0.7 + (x.low ? Math.max(0, Math.sin(t * 0.5)) * 0.25 * idle : 0);
        if (x.tailSeg) { for (i2 = 0; i2 < x.tailSeg.length; i2++) x.tailSeg[i2].rotation.y = Math.sin(t * 2.4 + phase - i2 * 0.9) * 0.3; }
        else { q.tail.rotation.y = Math.sin(t * (x.tailHang ? 2 : 3.4)) * 0.35; if (x.tailHang) q.tail.rotation.z = Math.sin(t * 2) * 0.25; }
        if (x.wings) { var f = amt > 0.6 ? Math.sin(t * 30) * 0.9 : 0; x.wings[0].rotation.z = -Math.abs(f); x.wings[1].rotation.z = Math.abs(f); }
        if (x.ears) { var fl = Math.sin(t * 1.6) * 0.3 + 0.25; x.ears[0].rotation.y = -fl; x.ears[1].rotation.y = fl; }
        if (x.trunk) { x.trunk[0].rotation.x = 0.15 + Math.sin(t * 1.1) * 0.12 - Math.sin(atk * PI) * 1.2; x.trunk[1].rotation.x = 0.2 + Math.sin(t * 1.1 - 0.8) * 0.2; x.trunk[2].rotation.x = 0.4 + Math.sin(t * 1.1 - 1.6) * 0.3; x.trunk[0].rotation.z = Math.sin(t * 0.7) * 0.15; }
      }
    };
  };

  // ---------- Décors ----------
  var winMat = null;
  M.windowMat = function () { return winMat || (winMat = new THREE.MeshPhongMaterial({ color: 0x9fd3ee, emissive: 0xffb347, emissiveIntensity: 0, flatShading: true })); };
  var fireMat = null;
  M.fireMat = function () { return fireMat || (fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a1a })); };
  M.chest = function () {
    var root = new THREE.Group(), body = grp(0, 0, 0, root), K = 1.5;      // coffre 1,5 fois plus grand qu'avant : on le voit dans l'herbe
    body.scale.setScalar(K);
    box(0.95, 0.5, 0.65, 0x8a5a2b, 0, 0.25, 0, body); box(0.99, 0.09, 0.69, 0xf0b81c, 0, 0.1, 0, body, 0x8a6400);
    box(0.1, 0.5, 0.67, 0xe0a81a, 0.3, 0.25, 0, body, 0x6a4a00); box(0.1, 0.5, 0.67, 0xe0a81a, -0.3, 0.25, 0, body, 0x6a4a00);
    var lid = grp(0, 0.5, -0.32, body);
    box(0.95, 0.16, 0.65, 0x9c6a35, 0, 0.08, 0.32, lid); box(0.85, 0.1, 0.55, 0xa87840, 0, 0.2, 0.32, lid);
    box(0.99, 0.06, 0.69, 0xf0b81c, 0, 0.03, 0.32, lid, 0x8a6400); box(0.14, 0.18, 0.06, 0xffd84a, 0, 0.0, 0.67, lid, 0xa07800);
    var glowM = new THREE.MeshBasicMaterial({ color: 0xffe48a, transparent: true, opacity: 0, depthWrite: false });
    mesh(geo('box', 0.8, 0.02, 0.5), glowM, 0, 0.5, 0, body);
    // rayon de lumière dorée au-dessus d'un coffre fermé : large, haut et hors du brouillard, on le repère de loin de jour comme de nuit
    var beamM = new THREE.MeshBasicMaterial({ color: 0xffc83a, map: beamTex(), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, fog: false });
    var beam = mesh(beamGeo(), beamM, 0, 12.5, 0, root); beam.renderOrder = 2;
    // halo doré au sol autour du coffre
    var haloM = new THREE.MeshBasicMaterial({ color: 0xffd45a, map: haloTex(), transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    var halo = mesh(haloGeo(), haloM, 0, 0.06, 0, root); halo.rotation.x = -Math.PI / 2;
    root.userData.lid = lid; root.userData.open = 0; root.userData.target = 0; root.userData.glow = glowM;
    root.userData.setOpen = function (o, instant) { root.userData.target = o ? 1 : 0; if (instant) { root.userData.open = root.userData.target; lid.rotation.x = -1.3 * root.userData.open; } };
    root.userData.tick = function (dt, t) {
      var u = root.userData; if (u.open !== u.target) { u.open += Math.sign(u.target - u.open) * Math.min(Math.abs(u.target - u.open), dt * 3.2); var e = ease(u.open); lid.rotation.x = -1.3 * e - Math.sin(e * PI) * 0.25; glowM.opacity = Math.sin(e * PI) * 0.9; }
      if (!u.target) { body.scale.y = K * (1 + Math.max(0, Math.sin(t * 2.2 + root.position.x)) * 0.03); } else body.scale.y = K;
      var shut = 1 - u.open, bo = shut * (0.5 + 0.15 * Math.sin(t * 2.4 + root.position.z)); beamM.opacity = bo; beam.visible = bo > 0.01;
      haloM.opacity = shut * (0.55 + 0.2 * Math.sin(t * 3 + root.position.x)); halo.visible = shut > 0.01;
      beam.rotation.y = t * 0.6;
    };
    return root;
  };
  var beamG = null, beamT = null, haloG = null, haloT = null;
  function beamGeo() { if (!beamG) { beamG = new THREE.CylinderGeometry(0.7, 1.5, 25, 12, 1, true); beamG.userData.shared = true; } return beamG; }
  function beamTex() {
    if (beamT) return beamT;
    var cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
    var c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    c.fillStyle = g; c.fillRect(0, 0, 4, 64);
    beamT = new THREE.CanvasTexture(cv); beamT.userData = { shared: true };
    return beamT;
  }
  function haloGeo() { if (!haloG) { haloG = new THREE.PlaneGeometry(3.4, 3.4); haloG.userData.shared = true; } return haloG; }
  function haloTex() {
    if (haloT) return haloT;
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    haloT = new THREE.CanvasTexture(cv); haloT.userData = { shared: true };
    return haloT;
  }
  M.forge = function () {
    var g = new THREE.Group();
    box(1.6, 0.3, 1.3, 0x4c4c52, 0, 0.15, 0, g); box(1.45, 0.7, 1.15, 0x6c6c72, 0, 0.62, 0, g); box(1.7, 0.16, 1.4, 0x55555b, 0, 1.03, 0, g);
    box(0.44, 1.3, 0.44, 0x5a5a60, -0.45, 1.7, -0.32, g); box(0.54, 0.12, 0.54, 0x47474c, -0.45, 2.38, -0.32, g);
    var fire = mesh(geo('box', 0.72, 0.42, 0.08), M.fireMat(), 0, 0.56, 0.58, g); box(0.86, 0.1, 0.1, 0x3a3a3e, 0, 0.82, 0.6, g);
    box(0.56, 0.1, 0.3, 0x2a2a2e, 0.38, 1.16, 0.12, g); box(0.36, 0.16, 0.2, 0x2a2a2e, 0.38, 1.28, 0.12, g); box(0.2, 0.1, 0.16, 0x2a2a2e, 0.7, 1.3, 0.12, g);
    var hm = grp(0.1, 1.2, 0.4, g); box(0.05, 0.4, 0.05, 0x7a5535, 0, 0.2, 0, hm); box(0.12, 0.12, 0.24, 0x8a8a90, 0, 0.42, 0, hm); hm.rotation.z = 1.2;
    g.userData.fire = fire; g.userData.smoke = [-0.45, 2.5, -0.32];
    return g;
  };
  M.campfire = function () {
    var g = new THREE.Group();
    for (var i = 0; i < 8; i++) { var a = i / 8 * 6.28; var r = mesh(geo('ico', 0.14, 0), mat(i % 2 ? 0x7d7d82 : 0x8f8f95), Math.cos(a) * 0.58, 0.08, Math.sin(a) * 0.58, g); r.scale.y = 0.7; r.rotation.y = a; }
    for (i = 0; i < 3; i++) { var l = mesh(geo('cyl', 0.07, 0.07, 0.95, 6), mat(0x5e4025), 0, 0.14 + i * 0.03, 0, g); l.rotation.z = PI / 2 - 0.2; l.rotation.y = i * 2.1; }
    mesh(geo('circ', 0.5), mat(0x2a2420), 0, 0.02, 0, g);
    var fm = M.fireMat(), ym = new THREE.MeshBasicMaterial({ color: 0xffd84a });
    var fl = mesh(geo('cone', 0.3, 0.85, 6), fm, 0, 0.55, 0, g), fl2 = mesh(geo('cone', 0.17, 0.6, 5), ym, 0.04, 0.45, 0.03, g), fl3 = mesh(geo('cone', 0.14, 0.5, 5), fm, -0.14, 0.38, 0.08, g);
    g.userData.flames = [fl, fl2, fl3]; g.userData.smoke = [0, 1.1, 0]; g.userData.embers = true;
    return g;
  };
  M.hut = function (col) {
    var g = new THREE.Group(), beam = 0x4f3520, roofC = 0x9a3f2c;
    box(3.7, 0.36, 3.3, 0x77777c, 0, 0.18, 0, g);                         // soubassement de pierre
    box(3.4, 1.9, 3.0, col, 0, 1.3, 0, g);
    [[1.7, 1.5], [-1.7, 1.5], [1.7, -1.5], [-1.7, -1.5]].forEach(function (p) { box(0.2, 2.0, 0.2, beam, p[0], 1.3, p[1], g); });
    box(3.6, 0.16, 0.16, beam, 0, 2.28, 1.5, g); box(3.6, 0.16, 0.16, beam, 0, 2.28, -1.5, g); box(0.16, 0.16, 3.2, beam, 1.7, 2.28, 0, g); box(0.16, 0.16, 3.2, beam, -1.7, 2.28, 0, g);
    var x1 = box(0.12, 2.2, 0.06, beam, 1.0, 1.3, 1.52, g); x1.rotation.z = 0.5; var x2 = box(0.12, 2.2, 0.06, beam, -1.0, 1.3, -1.52, g); x2.rotation.z = -0.5;
    var roof = cone(3.25, 1.9, roofC, 0, 3.28, 0, g, 4); roof.rotation.y = PI / 4;
    var roof2 = cone(3.45, 0.5, 0x7d3122, 0, 2.52, 0, g, 4); roof2.rotation.y = PI / 4;
    box(0.5, 1.2, 0.5, 0x6c6c72, 1.0, 3.3, -0.6, g); box(0.62, 0.14, 0.62, 0x55555b, 1.0, 3.95, -0.6, g);
    box(0.95, 1.55, 0.1, beam, 0, 1.12, 1.52, g); box(0.75, 1.35, 0.08, 0x6b4526, 0, 1.06, 1.56, g); sph(0.05, 0xd4a017, 0.25, 1.05, 1.62, g);
    var wm = M.windowMat();
    [[1.1, 1.52, 0], [-1.1, 1.52, 0], [1.72, 0, 1], [-1.72, 0, 1]].forEach(function (p) {
      var fr = box(p[2] ? 0.08 : 0.74, 0.74, p[2] ? 0.74 : 0.08, beam, p[0], 1.5, p[1], g);
      var gl = mesh(geo('box', p[2] ? 0.1 : 0.56, 0.56, p[2] ? 0.56 : 0.1), wm, p[0], 1.5, p[1], g);
      box(p[2] ? 0.12 : 0.05, 0.56, p[2] ? 0.05 : 0.12, beam, p[0], 1.5, p[1], g);
    });
    g.userData.smoke = [1.0, 4.1, -0.6];
    return g;
  };
  M.tomb = function () {
    var g = new THREE.Group();
    var m = mesh(geo('ico', 0.6, 0), mat(0x6b5a45), 0, 0.02, 0.1, g); m.scale.set(1, 0.25, 1.4);
    box(0.5, 0.7, 0.14, 0x9a9aa0, 0, 0.4, -0.7, g); mesh(geo('cyl', 0.25, 0.25, 0.14, 10), mat(0x9a9aa0), 0, 0.75, -0.7, g).rotation.x = PI / 2;
    box(0.06, 0.3, 0.04, 0x55555b, 0, 0.52, -0.62, g); box(0.2, 0.06, 0.04, 0x55555b, 0, 0.58, -0.62, g);
    return g;
  };
  M.nameSprite = function (text, color) {
    var c = document.createElement('canvas'); c.width = 256; c.height = 64;
    var x = c.getContext('2d');
    x.font = 'bold 30px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.7)'; x.strokeText(text, 128, 34);
    x.fillStyle = color || '#fff'; x.fillText(text, 128, 34);
    var t = new THREE.CanvasTexture(c);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
    s.scale.set(1.6, 0.4, 1); s.renderOrder = 10;
    return s;
  };
