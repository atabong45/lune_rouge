// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import * as THREE from 'three';
import { LR } from '../../core/lr';
import '../../core/index';
/* Lune Rouge — effets : particules, particules d'ambiance, chiffres flottants, secousses de caméra. */
  var FX = LR.FX = { shakeX: 0, shakeY: 0, hitStop: 0 };
  var scene, N = 260, lit, glow, parts = [], dummy, tmpC, shake = 0;
  var amb = null, AN = 170, ambKind = '', ambP = [], texts = [], dotTex = null;

  function softDot() {
    var c = document.createElement('canvas'); c.width = c.height = 32;
    var x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  }
  FX.dotTexture = function () { return dotTex || (dotTex = softDot()); };

  FX.init = function (sc) {
    scene = sc; dummy = new THREE.Object3D(); tmpC = new THREE.Color();
    var geo = new THREE.TetrahedronGeometry(0.5, 0);
    function pool(mat) {
      var m = new THREE.InstancedMesh(geo, mat, N); m.frustumCulled = false;
      for (var i = 0; i < N; i++) { dummy.position.set(0, -999, 0); dummy.scale.setScalar(0); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, tmpC.setHex(0xffffff)); }
      scene.add(m); return m;
    }
    lit = pool(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    glow = pool(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    for (var i = 0; i < N * 2; i++) parts.push({ on: false, pool: i < N ? lit : glow, idx: i % N });
    // particules d'ambiance
    var g = new THREE.BufferGeometry(), pos = new Float32Array(AN * 3), col = new Float32Array(AN * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    amb = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.3, map: FX.dotTexture(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, alphaTest: 0.02 }));
    amb.frustumCulled = false; scene.add(amb);
    for (i = 0; i < AN; i++) ambP.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, s: Math.random() * 6.28, c: [1, 1, 1], b: 1 });
  };

  // o : {color, n, speed, up, size, life, glow, grav, spread}
  FX.burst = function (x, y, z, o) {
    if (!scene) return;
    o = o || {};
    var n = o.n || 8, base = o.glow ? N : 0, made = 0, cols = o.colors || [o.color || 0xffffff];
    for (var i = 0; i < N && made < n; i++) {
      var p = parts[base + i]; if (p.on) continue;
      var a = Math.random() * 6.28, sp = (o.speed || 3) * (0.4 + Math.random() * 0.8), sr = o.spread || 0.2;
      p.on = true; p.x = x + (Math.random() - 0.5) * sr; p.y = y + (Math.random() - 0.5) * sr; p.z = z + (Math.random() - 0.5) * sr;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = (o.up === undefined ? 3 : o.up) * (0.5 + Math.random() * 0.8);
      if (o.dir) { p.vx += o.dir[0]; p.vz += o.dir[1]; }
      p.life = p.max = (o.life || 0.6) * (0.7 + Math.random() * 0.6); p.size = (o.size || 0.16) * (0.6 + Math.random() * 0.8);
      p.grav = o.grav === undefined ? 12 : o.grav; p.rx = Math.random() * 6; p.rs = (Math.random() - 0.5) * 14; p.drag = o.drag || 0;
      p.pool.setColorAt(p.idx, tmpC.setHex(cols[(Math.random() * cols.length) | 0])); p.pool.instanceColor.needsUpdate = true;
      made++;
    }
  };
  FX.shake = function (a) { shake = Math.min(1.2, Math.max(shake, a)); };
  // poussée de caméra dans une direction (coup reçu / donné), amortie en ~0,2 s : se ressent mieux qu'une vibration au hasard
  var kick = { x: 0, z: 0, y: 0 }, shN = { x: 0, y: 0, tx: 0, ty: 0, t: 0 };
  FX.kickX = 0; FX.kickY = 0; FX.kickZ = 0;
  FX.kick = function (dx, dz, a) { var l = Math.hypot(dx, dz) || 1; kick.x += dx / l * a; kick.z += dz / l * a; kick.y -= a * 0.35; };
  // vibration du téléphone (désactivable dans les réglages)
  FX.vibOn = true;
  FX.haptic = function (ms) { try { if (FX.vibOn && navigator.vibrate) navigator.vibrate(ms); } catch (e) { } };
  FX.stop = function (t) { FX.hitStop = Math.max(FX.hitStop, t); };

  // chiffres / textes flottants
  FX.text = function (x, y, z, str, color, big) {
    if (!scene) return;
    var c = document.createElement('canvas'); c.width = 256; c.height = 80;
    var g = c.getContext('2d'); g.font = '900 ' + (big ? 54 : 44) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(str, 128, 42); g.fillStyle = color || '#fff'; g.fillText(str, 128, 42);
    var tex = new THREE.CanvasTexture(c), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
    sp.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5); sp.scale.set(1.9, 0.6, 1); sp.renderOrder = 20;
    scene.add(sp); texts.push({ sp: sp, t: 0, tex: tex });
    if (texts.length > 14) { var o = texts.shift(); scene.remove(o.sp); o.tex.dispose(); o.sp.material.dispose(); }
  };

  // type d'ambiance : 'leaves' | 'snow' | 'embers' | 'fireflies' | 'dust' | 'spores' | 'pollen' | ''
  FX.setAmbient = function (kind) {
    if (kind === ambKind) return; ambKind = kind;
    amb.material.blending = (kind === 'embers' || kind === 'fireflies' || kind === 'spores') ? THREE.AdditiveBlending : THREE.NormalBlending;
    amb.material.size = kind === 'snow' ? 0.22 : kind === 'leaves' ? 0.34 : kind === 'dust' ? 0.5 : kind === 'pollen' ? 0.16 : 0.3;
    amb.material.opacity = kind === 'dust' ? 0.35 : 1; amb.material.needsUpdate = true;
    for (var i = 0; i < AN; i++) ambP[i].y = -999;
  };
  function respawnAmb(p, cx, cy, cz, first) {
    var R = 26;
    p.x = cx + (Math.random() - 0.5) * R * 2; p.z = cz + (Math.random() - 0.5) * R * 2; p.s = Math.random() * 6.28; p.b = 1;
    switch (ambKind) {
      case 'snow': p.y = cy + (first ? Math.random() * 14 : 12 + Math.random() * 3); p.vy = -1.6 - Math.random(); p.vx = 0.8; p.vz = 0.3; p.c = [1, 1, 1]; break;
      case 'leaves': p.y = cy + (first ? Math.random() * 9 : 7 + Math.random() * 3); p.vy = -0.7 - Math.random() * 0.5; p.vx = 0.6; p.vz = 0.2;
        p.c = [[0.45, 0.75, 0.3], [0.85, 0.6, 0.2], [0.6, 0.8, 0.3], [0.9, 0.75, 0.3]][(Math.random() * 4) | 0]; break;
      case 'embers': p.y = cy + Math.random() * 2 - 1; p.vy = 0.8 + Math.random() * 1.6; p.vx = (Math.random() - 0.5); p.vz = (Math.random() - 0.5); p.c = [1, 0.45 + Math.random() * 0.3, 0.1]; break;
      case 'fireflies': p.y = cy + 0.4 + Math.random() * 3; p.vy = 0; p.vx = (Math.random() - 0.5) * 0.8; p.vz = (Math.random() - 0.5) * 0.8; p.c = [0.85, 1, 0.35]; break;
      case 'spores': p.y = cy + Math.random() * 6; p.vy = 0.25; p.vx = 0.5; p.vz = 0.3; p.c = [0.5, 0.95, 0.45]; break;
      case 'dust': p.y = cy + Math.random() * 3; p.vy = 0.05; p.vx = 2.2 + Math.random(); p.vz = 0.6; p.c = [0.93, 0.83, 0.6]; break;
      case 'pollen': p.y = cy + 0.3 + Math.random() * 4; p.vy = 0.08; p.vx = 0.3; p.vz = 0.15; p.c = [1, 1, 0.8]; break;
      default: p.y = -999;
    }
    p.life = 4 + Math.random() * 6;
  }

  FX.update = function (dt, cx, cy, cz) {
    if (!scene) return;
    var i, p, dl = false, dg = false;
    for (i = 0; i < parts.length; i++) {
      p = parts[i]; if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) { p.on = false; dummy.position.set(0, -999, 0); dummy.scale.setScalar(0); }
      else {
        p.vy -= p.grav * dt; if (p.drag) { var k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vz *= k; p.vy *= k; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.rs * dt;
        var s = p.size * Math.min(1, p.life / p.max * 2.2);
        dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(p.rx, p.rx * 0.7, 0); dummy.scale.setScalar(s);
      }
      dummy.updateMatrix(); p.pool.setMatrixAt(p.idx, dummy.matrix);
      if (p.pool === lit) dl = true; else dg = true;
    }
    if (dl) lit.instanceMatrix.needsUpdate = true; if (dg) glow.instanceMatrix.needsUpdate = true;
    // textes
    for (i = texts.length - 1; i >= 0; i--) {
      var t = texts[i]; t.t += dt; t.sp.position.y += dt * (1.6 - t.t); t.sp.material.opacity = Math.max(0, 1 - Math.pow(t.t / 0.95, 3));
      var sc = 1 + Math.max(0, 0.18 - t.t) * 3; t.sp.scale.set(1.9 * sc, 0.6 * sc, 1);
      if (t.t > 0.95) { scene.remove(t.sp); t.tex.dispose(); t.sp.material.dispose(); texts.splice(i, 1); }
    }
    // ambiance
    if (ambKind) {
      var camP = LR.Render && LR.Render.camera ? LR.Render.camera.position : null;
      var pos = amb.geometry.attributes.position.array, col = amb.geometry.attributes.color.array, now = performance.now() / 1000;
      for (i = 0; i < AN; i++) {
        p = ambP[i];
        if (p.y < -900 || Math.abs(p.x - cx) > 28 || Math.abs(p.z - cz) > 28 || p.y < cy - 3 || p.y > cy + 18 || (p.life -= dt) <= 0) respawnAmb(p, cx, cy, cz, p.y < -900);
        var wob = Math.sin(now * 1.7 + p.s);
        p.x += (p.vx + wob * (ambKind === 'leaves' ? 1.1 : ambKind === 'fireflies' ? 0.9 : 0.35)) * dt; p.y += (p.vy + (ambKind === 'fireflies' ? Math.cos(now * 1.3 + p.s) * 0.5 : 0)) * dt; p.z += (p.vz + Math.cos(now * 1.3 + p.s * 2) * 0.5) * dt;
        var cd = camP ? Math.hypot(p.x - camP.x, p.y - camP.y, p.z - camP.z) : 9;
        var b = (cd < 4 ? Math.max(0, (cd - 1.2) / 2.8) : 1) * (ambKind === 'fireflies' ? Math.max(0, Math.sin(now * 2.2 + p.s * 3)) : ambKind === 'embers' ? Math.min(1, p.life * 0.5) : 1);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 3] = p.c[0] * b; col[i * 3 + 1] = p.c[1] * b; col[i * 3 + 2] = p.c[2] * b;
      }
      amb.geometry.attributes.position.needsUpdate = true; amb.geometry.attributes.color.needsUpdate = true; amb.visible = true;
    } else amb.visible = false;
    // secousse
    // secousse : bruit lissé (nouvelle cible toutes les 40 ms) plutôt qu'un tirage par image
    if (shake > 0.001) {
      shake *= Math.pow(0.0015, dt); shN.t -= dt;
      if (shN.t <= 0) { shN.t = 0.04; shN.tx = (Math.random() - 0.5) * shake; shN.ty = (Math.random() - 0.5) * shake; }
      var ks = Math.min(1, dt * 30); shN.x += (shN.tx - shN.x) * ks; shN.y += (shN.ty - shN.y) * ks; FX.shakeX = shN.x; FX.shakeY = shN.y;
    } else { FX.shakeX = FX.shakeY = 0; shake = 0; shN.x = shN.y = 0; }
    var kd = Math.pow(0.0005, dt); kick.x *= kd; kick.y *= kd; kick.z *= kd; FX.kickX = kick.x; FX.kickY = kick.y; FX.kickZ = kick.z;
    if (FX.hitStop > 0) FX.hitStop -= dt;
  };
