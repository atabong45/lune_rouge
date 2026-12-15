// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import * as THREE from 'three';
import { LR } from '../../core/lr';
import '../../core/index';
/* Lune Rouge — rendu 3D : scène, ciel vivant, construction d'une zone (relief, végétation animée, minerais scintillants). */
  var D = LR.D, Mdl = LR.Models, FX = LR.FX;
  var Render = LR.Render = {};
  var clamp = LR.clamp, lerp = LR.lerp;

  var renderer, scene, camera, hemi, sun, torch, fireLights = [];
  var SH = null;   // géométries partagées
  var tmpC = new THREE.Color();
  var U = { uTime: { value: 0 } };
  var sky = null, dayK = 1, smokeAcc = 0, pr = 1, slowT = 0, fastT = 0;

  Render.init = function (canvas) {
    var dpr = window.devicePixelRatio || 1;
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: dpr < 1.8, powerPreference: 'high-performance' });
    pr = Math.min(dpr, 1.75); renderer.setPixelRatio(pr);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fd3ee);
    scene.fog = new THREE.Fog(0x9fd3ee, 70, 190);
    camera = new THREE.PerspectiveCamera(62, 1, 0.1, 420);
    hemi = new THREE.HemisphereLight(0xdff3ff, 0x6b7a4a, 0.85); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xfff2d6, 0.75); sun.position.set(0.6, 1, 0.4); scene.add(sun);
    torch = new THREE.PointLight(0xffa040, 0, 16, 2); scene.add(torch);
    for (var i = 0; i < 2; i++) { var fl = new THREE.PointLight(0xff8a30, 0, 15, 2); scene.add(fl); fireLights.push(fl); }
    Render.renderer = renderer; Render.scene = scene; Render.camera = camera; Render.torch = torch;
    initShared(); initSky();
    FX.init(scene);
    Render.resize();
    window.addEventListener('resize', Render.resize);
  };
  Render.resize = function () {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  Render.draw = function () { renderer.render(scene, camera); };
  // qualité graphique choisie dans les réglages : auto (adaptative), low, mid, high
  var quality = 'auto';
  Render.setQuality = function (q) {
    quality = q || 'auto';
    if (!renderer) return;
    var dpr = window.devicePixelRatio || 1;
    pr = quality === 'low' ? 0.7 : quality === 'mid' ? Math.min(dpr, 1) : Math.min(dpr, 1.75);
    renderer.setPixelRatio(pr); Render.resize(); slowT = 0;
  };
  // qualité adaptative : si l'appareil peine, on réduit la résolution de rendu
  Render.perf = function (dt) {
    if (quality !== 'auto') return;
    if (dt > 0.045) { slowT += dt; fastT = 0; } else { fastT += dt; if (fastT > 2) slowT = 0; }
    if (slowT > 3 && pr > 0.7) { pr = Math.max(0.7, pr - 0.25); renderer.setPixelRatio(pr); Render.resize(); slowT = 0; }
  };

  // ---------- fusion de géométries colorées ----------
  function merge(parts) {
    var pos = [], nor = [], col = [], i;
    parts.forEach(function (p) {
      var g = p.geo.clone();
      var m = new THREE.Matrix4();
      if (p.rx || p.ry || p.rz) m.makeRotationFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0));
      m.setPosition(p.x || 0, p.y || 0, p.z || 0);
      if (p.sx) m.scale(new THREE.Vector3(p.sx, p.sy, p.sz));
      g.applyMatrix4(m);
      if (g.index) g = g.toNonIndexed();
      g.computeVertexNormals();
      var P = g.attributes.position.array, N = g.attributes.normal.array, c = new THREE.Color(p.color);
      for (i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
      for (i = 0; i < P.length / 3; i++) col.push(c.r, c.g, c.b);
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.userData.shared = true;
    return out;
  }
  function initShared() {
    SH = {};
    var cyl = function (a, b, h, s) { return new THREE.CylinderGeometry(a, b, h, s || 6); };
    var cone = function (r, h, s) { return new THREE.ConeGeometry(r, h, s || 7); };
    var ico = function (r, d) { return new THREE.IcosahedronGeometry(r, d || 0); };
    var bx = function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
    var oct = function (r) { return new THREE.OctahedronGeometry(r, 0); };
    var trunk = 0x6e4a2e;
    SH.conifer = merge([{ geo: cyl(0.13, 0.22, 1.5), y: 0.75, color: trunk },
      { geo: cone(1.45, 1.7), y: 1.9, color: 0x256b40 }, { geo: cone(1.15, 1.5), y: 2.8, ry: 0.5, color: 0x2f7d4a }, { geo: cone(0.85, 1.4), y: 3.7, ry: 1.0, color: 0x3b8f54 }, { geo: cone(0.5, 1.1), y: 4.55, ry: 1.5, color: 0x4aa262 }]);
    SH.coniferSnow = merge([{ geo: cyl(0.13, 0.22, 1.5), y: 0.75, color: trunk },
      { geo: cone(1.45, 1.7), y: 1.9, color: 0x2c6e52 }, { geo: cone(1.2, 0.8), y: 2.45, color: 0xf4f9fd }, { geo: cone(1.15, 1.5), y: 2.8, ry: 0.5, color: 0x347a5a }, { geo: cone(0.95, 0.75), y: 3.3, ry: 0.5, color: 0xf4f9fd },
      { geo: cone(0.85, 1.4), y: 3.7, ry: 1.0, color: 0xe6f0f6 }, { geo: cone(0.5, 1.1), y: 4.55, ry: 1.5, color: 0xffffff }]);
    SH.broad = merge([{ geo: cyl(0.17, 0.3, 1.9), y: 0.95, color: trunk }, { geo: cyl(0.07, 0.11, 1.0), x: 0.4, y: 1.9, rz: -0.9, color: trunk }, { geo: cyl(0.06, 0.1, 0.9), x: -0.35, y: 2.0, z: 0.2, rz: 0.8, color: trunk },
      { geo: ico(1.25), y: 3.0, color: 0x3f9a40 }, { geo: ico(0.95), x: 0.95, y: 2.7, z: 0.3, color: 0x52b04a }, { geo: ico(0.85), x: -0.85, y: 2.75, z: -0.35, color: 0x358a3a }, { geo: ico(0.8), x: 0.1, y: 3.8, z: 0.3, color: 0x66c058 }, { geo: ico(0.7), x: -0.2, y: 2.9, z: 0.95, color: 0x48a648 }]);
    SH.stump = merge([{ geo: cyl(0.2, 0.3, 0.42), y: 0.21, color: 0x6a4a2b }, { geo: cyl(0.17, 0.17, 0.02), y: 0.43, color: 0xc9a573 }]);
    SH.rock = merge([{ geo: new THREE.DodecahedronGeometry(0.95, 0), y: 0.5, sx: 1, sy: 0.75, sz: 1, color: 0xffffff }, { geo: new THREE.DodecahedronGeometry(0.5, 0), x: 0.7, y: 0.28, z: 0.35, color: 0xe6e6e6 }, { geo: new THREE.DodecahedronGeometry(0.4, 0), x: -0.65, y: 0.22, z: -0.45, color: 0xdadada }]);
    // cristaux : débordent largement de la roche, dans toutes les directions
    SH.crystal = merge([
      { geo: oct(0.38), y: 1.42, sx: 1, sy: 2.0, sz: 1, color: 0xffffff },
      { geo: oct(0.3), x: 0.52, y: 1.12, z: 0.22, rz: -0.55, sx: 1, sy: 1.9, sz: 1, color: 0xf0f0f0 },
      { geo: oct(0.28), x: -0.5, y: 1.05, z: -0.3, rz: 0.6, rx: -0.2, sx: 1, sy: 1.8, sz: 1, color: 0xffffff },
      { geo: oct(0.24), x: 0.1, y: 0.95, z: 0.7, rx: 0.8, sx: 1, sy: 1.8, sz: 1, color: 0xe8e8e8 },
      { geo: oct(0.22), x: -0.15, y: 0.9, z: -0.72, rx: -0.85, sx: 1, sy: 1.7, sz: 1, color: 0xffffff },
      { geo: oct(0.2), x: 0.95, y: 0.5, z: -0.2, rz: -1.1, sx: 1, sy: 1.6, sz: 1, color: 0xf4f4f4 },
      { geo: oct(0.19), x: -0.98, y: 0.48, z: 0.25, rz: 1.15, sx: 1, sy: 1.6, sz: 1, color: 0xe8e8e8 },
      { geo: oct(0.13), x: 0.5, y: 0.25, z: 0.95, color: 0xffffff }, { geo: oct(0.12), x: -0.6, y: 0.2, z: -0.9, color: 0xffffff }]);
    SH.pebble = merge([{ geo: ico(0.24), y: 0.15, sx: 1, sy: 0.7, sz: 1, color: 0xffffff }, { geo: ico(0.15), x: 0.3, y: 0.1, z: 0.1, sx: 1, sy: 0.7, sz: 1, color: 0xe0e0e0 }, { geo: ico(0.1), x: -0.1, y: 0.07, z: 0.28, color: 0xf0f0f0 }]);
    SH.branch = merge([{ geo: bx(0.8, 0.075, 0.075), y: 0.06, color: 0x7a5535 }, { geo: bx(0.42, 0.06, 0.06), x: 0.12, y: 0.1, z: 0.12, ry: 0.7, color: 0x8a6240 }, { geo: bx(0.3, 0.05, 0.05), x: -0.2, y: 0.09, z: -0.1, ry: -0.6, color: 0x8a6240 }, { geo: ico(0.09), x: 0.3, y: 0.14, z: 0.26, color: 0x58a84a }]);
    SH.bush = merge([{ geo: ico(0.6, 1), y: 0.48, sx: 1.2, sy: 0.85, sz: 1.2, color: 0x3a8a36 }, { geo: ico(0.4, 0), x: 0.5, y: 0.4, z: 0.2, color: 0x4a9e42 }, { geo: ico(0.36, 0), x: -0.45, y: 0.36, z: -0.3, color: 0x327a30 }]);
    var berries = [];
    for (var i = 0; i < 8; i++) { var a = i / 8 * 6.28; berries.push({ geo: ico(0.1), x: Math.cos(a) * 0.62, y: 0.4 + (i % 3) * 0.2, z: Math.sin(a) * 0.62, color: i % 2 ? 0xd4203f : 0xe8405a }); }
    berries.push({ geo: ico(0.1), y: 1.02, color: 0xd4203f });
    SH.berries = merge(berries);
    // --- décor non interactif ---
    SH.grass = merge([{ geo: cone(0.05, 0.5, 3), y: 0.25, color: 0x5cb04a }, { geo: cone(0.045, 0.4, 3), x: 0.1, y: 0.2, rz: -0.35, color: 0x6cc058 }, { geo: cone(0.045, 0.42, 3), x: -0.09, y: 0.2, z: 0.05, rz: 0.4, color: 0x4a9a3e }, { geo: cone(0.04, 0.34, 3), z: -0.1, y: 0.17, rx: -0.4, color: 0x62b850 }]);
    SH.flower = merge([{ geo: cyl(0.015, 0.015, 0.34, 4), y: 0.17, color: 0x9fd08a }, { geo: ico(0.085), y: 0.37, color: 0xffffff }, { geo: ico(0.04), y: 0.42, color: 0xfff2a0 }, { geo: cone(0.05, 0.14, 3), x: 0.06, y: 0.1, rz: -0.9, color: 0xa8dc92 }]);
    SH.mushroom = merge([{ geo: cyl(0.045, 0.06, 0.2, 6), y: 0.1, color: 0xf2ead8 }, { geo: new THREE.SphereGeometry(0.15, 7, 4, 0, 6.3, 0, 1.6), y: 0.17, color: 0xd0352b }, { geo: cyl(0.03, 0.04, 0.12, 5), x: 0.16, y: 0.06, color: 0xf2ead8 }, { geo: new THREE.SphereGeometry(0.09, 6, 3, 0, 6.3, 0, 1.6), x: 0.16, y: 0.1, color: 0xd0352b }]);
    SH.fern = merge([0, 1, 2, 3, 4].map(function (k) { var a2 = k / 5 * 6.28; return { geo: cone(0.1, 0.7, 3), x: Math.cos(a2) * 0.2, y: 0.22, z: Math.sin(a2) * 0.2, rz: -Math.cos(a2) * 1.0, rx: Math.sin(a2) * 1.0, color: k % 2 ? 0x3c9440 : 0x2f8236 }; }));
    SH.cactus = merge([{ geo: cyl(0.22, 0.25, 1.8, 7), y: 0.9, color: 0x4f9a52 }, { geo: new THREE.SphereGeometry(0.22, 7, 4), y: 1.8, color: 0x5aa85c }, { geo: cyl(0.12, 0.12, 0.5, 6), x: 0.42, y: 1.0, rz: PI2(), color: 0x4f9a52 }, { geo: cyl(0.12, 0.13, 0.6, 6), x: 0.62, y: 1.3, color: 0x5aa85c },
      { geo: cyl(0.11, 0.11, 0.4, 6), x: -0.38, y: 0.75, rz: PI2(), color: 0x4f9a52 }, { geo: cyl(0.11, 0.12, 0.45, 6), x: -0.54, y: 0.98, color: 0x5aa85c }, { geo: ico(0.07), x: 0.62, y: 1.65, color: 0xff7ab0 }]);
    SH.deadbush = merge([{ geo: cyl(0.02, 0.04, 0.6, 4), y: 0.3, rz: 0.3, color: 0x8a6f4a }, { geo: cyl(0.02, 0.03, 0.5, 4), x: 0.15, y: 0.25, rz: -0.7, color: 0x9a7d55 }, { geo: cyl(0.015, 0.03, 0.45, 4), x: -0.1, y: 0.22, z: 0.1, rx: 0.7, color: 0x8a6f4a }, { geo: cyl(0.015, 0.02, 0.4, 4), z: -0.12, y: 0.25, rx: -0.6, color: 0x9a7d55 }]);
    SH.stone = merge([{ geo: new THREE.DodecahedronGeometry(0.5, 0), y: 0.22, sx: 1, sy: 0.6, sz: 0.85, color: 0xffffff }]);
    SH.mound = merge([{ geo: new THREE.SphereGeometry(0.9, 7, 4, 0, 6.3, 0, 1.57), sx: 1, sy: 0.45, sz: 1, color: 0xffffff }]);
    SH.shard = merge([{ geo: cone(0.22, 1.3, 4), y: 0.6, rz: 0.15, color: 0xbfe6f8 }, { geo: cone(0.15, 0.8, 4), x: 0.3, y: 0.38, rz: -0.35, color: 0xd8f1fc }, { geo: cone(0.12, 0.6, 4), x: -0.25, y: 0.28, z: 0.15, rz: 0.4, color: 0xa8daf2 }]);
    SH.reed = merge([{ geo: cyl(0.02, 0.025, 1.3, 4), y: 0.65, color: 0x6a9a48 }, { geo: cyl(0.045, 0.045, 0.26, 5), y: 1.25, color: 0x6b4526 }, { geo: cyl(0.02, 0.025, 1.0, 4), x: 0.12, y: 0.5, rz: -0.15, color: 0x7aaa52 }, { geo: cyl(0.04, 0.04, 0.22, 5), x: 0.2, y: 0.98, rz: -0.15, color: 0x6b4526 }, { geo: cone(0.04, 0.9, 3), x: -0.1, y: 0.45, rz: 0.25, color: 0x5c8c40 }]);
    SH.lily = merge([{ geo: cyl(0.4, 0.4, 0.03, 9), y: 0.02, color: 0x3f9a4a }, { geo: ico(0.09), x: 0.1, y: 0.1, color: 0xffd0e6 }]);
    SH.emberRock = merge([{ geo: new THREE.DodecahedronGeometry(0.6, 0), y: 0.3, sx: 1, sy: 0.7, sz: 1, color: 0x2a2224 }, { geo: bx(0.5, 0.04, 0.06), y: 0.55, ry: 0.5, color: 0xff7a1a }, { geo: bx(0.06, 0.3, 0.04), x: 0.35, y: 0.3, z: 0.42, color: 0xff9a2a }]);
    SH.cloud = merge([{ geo: ico(5, 1), sx: 1.6, sy: 0.55, sz: 1, color: 0xffffff }, { geo: ico(3.8, 1), x: 5.5, y: -0.4, z: 1, sx: 1.4, sy: 0.5, sz: 1, color: 0xf4f6fa }, { geo: ico(3.4, 1), x: -5.5, y: -0.3, z: -1, sx: 1.4, sy: 0.5, sz: 1, color: 0xf4f6fa }, { geo: ico(3, 1), x: 1.5, y: 1.6, z: -0.5, sx: 1.3, sy: 0.6, sz: 1, color: 0xffffff }]);
  }
  function PI2() { return Math.PI / 2; }

  function Inst(geo, material, count, rtg) {
    var mesh = new THREE.InstancedMesh(geo, material, count), dummy = new THREE.Object3D();
    mesh.frustumCulled = false;
    var o = {
      mesh: mesh, n: count,
      set: function (i, x, y, z, sx, sy, sz, rot, tilt) {
        dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(tilt || 0, rot || 0, 0); dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix); mesh.instanceMatrix.needsUpdate = true;
      },
      hide: function (i) { o.set(i, 0, -500, 0, 0, 0, 0, 0); },
      color: function (i, hex) { tmpC.setHex(hex); mesh.setColorAt(i, tmpC); mesh.instanceColor.needsUpdate = true; }
    };
    for (var i = 0; i < count; i++) o.color(i, 0xffffff);
    rtg.add(mesh);
    return o;
  }

  // texture de détail du sol, générée (aucun fichier) : R grain fin, G grandes taches douces, B stries de roche
  function detailTex() {
    var N = 256, data = new Uint8Array(N * N * 4);
    function lat(f, seed) {      // bruit de valeur qui se répète (la texture se raccorde sur ses bords)
      var g = new Float32Array(f * f), st = seed;
      for (var q = 0; q < f * f; q++) { st = (st * 16807) % 2147483647; g[q] = st / 2147483647; }
      return function (u, v) {
        var fx = u * f, fy = v * f, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        var x0 = ix % f, x1 = (ix + 1) % f, y0 = iy % f, y1 = (iy + 1) % f;
        var a = g[y0 * f + x0], b = g[y0 * f + x1], c = g[y1 * f + x0], d = g[y1 * f + x1];
        return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
      };
    }
    var n4 = lat(4, 53), n8 = lat(8, 11), n16 = lat(16, 23), n32 = lat(32, 37), n64 = lat(64, 41);
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      var u = x / N, v = y / N, q = (y * N + x) * 4;
      var grain = 0.5 * n64(u, v) + 0.3 * n32(u, v) + 0.2 * n16(u, v);
      var blot = 0.6 * n4(u, v) + 0.4 * n8(u, v);
      var rock = 0.55 * (1 - Math.abs(2 * n16(u, v * 0.5 + 0.13) - 1)) + 0.25 * n32(u, v) + 0.2 * (1 - Math.abs(2 * n8(u, v) - 1));
      data[q] = grain * 255; data[q + 1] = blot * 255; data[q + 2] = rock * 255; data[q + 3] = 255;
    }
    var t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }
  // sol : ombrage doux (plus de facettes), grain fin + taches + roche sur les pentes raides
  function groundMat() {
    var m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 0 }), tex = detailTex();
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uDetail = { value: tex };
      sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = 'uniform sampler2D uDetail;\nvarying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n' +
        ' vec3 dA = texture2D(uDetail, vWPos.xz * 0.09).rgb;\n' +
        ' vec3 dB = texture2D(uDetail, vWPos.xz * 0.021 + 0.37).rgb;\n' +
        ' float rk = smoothstep(0.24, 0.52, 1.0 - clamp(normalize(vWN).y, 0.0, 1.0));\n' +
        ' float st = texture2D(uDetail, vec2(vWPos.x + vWPos.z, vWPos.y * 1.8) * 0.06).b;\n' +
        ' vec3 rockC = mix(diffuseColor.rgb, vec3(0.52, 0.5, 0.48), 0.4) * (0.7 + 0.55 * st);\n' +
        ' diffuseColor.rgb = mix(diffuseColor.rgb * (0.84 + 0.22 * dA.r + 0.12 * (dB.g - 0.5)), rockC, rk * 0.8);');
    };
    return m;
  }

  var MATS = null;
  function mats() {
    if (MATS) return MATS;
    var veg = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0 });
    veg.onBeforeCompile = function (sh) {     // la végétation ondule au vent
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\n vec3 ipos = instanceMatrix[3].xyz;\n#else\n vec3 ipos = vec3(0.0);\n#endif\n' +
        ' float swy = position.y * 0.03 + position.y * position.y * 0.011;\n' +
        ' transformed.x += (sin(uTime * 1.7 + ipos.x * 0.35 + ipos.z * 0.21) + 0.5 * sin(uTime * 3.9 + ipos.x)) * swy;\n' +
        ' transformed.z += cos(uTime * 1.3 + ipos.x * 0.17 + ipos.z * 0.4) * swy;');
    };
    var crystal = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 120, specular: 0xffffff });
    crystal.onBeforeCompile = function (sh) {  // lueur pulsée de la couleur du minerai
      sh.uniforms.uTime = U.uTime;
      sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.42 + 0.2 * sin(uTime * 2.6 + vViewPosition.x * 0.7));');
    };
    // eau lissée : la normale suit la houle (calculée dans le shader) au lieu de facettes
    var water = new THREE.MeshPhongMaterial({ color: 0x3f96d8, transparent: true, opacity: 0.74, shininess: 90, specular: 0xbfe6ff, depthWrite: false });
    water.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>',
        ' float wa = position.x * 0.55 + uTime * 1.5, wb = position.z * 0.7 + uTime * 1.1, wc = (position.x + position.z) * 1.3 + uTime * 2.3;\n' +
        ' vec3 objectNormal = normalize(vec3(-2.5 * (0.0495 * cos(wa) + 0.039 * cos(wc)), 1.0, -2.5 * (-0.056 * sin(wb) + 0.039 * cos(wc))));\n' +
        '#ifdef USE_TANGENT\n vec3 objectTangent = vec3( tangent.xyz );\n#endif').replace('#include <begin_vertex>',
        '#include <begin_vertex>\n transformed.y += sin(position.x * 0.55 + uTime * 1.5) * 0.09 + cos(position.z * 0.7 + uTime * 1.1) * 0.08 + sin((position.x + position.z) * 1.3 + uTime * 2.3) * 0.03;');
    };
    MATS = {
      veg: veg, crystal: crystal, water: water,
      ground: groundMat(),
      rock: new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 8 }),
      lava: new THREE.MeshBasicMaterial({ color: 0xff5a14 }),
      heat: new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      ring: new THREE.MeshBasicMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false }),
      ringBrume: new THREE.MeshBasicMaterial({ color: 0x9fd08f, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, fog: false }),
      glint: new THREE.PointsMaterial({ size: 0.75, map: FX.dotTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      cloud: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.92 })
    };
    return MATS;
  }

  // décor par biome : [géométrie, densité pour 1000 m², échelle min, max, mode, couleurs d'instance]
  var DECOR = {
    plaine: [['grass', 20, 0.8, 1.5, 'land'], ['flower', 5, 0.8, 1.3, 'land', [0xff6a8a, 0xffd23c, 0xffffff, 0xb48cff, 0xff9a3c]], ['stone', 0.5, 0.4, 0.9, 'land', [0x9a9aa0]]],
    foret: [['grass', 14, 0.8, 1.4, 'land'], ['fern', 5, 0.8, 1.5, 'land'], ['mushroom', 2.2, 0.8, 1.6, 'land'], ['flower', 1.2, 0.8, 1.2, 'land', [0xffffff, 0xb48cff]], ['stone', 0.6, 0.5, 1, 'land', [0x7f8a7a]]],
    desert: [['cactus', 1.1, 0.7, 1.4, 'land'], ['deadbush', 3, 0.8, 1.5, 'land'], ['stone', 1.6, 0.4, 1.2, 'land', [0xcfae78, 0xb8955e]]],
    montagne: [['stone', 5, 0.4, 1.5, 'land', [0x8d8d92, 0x9c9ca2, 0x77777c]], ['grass', 3, 0.6, 1, 'land'], ['deadbush', 0.8, 0.7, 1.2, 'land']],
    neige: [['mound', 2.4, 0.6, 1.6, 'land', [0xffffff, 0xeef5fa]], ['shard', 1.3, 0.6, 1.5, 'land'], ['stone', 1.2, 0.5, 1.1, 'land', [0xaab4bc]]],
    volcan: [['emberRock', 3, 0.6, 1.5, 'land'], ['stone', 3, 0.4, 1.3, 'land', [0x3a3234, 0x4a4042]], ['deadbush', 0.6, 0.8, 1.2, 'land', [0x555555]]],
    lac: [['grass', 12, 0.8, 1.4, 'land'], ['reed', 7, 0.8, 1.4, 'shore'], ['lily', 2.5, 0.7, 1.4, 'water'], ['flower', 2.5, 0.8, 1.2, 'land', [0xffffff, 0xffd23c, 0x8ad0ff]]]
  };

  // ---------- Construction d'une zone ----------
  Render.buildZone = function (world, zone) {
    var T = LR.terrainOf(world, zone), C = LR.ensureContent(world, zone), MT = mats();
    var group = new THREE.Group(), R = zone.R, half = R * 1.22, i, j;
    var rt = { zone: zone, T: T, C: C, group: group, chestMesh: [], structMesh: [], tombMesh: [], disposables: [], anims: [], wobs: [], smokers: [], fires: [] };

    // chemins vers les zones voisines : un sentier de terre battue, une trouée dans la lisière et un panneau au bout
    var paths = T.exits.map(function (e) { return { a: e.a, z: world.zones[e.to] }; });      // mêmes sorties que les règles (core/world.ts)
    // le sentier ne couvre que le dernier tiers du trajet vers le bord : on ne le voit qu'en s'approchant de la frontière
    paths.forEach(function (p) { p.c = Math.cos(p.a); p.s = Math.sin(p.a); var rbp = T.radiusAt(p.a), s0 = zone.id === 0 ? 9 : R * 0.3; p.start = rbp - (rbp - s0) / 3; });
    rt.paths = paths;
    function pathK(x, z) {
      var k = 0;
      for (var q = 0; q < paths.length; q++) {
        var p = paths[q], along = x * p.c + z * p.s, perp = Math.abs(-x * p.s + z * p.c);
        if (along < p.start - 2 || perp > 1.9) continue;
        k = Math.max(k, smoothK(1.9, 0.9, perp) * smoothK(p.start - 2, p.start + 5, along));
      }
      return k;
    }
    // terrain (maillage plus fin qu'avant pour des pentes moins anguleuses)
    var step = clamp(R / 34, 1.2, 2.5), n = Math.floor(2 * half / step) + 1;
    var pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = [], k = 0, c3 = [0, 0, 0];
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      var x = -half + i * step, z = -half + j * step, h = T.height(x, z);
      T.color(x, z, h, c3);
      // au-delà de la frontière, le relief est adouci pour laisser voir le ciel
      h = capH(T, x, z, h);
      var pk = h > 0.15 ? pathK(x, z) : 0; if (pk > 0) { c3[0] += (0.56 - c3[0]) * pk * 0.75; c3[1] += (0.45 - c3[1]) * pk * 0.75; c3[2] += (0.31 - c3[2]) * pk * 0.75; }
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z; col[k] = c3[0]; col[k + 1] = c3[1]; col[k + 2] = c3[2]; k += 3;
    }
    // ombres douces peintes sur le sol sous les arbres, buissons et rochers (décalées à l'opposé du soleil)
    var shd = new Float32Array(n * n);
    function shadeAt(cx, cz, rad, amt) {
      var i0 = Math.max(0, Math.floor((cx - rad + half) / step)), i1 = Math.min(n - 1, Math.ceil((cx + rad + half) / step));
      var j0 = Math.max(0, Math.floor((cz - rad + half) / step)), j1 = Math.min(n - 1, Math.ceil((cz + rad + half) / step));
      for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) {
        var dx = -half + ii * step - cx, dz = -half + jj * step - cz, d2 = (dx * dx + dz * dz) / (rad * rad);
        if (d2 < 1) { var q = jj * n + ii, a2 = amt * (1 - d2); shd[q] = Math.max(shd[q], a2) + Math.min(shd[q], a2) * 0.25; }
      }
    }
    C.trees.forEach(function (t) { shadeAt(t.x - 0.4 * t.s, t.z - 0.27 * t.s, 2.4 * t.s, 0.36); });
    C.bushes.forEach(function (b) { shadeAt(b.x, b.z, 1.2 * b.s, 0.26); });
    C.ores.forEach(function (o) { shadeAt(o.x, o.z, 1.4 * o.s, 0.26); });
    for (i = 0; i < n * n; i++) if (shd[i] > 0) { var f = 1 - Math.min(0.5, shd[i]); col[i * 3] *= f; col[i * 3 + 1] *= f; col[i * 3 + 2] *= f; }
    for (j = 0; j < n - 1; j++) for (i = 0; i < n - 1; i++) { var a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    var tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.setIndex(idx);
    tg.computeVertexNormals();
    group.add(new THREE.Mesh(tg, MT.ground)); rt.disposables.push(tg);

    // eau animée
    if (T.hasWater) {
      var seg = clamp(Math.round(half / 2.2), 24, 70), wg = new THREE.PlaneGeometry(half * 2, half * 2, seg, seg); wg.rotateX(-Math.PI / 2);
      var wm = new THREE.Mesh(wg, MT.water); wm.position.y = -0.02; group.add(wm); rt.disposables.push(wg); rt.water = wm;
    }
    // lave
    if (T.lava) {
      var lg = new THREE.CircleGeometry(T.lava.r + 0.2, 24); lg.rotateX(-Math.PI / 2);
      var lm = new THREE.Mesh(lg, MT.lava); lm.position.set(T.lava.x, T.lava.y, T.lava.z); group.add(lm); rt.disposables.push(lg);
      var hg = new THREE.RingGeometry(T.lava.r, T.lava.heatR, 24); hg.rotateX(-Math.PI / 2);
      var hm = new THREE.Mesh(hg, MT.heat); hm.position.set(T.lava.x, T.lava.y + 0.6, T.lava.z); group.add(hm); rt.disposables.push(hg);
      rt.lava = T.lava;
    }
    // frontière : une lisière naturelle selon le biome (le brouillard s'épaissit à l'approche, voir play.ts) ;
    // le rideau ne reste que pour une zone envahie par la brume, qui est un danger
    buildEdge(rt, world, zone, T, MT, paths);
    if (zone.brume) {
    var N = 96, rp = [], ri = [];
    for (i = 0; i <= N; i++) {
      var ang = i / N * Math.PI * 2, rb = T.radiusAt(ang) - 1.5, rx = Math.cos(ang) * rb, rz = Math.sin(ang) * rb, ry = T.height(rx, rz);
      rp.push(rx, ry - 2, rz, rx, ry + 13, rz);
      if (i < N) { var q = i * 2; ri.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    var rgm = new THREE.BufferGeometry(); rgm.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rgm.setIndex(ri);
    rt.ring = new THREE.Mesh(rgm, MT.ringBrume); group.add(rt.ring); rt.disposables.push(rgm);
    }

    // arbres
    var tc = [], ts = [], tb = [];
    C.trees.forEach(function (t) { (t.snow ? ts : t.conif ? tc : tb).push(t); });
    var iC = tc.length ? Inst(SH.conifer, MT.veg, tc.length, group) : null;
    var iS = ts.length ? Inst(SH.coniferSnow, MT.veg, ts.length, group) : null;
    var iB = tb.length ? Inst(SH.broad, MT.veg, tb.length, group) : null;
    var iStump = C.trees.length ? Inst(SH.stump, MT.rock, C.trees.length, group) : null;
    var ti = 0;
    function regTree(list, inst) {
      list.forEach(function (t, q) {
        t._set = inst; t._i = q; t._stump = iStump; t._si = ti++;
        var v = 0.84 + ((q * 37) % 100) / 100 * 0.3, w2 = ((q * 53) % 100) / 100 * 0.12; tmpC.setRGB(v + w2, v, v - w2 * 0.6);
        inst.mesh.setColorAt(q, tmpC);
      });
      if (inst.mesh.instanceColor) inst.mesh.instanceColor.needsUpdate = true;
    }
    if (iC) regTree(tc, iC); if (iS) regTree(ts, iS); if (iB) regTree(tb, iB);

    // cailloux / branches au sol
    var pebs = C.pickups.filter(function (p) { return p.k === 'caillou'; }), brs = C.pickups.filter(function (p) { return p.k === 'branche'; });
    var iP = pebs.length ? Inst(SH.pebble, MT.rock, pebs.length, group) : null;
    var iBr = brs.length ? Inst(SH.branch, MT.rock, brs.length, group) : null;
    pebs.forEach(function (p, q) { p._set = iP; p._i = q; iP.color(q, 0x9a9aa0); });
    brs.forEach(function (p, q) { p._set = iBr; p._i = q; });

    // buissons à baies
    var iBu = C.bushes.length ? Inst(SH.bush, MT.veg, C.bushes.length, group) : null;
    var iBe = C.bushes.length ? Inst(SH.berries, MT.veg, C.bushes.length, group) : null;
    C.bushes.forEach(function (b, q) { b._set = iBu; b._berry = iBe; b._i = q; });

    // minerais
    var iRock = C.ores.length ? Inst(SH.rock, MT.rock, C.ores.length, group) : null;
    var iCry = C.ores.length ? Inst(SH.crystal, MT.crystal, C.ores.length, group) : null;
    C.ores.forEach(function (o, q) { o._rock = iRock; o._cry = iCry; o._i = q; });

    // décor (herbes, fleurs, cactus, rochers…) — purement visuel
    buildDecor(rt, world, zone, T, C, MT);

    // scintillements (minerais + coffres)
    var gl = [];
    C.ores.forEach(function (o) { for (var q2 = 0; q2 < 4; q2++) gl.push({ o: o, dx: (Math.random() - 0.5) * 1.6 * o.s, dy: (0.5 + Math.random() * 1.6) * o.s, dz: (Math.random() - 0.5) * 1.6 * o.s, ph: Math.random() * 6.28, sp: 1.6 + Math.random() * 1.8, c: new THREE.Color(D.ORE_COLOR[o.ore]).lerp(new THREE.Color(0xffffff), 0.35) }); });
    C.chests.forEach(function (ch) { for (var q2 = 0; q2 < 2; q2++) gl.push({ o: ch, chest: true, dx: (Math.random() - 0.5) * 1.2, dy: 0.8 + Math.random() * 0.9, dz: (Math.random() - 0.5) * 0.9, ph: Math.random() * 6.28, sp: 1.2 + Math.random(), c: new THREE.Color(0xffe07a) }); });
    if (gl.length) {
      var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gl.length * 3), 3)); gg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gl.length * 3), 3));
      var gp = new THREE.Points(gg, MT.glint); gp.frustumCulled = false; group.add(gp); rt.glints = gl; rt.glintGeo = gg; rt.disposables.push(gg);
    }

    // objets statiques
    C.huts.forEach(function (h) { var m = Mdl.hut(h.col); m.position.set(h.x, h.y, h.z); m.rotation.y = -h.rot + Math.PI / 2; m.scale.setScalar(h.s); group.add(m); var sm = m.userData.smoke; rt.smokers.push({ m: m, l: new THREE.Vector3(sm[0], sm[1], sm[2]), w: new THREE.Vector3(), rate: 0.35 }); });
    C.chests.forEach(function (ch) { rt.chestMesh.push(addChest(rt, ch)); });
    C.structs.forEach(function (s) { addStruct(rt, s); });
    C.tombs.forEach(function (tb2) { addTomb(rt, tb2); });

    rt.refreshAll = function () { C.trees.forEach(rt.refresh); C.pickups.forEach(rt.refresh); C.bushes.forEach(rt.refresh); C.ores.forEach(rt.refresh); C.chests.forEach(function (ch) { rt.refreshChest(ch, true); }); };
    rt.refresh = function (o) {
      switch (o.k) {
        case 'tree':
          if (o.alive) { o._set.set(o._i, o.x, o.y, o.z, o.s, o.s, o.s, o.rot); o._stump.hide(o._si); }
          else { o._set.hide(o._i); o._stump.set(o._si, o.x, o.y, o.z, o.s, o.s, o.s, o.rot); }
          break;
        case 'caillou': case 'branche':
          if (o.alive) o._set.set(o._i, o.x, o.y, o.z, o.s, o.s, o.s, o.rot); else o._set.hide(o._i); break;
        case 'bush':
          o._set.set(o._i, o.x, o.y, o.z, o.s, o.s, o.s, 0);
          if (o.alive) o._berry.set(o._i, o.x, o.y, o.z, o.s, o.s, o.s, 0); else o._berry.hide(o._i);
          break;
        case 'ore':
          o._rock.set(o._i, o.x, o.y - 0.08, o.z, o.s, o.s, o.s, o.rot);
          if (o.depleted) { o._rock.color(o._i, 0x55555a); o._cry.hide(o._i); }
          else { o._rock.color(o._i, 0x8f8f95); o._cry.set(o._i, o.x, o.y - 0.08, o.z, o.s, o.s, o.s, o.rot); o._cry.color(o._i, D.ORE_COLOR[o.ore]); }
          break;
      }
    };
    // l'objet tremble sous les coups
    rt.wobble = function (o, amt) { o._wob = amt || 1; if (rt.wobs.indexOf(o) < 0) rt.wobs.push(o); };
    // apparition progressive (repousse)
    rt.grow = function (o) { o._grow = 0.001; if (rt.wobs.indexOf(o) < 0) rt.wobs.push(o); };
    // l'arbre abattu bascule
    rt.fallTree = function (o, dir) {
      var piv = new THREE.Group(); piv.position.set(o.x, o.y, o.z); piv.rotation.y = dir;
      var m = new THREE.Mesh(o._set.mesh.geometry, MT.veg); m.scale.setScalar(o.s); m.rotation.y = o.rot - dir; piv.add(m); group.add(piv);
      rt.anims.push({ t: 0, piv: piv, m: m, s: o.s, fn: function (an, dt) {
        an.t += dt; var q2 = Math.min(1, an.t / 0.95); piv.rotation.x = q2 * q2 * 1.5;
        if (an.t > 0.95 && !an.hit) { an.hit = true; if (an.onLand) an.onLand(); }
        if (an.t > 1.2) m.scale.setScalar(Math.max(0.001, an.s * (1 - (an.t - 1.2) / 0.35)));
        return an.t < 1.55;
      } });
      return rt.anims[rt.anims.length - 1];
    };
    rt.refreshChest = function (ch, instant) {
      var m = rt.chestMesh[C.chests.indexOf(ch)]; if (!m) return;
      m.position.set(ch.x, ch.y, ch.z); m.userData.setOpen(ch.open, instant);
    };
    rt.addStruct = function (s) { return addStruct(rt, s); };
    rt.addTomb = function (t) { return addTomb(rt, t); };
    rt.removeStruct = function (s) { group.remove(s._mesh); rt.smokers = rt.smokers.filter(function (q2) { return q2.m !== s._mesh; }); rt.fires = rt.fires.filter(function (q2) { return q2 !== s; }); };
    rt.refreshAll();
    scene.add(group);
    return rt;
  };

  function buildDecor(rt, world, zone, T, C, MT) {
    var R = zone.R, area = Math.PI * R * R, rng = LR.rng((world.seed ^ (zone.id * 7919 + 13)) >>> 0), counts = {}, lists = {}, b, k;
    var biomes = [zone.biome]; if (zone.biome2) biomes.push(zone.biome2);
    var budget = 2600;
    biomes.forEach(function (bio) {
      (DECOR[bio] || []).forEach(function (d) {
        var want = Math.min(900, Math.round(d[1] * area / 1000 / biomes.length * 1.15)), made = 0, tries = 0, key = d[0];
        lists[key] = lists[key] || [];
        while (made < want && tries < want * 4 && budget > 0) {
          tries++;
          var a = rng() * 6.283, r = Math.sqrt(rng()) * (R - 3), x = Math.cos(a) * r, z = Math.sin(a) * r, h = T.height(x, z);
          if (T.biomeAt(x, z, rng) !== bio) continue;
          if (d[4] === 'water') { if (h > -0.9) continue; h = 0; }
          else if (d[4] === 'shore') { if (h > 0.5 || h < -0.9) continue; }
          else { if (h < -0.35 || T.inLava(x, z) || T.slope(x, z) > 1.1) continue; }
          if (zone.id === 0 && r < 5) continue;
          var bad = false;
          for (var q = 0; q < C.huts.length; q++) if (Math.hypot(C.huts[q].x - x, C.huts[q].z - z) < 2.9 * C.huts[q].s) { bad = true; break; }
          if (bad) continue;
          var s = d[2] + rng() * (d[3] - d[2]);
          lists[key].push({ x: x, y: h, z: z, s: s, rot: rng() * 6.283, col: d[5] ? d[5][(rng() * d[5].length) | 0] : 0 });
          made++; budget--;
        }
      });
    });
    for (k in lists) {
      var L = lists[k]; if (!L.length) continue;
      var inst = Inst(SH[k], (k === 'stone' || k === 'mound' || k === 'emberRock' || k === 'lily') ? MT.rock : MT.veg, L.length, rt.group);
      for (var i = 0; i < L.length; i++) {
        var p = L[i]; inst.set(i, p.x, p.y - 0.03, p.z, p.s, p.s * (0.85 + ((i * 31) % 10) / 30), p.s, p.rot);
        if (p.col) inst.mesh.setColorAt(i, tmpC.setHex(p.col));
        else { var v = 0.85 + ((i * 37) % 100) / 100 * 0.3; inst.mesh.setColorAt(i, tmpC.setRGB(v, v, v)); }
      }
      inst.mesh.instanceColor.needsUpdate = true;
    }
  }

  // hauteur affichée : au-delà de la frontière, le relief est adouci pour laisser voir le ciel
  function capH(T, x, z, h) {
    var rr = Math.hypot(x, z), rbb = T.radiusAt(Math.atan2(z, x)), cap = 8 + Math.max(0, rr - rbb + 3) * 0.85;
    return rr > rbb - 3 && h > cap ? cap + (h - cap) * 0.1 : h;
  }
  function smoothK(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  // lisière de la zone : arbres serrés, rochers, dunes ou congères selon le biome, avec une trouée à chaque chemin
  function buildEdge(rt, world, zone, T, MT, paths) {
    var rng = LR.rng((world.seed ^ (zone.id * 4513 + 77)) >>> 0), lists = { conifer: [], coniferSnow: [], broad: [], stone: [], mound: [], cactus: [], reed: [] };
    var per = 2 * Math.PI * zone.R, cnt = Math.min(520, Math.round(per / 1.7));
    for (var i = 0; i < cnt; i++) {
      var a = (i + rng() * 0.8) / cnt * 6.2832, rb = T.radiusAt(a), gap = false;
      for (var q = 0; q < paths.length; q++) { var da = Math.abs(Math.atan2(Math.sin(a - paths[q].a), Math.cos(a - paths[q].a))); if (da * rb < T.EXIT_HALF) { gap = true; break; } }
      if (gap) continue;
      for (var row = 0; row < 2; row++) {
        var r = rb + 1.2 + row * 3.4 + rng() * 2.6, x = Math.cos(a) * r, z = Math.sin(a) * r, h = T.height(x, z);
        if (h < -0.4) { if (h > -1.2) lists.reed.push({ x: x, y: 0, z: z, s: 1 + rng() * 0.5, rot: rng() * 6.28 }); continue; }
        h = capH(T, x, z, h);
        var bio = T.biomeAt(x, z, rng), s = 0, k, col = 0;
        if (bio === 'foret' || bio === 'plaine' || bio === 'lac') { k = rng() < (bio === 'foret' ? 0.65 : 0.35) ? 'conifer' : 'broad'; s = 1.05 + rng() * 0.6; }
        else if (bio === 'neige') { k = rng() < 0.55 ? 'coniferSnow' : 'mound'; s = k === 'mound' ? 1.8 + rng() * 1.4 : 1.1 + rng() * 0.5; }
        else if (bio === 'desert') { k = rng() < 0.18 ? 'cactus' : 'stone'; s = k === 'stone' ? 2 + rng() * 2.2 : 1 + rng() * 0.4; col = [0xcfae78, 0xb8955e, 0xd8bb85][(rng() * 3) | 0]; }
        else { k = 'stone'; s = 2.2 + rng() * 2.6; col = bio === 'volcan' ? [0x3a3234, 0x4a4042][(rng() * 2) | 0] : [0x8d8d92, 0x9c9ca2, 0x77777c][(rng() * 3) | 0]; }
        lists[k].push({ x: x, y: h, z: z, s: s, rot: rng() * 6.28, col: col });
      }
    }
    for (var key in lists) {
      var L = lists[key]; if (!L.length) continue;
      var veg = key === 'conifer' || key === 'coniferSnow' || key === 'broad' || key === 'cactus' || key === 'reed';
      var inst = Inst(SH[key], veg ? MT.veg : MT.rock, L.length, rt.group);
      for (var j = 0; j < L.length; j++) {
        var p = L[j]; inst.set(j, p.x, p.y - 0.15, p.z, p.s, p.s * (0.85 + ((j * 31) % 10) / 30), p.s, p.rot);
        if (p.col) inst.mesh.setColorAt(j, tmpC.setHex(p.col)); else { var v = 0.82 + ((j * 37) % 100) / 100 * 0.25; inst.mesh.setColorAt(j, tmpC.setRGB(v, v, v)); }
      }
      inst.mesh.instanceColor.needsUpdate = true;
    }
    // panneaux : au bout de chaque chemin, le nom de la zone voisine
    paths.forEach(function (p) {
      var rb = T.radiusAt(p.a) - 9, x = p.c * rb - p.s * 2.7, z = p.s * rb + p.c * 2.7, h = T.height(x, z);
      if (h < 0) return;
      var m = signpost(p.z.name); m.position.set(x, h, z); m.rotation.y = Math.PI / 2 - p.a; rt.group.add(m);
      m.traverse(function (o) { if (o.material && o.material.map) rt.disposables.push(o.material.map); });
    });
  }
  function signpost(name) {
    var g = new THREE.Group();
    var post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), new THREE.MeshPhongMaterial({ color: 0x6a4a2b, flatShading: true })); post.position.y = 1.15; g.add(post);
    var plank = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 1.7), new THREE.MeshPhongMaterial({ color: 0x9c6a35, flatShading: true })); plank.position.set(0, 1.95, 0.35); g.add(plank);
    var cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    var c = cv.getContext('2d'); c.font = '700 46px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.75)'; c.strokeText('➜ ' + name, 256, 50); c.fillStyle = '#fff3d0'; c.fillText('➜ ' + name, 256, 50);
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); sp.scale.set(4.6, 0.86, 1); sp.position.y = 2.85; g.add(sp);
    return g;
  }
  function addChest(rt, ch) {
    var m = Mdl.chest(); m.position.set(ch.x, ch.y, ch.z); m.rotation.y = ((ch.spot * 1.7) % 6.28);
    m.userData.setOpen(ch.open, true); rt.group.add(m); return m;
  }
  function addStruct(rt, s) {
    var m = s.k === 'forge' ? Mdl.forge() : Mdl.campfire();
    m.position.set(s.x, s.y, s.z); rt.group.add(m); s._mesh = m; rt.structMesh.push(m);
    var sm = m.userData.smoke; rt.smokers.push({ m: m, l: new THREE.Vector3(sm[0], sm[1], sm[2]), w: new THREE.Vector3(), rate: 0.22, embers: !!m.userData.embers });
    rt.fires.push(s);
    return m;
  }
  function addTomb(rt, t) {
    var m = Mdl.tomb(); m.position.set(t.x, t.y, t.z); rt.group.add(m); t._mesh = m; rt.tombMesh.push(m); return m;
  }

  Render.disposeZone = function (rt) {
    if (!rt) return;
    scene.remove(rt.group);
    rt.group.traverse(function (o) {
      if (o.isInstancedMesh) { o.dispose(); }
      else if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    });
    rt.disposables.forEach(function (g) { g.dispose(); });
  };

  // ---------- Animation d'une zone (appelée à chaque image) ----------
  Render.tickZone = function (rt, dt, t, vx, vy, vz) {
    var i, o;
    // coffres
    for (i = 0; i < rt.chestMesh.length; i++) rt.chestMesh[i].userData.tick(dt, t);
    // feux : flammes, lumière, fumée
    var best = [null, null], bd = [1e9, 1e9];
    for (i = 0; i < rt.fires.length; i++) {
      var s = rt.fires[i], m = s._mesh, fl = m.userData.flames;
      if (fl) { fl[0].scale.set(1 + Math.sin(t * 11 + i) * 0.1, 0.85 + Math.sin(t * 9 + i) * 0.2 + Math.sin(t * 23) * 0.08, 1 + Math.cos(t * 13) * 0.1); fl[1].scale.y = 0.8 + Math.sin(t * 14 + 1) * 0.25; fl[2].scale.y = 0.8 + Math.sin(t * 17 + 2) * 0.3; fl[2].position.x = -0.14 + Math.sin(t * 5) * 0.05; }
      var dd = Math.hypot(s.x - vx, s.z - vz);
      if (dd < bd[0]) { bd[1] = bd[0]; best[1] = best[0]; bd[0] = dd; best[0] = s; } else if (dd < bd[1]) { bd[1] = dd; best[1] = s; }
    }
    for (i = 0; i < 2; i++) {
      var L = fireLights[i];
      if (best[i] && bd[i] < 50) { L.position.set(best[i].x, best[i].y + 1.2, best[i].z); L.intensity = (1.5 - dayK * 1.1) * (0.85 + Math.sin(t * 12 + i * 3) * 0.1 + Math.sin(t * 31) * 0.05); }
      else L.intensity = 0;
    }
    Mdl.fireMat().color.setRGB(1, 0.5 + Math.sin(t * 10) * 0.07, 0.1);
    smokeAcc += dt;
    if (smokeAcc > 0.24) {
      smokeAcc = 0;
      for (i = 0; i < rt.smokers.length; i++) {
        var sm = rt.smokers[i]; sm.w.copy(sm.l); sm.m.localToWorld(sm.w);
        if (Math.hypot(sm.w.x - vx, sm.w.z - vz) > 48 || Math.random() > sm.rate * 2.4) continue;
        FX.burst(sm.w.x, sm.w.y, sm.w.z, { n: 1, color: sm.embers ? 0x8a8a8a : 0xb8b8bc, speed: 0.25, up: 1.1, grav: -0.5, size: 0.42, life: 2.6, spread: 0.15, drag: 0.3 });
        if (sm.embers && Math.random() < 0.5) FX.burst(sm.w.x, sm.w.y - 0.6, sm.w.z, { n: 1, color: 0xffa030, glow: true, speed: 0.5, up: 2.2, grav: -1, size: 0.09, life: 1.1, spread: 0.3 });
      }
      if (rt.lava && Math.hypot(rt.lava.x - vx, rt.lava.z - vz) < 70) {
        var la = Math.random() * 6.28, lr = Math.sqrt(Math.random()) * rt.lava.r;
        FX.burst(rt.lava.x + Math.cos(la) * lr, rt.lava.y + 0.2, rt.lava.z + Math.sin(la) * lr, { n: 2, colors: [0xffb030, 0xff6a1a, 0xffe07a], glow: true, speed: 0.8, up: 4.5, grav: 4, size: 0.22, life: 1.3 });
      }
    }
    if (rt.lava) mats().lava.color.setRGB(1, 0.33 + Math.sin(t * 1.7) * 0.08, 0.06 + Math.sin(t * 2.3) * 0.03);
    // scintillements
    if (rt.glints) {
      var P = rt.glintGeo.attributes.position.array, Cc = rt.glintGeo.attributes.color.array, g, tw;
      for (i = 0; i < rt.glints.length; i++) {
        g = rt.glints[i]; o = g.o;
        var on = g.chest ? !o.open : !o.depleted;
        tw = on ? Math.pow(Math.max(0, Math.sin(t * g.sp + g.ph)), 10) : 0;
        P[i * 3] = o.x + g.dx; P[i * 3 + 1] = o.y + g.dy; P[i * 3 + 2] = o.z + g.dz;
        Cc[i * 3] = g.c.r * tw; Cc[i * 3 + 1] = g.c.g * tw; Cc[i * 3 + 2] = g.c.b * tw;
      }
      rt.glintGeo.attributes.position.needsUpdate = true; rt.glintGeo.attributes.color.needsUpdate = true;
    }
    // tremblements / repousse
    for (i = rt.wobs.length - 1; i >= 0; i--) {
      o = rt.wobs[i];
      if (o._grow) {
        o._grow = Math.min(1, o._grow + dt * 2.2); var e = o._grow, gs = o.s * (e < 1 ? e * (1 + 0.35 * Math.sin(e * Math.PI)) : 1);
        if (o.k === 'tree' && o.alive) o._set.set(o._i, o.x, o.y, o.z, gs, gs, gs, o.rot);
        else if (o.k === 'ore' && !o.depleted) o._cry.set(o._i, o.x, o.y - 0.08, o.z, gs, gs, gs, o.rot);
        else if (o.k === 'bush' && o.alive) o._berry.set(o._i, o.x, o.y, o.z, gs, gs, gs, 0);
        else if ((o.k === 'caillou' || o.k === 'branche') && o.alive) o._set.set(o._i, o.x, o.y, o.z, gs, gs, gs, o.rot);
        if (e >= 1) { o._grow = 0; rt.wobs.splice(i, 1); }
        continue;
      }
      o._wob -= dt * 3.2;
      var w = Math.max(0, o._wob), tilt = Math.sin(t * 38) * 0.06 * w, sq = 1 + Math.sin(t * 38) * 0.03 * w;
      if (o.k === 'tree' && o.alive) o._set.set(o._i, o.x, o.y, o.z, o.s * sq, o.s / sq, o.s * sq, o.rot, tilt);
      else if (o.k === 'ore') { o._rock.set(o._i, o.x, o.y - 0.08, o.z, o.s * sq, o.s / sq, o.s * sq, o.rot, tilt * 0.5); if (!o.depleted) o._cry.set(o._i, o.x, o.y - 0.08, o.z, o.s * sq, o.s / sq, o.s * sq, o.rot, tilt * 0.5); }
      else if (o.k === 'bush') o._set.set(o._i, o.x, o.y, o.z, o.s * sq, o.s / sq, o.s * sq, 0, tilt);
      if (w <= 0) { rt.wobs.splice(i, 1); rt.refresh(o); }
    }
    for (i = rt.anims.length - 1; i >= 0; i--) { var an = rt.anims[i]; if (!an.fn(an, dt)) { rt.group.remove(an.piv); rt.anims.splice(i, 1); } }
  };

  // ---------- Ciel ----------
  function initSky() {
    sky = { g: new THREE.Group(), clouds: [], birds: [] };
    scene.add(sky.g);
    // voûte en dégradé : couleur du brouillard à l'horizon, plus profonde au zénith
    var domeMat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color(0x3d7fd0) }, uHor: { value: new THREE.Color(0x9fd3ee) } },
      vertexShader: 'varying vec3 vP;\nvoid main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uTop;\nuniform vec3 uHor;\nvarying vec3 vP;\nvoid main() { float h = clamp(normalize(vP).y, 0.0, 1.0); gl_FragColor = vec4(mix(uHor, uTop, pow(h, 0.6)), 1.0); }',
      side: THREE.BackSide, depthWrite: false, fog: false
    });
    sky.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), domeMat);
    sky.dome.renderOrder = -10; sky.dome.frustumCulled = false; sky.g.add(sky.dome);
    function disc(r, color, glowC) {
      var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, color); g.addColorStop(r, color); g.addColorStop(r + 0.03, glowC); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      if (r < 0.45) { x.globalAlpha = 0.16; x.fillStyle = '#400'; [[52, 54, 9], [76, 70, 6], [60, 78, 5], [78, 50, 4]].forEach(function (k) { x.beginPath(); x.arc(k[0], k[1], k[2], 0, 6.3); x.fill(); }); }
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, fog: false, depthWrite: false })); sky.g.add(sp); return sp;
    }
    sky.sun = disc(0.3, 'rgba(255,246,214,1)', 'rgba(255,232,150,.45)');
    sky.moon = disc(0.34, 'rgba(255,96,74,1)', 'rgba(255,60,40,.38)');
    // étoiles
    var n = 320, p = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, e = Math.asin(0.08 + Math.random() * 0.92); p[i * 3] = Math.cos(a) * Math.cos(e); p[i * 3 + 1] = Math.sin(e); p[i * 3 + 2] = Math.sin(a) * Math.cos(e); }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    sky.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false, map: FX.dotTexture() }));
    sky.stars.frustumCulled = false; sky.g.add(sky.stars);
    // nuages
    var cm = mats().cloud;
    for (i = 0; i < 9; i++) { var c = new THREE.Mesh(SH.cloud, cm); c.position.set((Math.random() - 0.5) * 360, 62 + Math.random() * 30, (Math.random() - 0.5) * 360); c.scale.setScalar(0.8 + Math.random() * 1.3); c.rotation.y = Math.random() * 6; scene.add(c); sky.clouds.push(c); }
    // oiseaux
    var bm = new THREE.MeshBasicMaterial({ color: 0x2a2f3a, side: THREE.DoubleSide }), wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0, 0, -0.18, 0.9, 0, -0.05], 3)); wg.userData.shared = true;
    for (i = 0; i < 5; i++) {
      var b = new THREE.Group(), wl = new THREE.Mesh(wg, bm), wr = new THREE.Mesh(wg, bm); wr.scale.x = -1; b.add(wl); b.add(wr); scene.add(b);
      sky.birds.push({ g: b, wl: wl, wr: wr, r: 18 + Math.random() * 34, h: 16 + Math.random() * 16, sp: (0.25 + Math.random() * 0.25) * (i % 2 ? 1 : -1), ph: Math.random() * 6.28 });
    }
  }

  // t : temps de jeu ; vx,vy,vz : point regardé
  Render.tick = function (dt, t, rt, vx, vy, vz) {
    U.uTime.value = t;
    var cp = camera.position, Dd = camera.far * 0.86, i;
    sky.g.position.copy(cp);
    sky.sun.position.set(0.45, 0.62, 0.38).normalize().multiplyScalar(Dd); sky.sun.scale.setScalar(Dd * 0.32);
    sky.moon.position.set(-0.42, 0.5, -0.62).normalize().multiplyScalar(Dd); sky.moon.scale.setScalar(Dd * 0.42);
    sky.stars.scale.setScalar(Dd * 0.98); sky.stars.rotation.y = t * 0.004; sky.dome.scale.setScalar(Dd * 0.99);
    for (i = 0; i < sky.clouds.length; i++) {
      var c = sky.clouds[i]; c.position.x += dt * (1.6 + i * 0.12);
      if (c.position.x - cp.x > 190) c.position.x -= 380; if (c.position.x - cp.x < -190) c.position.x += 380;
      if (c.position.z - cp.z > 190) c.position.z -= 380; if (c.position.z - cp.z < -190) c.position.z += 380;
    }
    for (i = 0; i < sky.birds.length; i++) {
      var b = sky.birds[i], a = t * b.sp + b.ph, fl = Math.sin(t * 9 + b.ph) * 0.7;
      b.g.visible = dayK > 0.7;
      b.g.position.set(vx + Math.cos(a) * b.r, vy + b.h + Math.sin(t * 0.7 + b.ph) * 2, vz + Math.sin(a) * b.r);
      b.g.rotation.y = -a + (b.sp > 0 ? 0 : Math.PI); b.wl.rotation.z = fl; b.wr.rotation.z = -fl;
    }
    if (rt) Render.tickZone(rt, dt, t, vx, vy, vz);
    FX.update(dt, vx, vy, vz);
  };

  // ---------- Ciel / brouillard / lumière ----------
  // Nuit de Lune Rouge : ciel violet sombre teinté de rouge, lune plus grande, lumière ambiante pourpre.
  // Render.nightLum (réglage « Nuits ») : 0 sombres, 1 normales, 2 claires.
  Render.nightLum = 1;
  var RED_NIGHT = new THREE.Color(0x3a0b1c), NIGHT_HEMI = new THREE.Color(0xc79ab8);
  var DAY_TOP = new THREE.Color(0x2f6fc4), NIGHT_TOP = new THREE.Color(0x03030d), tmpTop = new THREE.Color();
  var NIGHT_SKY = new THREE.Color(0x070d22), tmpSky = new THREE.Color(), tmpHemi = new THREE.Color(), tmpFog = new THREE.Color(), DUSK = new THREE.Color(0xff9a5a);
  // k : 0 (nuit) .. 1 (plein jour) ; skyHex : teinte du biome ; near/far : brouillard
  Render.atmosphere = function (k, skyHex, near, far, brume) {
    dayK = k;
    tmpSky.setHex(skyHex);
    if (brume) tmpSky.lerp(tmpC.setHex(0x8fae86), 0.7);
    tmpFog.copy(NIGHT_SKY).lerp(tmpSky, k);
    var dusk = Math.max(0, 1 - Math.abs(k - 0.5) * 3.2);          // lueur orangée du crépuscule
    tmpFog.lerp(DUSK, dusk * 0.35);
    var nk = clamp((0.5 - k) / 0.35, 0, 1), lum = Render.nightLum === undefined ? 1 : Render.nightLum;
    tmpFog.lerp(RED_NIGHT, nk * 0.5);
    scene.background.copy(tmpFog); scene.fog.color.copy(tmpFog);
    scene.fog.near = near; scene.fog.far = far;
    hemi.intensity = 0.24 + 0.66 * k + [-0.08, 0, 0.16][lum] * (1 - k); sun.intensity = 0.08 + 0.74 * k;
    tmpHemi.copy(NIGHT_HEMI).lerp(tmpC.setHex(0xdff3ff), k); hemi.color.copy(tmpHemi);
    sun.color.setHex(k > 0.62 ? 0xfff2d6 : k > 0.34 ? 0xffb070 : 0xb48cc0);
    var dim = camera.far; camera.far = Math.max(far * 1.6, 60); if (dim !== camera.far) camera.updateProjectionMatrix();
    if (sky) {
      var du = sky.dome.material.uniforms;
      du.uHor.value.copy(tmpFog);
      tmpTop.copy(NIGHT_TOP).lerp(DAY_TOP, k);
      du.uTop.value.copy(tmpFog).lerp(tmpTop, brume ? 0.15 : 0.55);
      var night = clamp((0.5 - k) / 0.28, 0, 1);
      sky.stars.material.opacity = night * 0.9; sky.stars.visible = night > 0.02;
      sky.moon.material.opacity = night; sky.moon.visible = night > 0.02;
      sky.sun.material.opacity = clamp((k - 0.3) / 0.4, 0, 1); sky.sun.visible = k > 0.3;
      mats().cloud.color.copy(tmpFog).lerp(tmpC.setHex(0xffffff), 0.25 + 0.6 * k);
      Mdl.windowMat().emissiveIntensity = night * 1.1;
    }
  };
  Render.setClouds = function (v) { sky.clouds.forEach(function (c) { c.visible = v; }); };
  Render.fov = function (f) { if (Math.abs(camera.fov - f) > 0.05) { camera.fov += (f - camera.fov) * 0.12; camera.updateProjectionMatrix(); } };
