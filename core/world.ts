// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import { LR } from './lr';
import './data';
/* Lune Rouge — génération du monde : graphe de zones, relief, contenu. Aucune dépendance (ni DOM, ni three). */
  var D = LR.D;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  LR.clamp = clamp; LR.smooth = smooth; LR.lerp = lerp;

  // ---------- Aléatoire / bruit ----------
  LR.rng = function (seed) {
    var a = (seed >>> 0) || 1;
    var f = function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = function (lo, hi) { return lo + (hi - lo) * f(); };
    f.int = function (lo, hi) { return lo + Math.floor(f() * (hi - lo + 1)); };
    f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
    f.chance = function (p) { return f() < p; };
    f.shuffle = function (arr) { for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(f() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; };
    return f;
  };
  function hash2(x, z, s) {
    var n = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s | 0, 2147483629)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x, z, s) {
    var ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
    var u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    var a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z, s, oct) {
    var sum = 0, amp = 1, tot = 0, f = 1;
    for (var i = 0; i < oct; i++) { sum += noise(x * f, z * f, s + i * 17) * amp; tot += amp; amp *= 0.5; f *= 2.05; }
    return sum / tot;
  }
  LR.noise = noise; LR.fbm = fbm;

  // ---------- Graphe du monde ----------
  LR.generateWorld = function (seed, nPlayers, cfg) {
    cfg = cfg || LR.makeCfg();
    var rng = LR.rng(seed);
    // le nombre de zones suit le nombre de joueurs, sans plafond autre que celui des joueurs
    var N = Math.max(8, Math.round(nPlayers * cfg.zonesPerPlayer + rng.range(-2, 2)));
    var maxNb = cfg.maxNeighbors, baseNb = Math.min(4, maxNb);
    var zones = [];
    function pickSize() {
      var r = rng(), acc = 0;
      for (var i = 0; i < D.SIZES.length; i++) { acc += D.SIZES[i].w; if (r < acc) return i; }
      return 1;
    }
    function mk(id, sizeIdx) {
      var sz = D.SIZES[sizeIdx];
      return { id: id, sizeIdx: sizeIdx, size: sz.id, sizeLabel: sz.label, R: sz.R, mr: 1 + sizeIdx * 0.5,
        mx: 0, my: 0, neighbors: [], parent: -1, dist: 0, biome: 'plaine', biome2: null, phi: 0,
        name: '', visited: false, known: false, brume: false, content: null, terrain: null };
    }
    zones.push(mk(0, rng.chance(0.5) ? 1 : 2));
    zones[0].known = true;
    for (var i = 1; i < N; i++) {
      var z = mk(i, pickSize()), placed = false, gap = 1.5;
      for (var att = 0; att < 400 && !placed; att++) {
        if (att > 0 && att % 100 === 0) gap += 0.7;
        var cand = zones.filter(function (q) { return q.neighbors.length < baseNb; });
        if (!cand.length) cand = zones;
        var parent = cand[Math.floor(rng() * cand.length)];
        var ang = rng() * Math.PI * 2, dist = parent.mr + z.mr + gap;
        var px = parent.mx + Math.cos(ang) * dist, py = parent.my + Math.sin(ang) * dist, ok = true;
        for (var k = 0; k < zones.length; k++) {
          var o = zones[k], dd = Math.hypot(px - o.mx, py - o.my);
          if (dd < o.mr + z.mr + 0.9) { ok = false; break; }
        }
        if (!ok) continue;
        z.mx = px; z.my = py; z.parent = parent.id;
        parent.neighbors.push(z.id); z.neighbors.push(parent.id);
        for (k = 0; k < zones.length; k++) {
          var q = zones[k];
          if (q.id === parent.id || q.id === z.id) continue;
          var d2 = Math.hypot(z.mx - q.mx, z.my - q.my);
          if (d2 < q.mr + z.mr + gap + 1.5 && q.neighbors.length < maxNb && z.neighbors.length < maxNb && rng() < 0.25 + cfg.density * 0.5) {
            q.neighbors.push(z.id); z.neighbors.push(q.id);
          }
        }
        placed = true;
      }
      zones.push(z);
    }
    // densité : l'arbre ci-dessus garantit que tout est relié ; on ajoute des liaisons entre zones proches,
    // en priorité pour les culs-de-sac, dans la limite de maxNeighbors voisins par zone
    if (cfg.density > 0) {
      var pairs = [];
      for (var a1 = 0; a1 < zones.length; a1++) for (var b1 = a1 + 1; b1 < zones.length; b1++) {
        var za = zones[a1], zb = zones[b1];
        if (za.neighbors.indexOf(zb.id) >= 0) continue;
        var gp = Math.hypot(za.mx - zb.mx, za.my - zb.my) - za.mr - zb.mr;
        if (gp < 2.2 + cfg.density * 2.6) pairs.push({ a: za, b: zb, g: gp, leaf: za.neighbors.length < 2 || zb.neighbors.length < 2 });
      }
      pairs.sort(function (p1, p2) { return (p1.leaf === p2.leaf ? 0 : p1.leaf ? -1 : 1) || p1.g - p2.g; });
      var target = Math.round(zones.length * (1 + cfg.density * 0.9)), nEdges = 0;
      zones.forEach(function (zq) { nEdges += zq.neighbors.length; }); nEdges /= 2;
      for (var pi = 0; pi < pairs.length && nEdges < target; pi++) {
        var pr = pairs[pi];
        if (pr.a.neighbors.length >= maxNb || pr.b.neighbors.length >= maxNb) continue;
        if (!(pr.a.neighbors.length < 2 || pr.b.neighbors.length < 2) && rng() > cfg.density) continue;
        pr.a.neighbors.push(pr.b.id); pr.b.neighbors.push(pr.a.id); nEdges++;
      }
    }
    // le centre a au moins 3 voisins
    var c0 = zones[0];
    if (c0.neighbors.length < 3) {
      var order = zones.slice(1).filter(function (q) { return c0.neighbors.indexOf(q.id) < 0; })
        .sort(function (a, b) { return Math.hypot(a.mx, a.my) - Math.hypot(b.mx, b.my); });
      while (c0.neighbors.length < 3 && order.length) { var q2 = order.shift(); c0.neighbors.push(q2.id); q2.neighbors.push(0); }
    }
    // distances depuis le centre
    var queue = [0]; zones[0].dist = 0; var seen = { 0: true };
    while (queue.length) {
      var cur = zones[queue.shift()];
      cur.neighbors.forEach(function (nb) { if (!seen[nb]) { seen[nb] = true; zones[nb].dist = cur.dist + 1; queue.push(nb); } });
    }
    // biomes
    zones[0].biome = 'plaine'; zones[0].biome2 = 'foret'; zones[0].phi = rng() * 6.28;
    for (i = 1; i < N; i++) {
      var pz = zones[zones[i].parent], pb = pz.biome;
      zones[i].biome = rng.chance(0.38) ? pb : rng.pick(D.COMPAT[pb]);
    }
    var need = ['lac', 'montagne', 'volcan'];
    if (N >= 14) need.push('desert', 'neige');
    for (i = 1; i < Math.floor(N / 5); i++) need.push('montagne');     // au moins une montagne pour 5 zones : les diamants en dépendent
    var locked = {};
    need.forEach(function (b) {
      var ex = zones.filter(function (z) { return z.id !== 0 && z.biome === b && !locked[z.id]; });
      if (ex.length) { locked[ex[0].id] = true; return; }
      var cands = zones.filter(function (z) { return z.id !== 0 && !locked[z.id]; }).map(function (z) {
        var s = z.dist + rng();
        if (z.neighbors.some(function (nb) { return D.COMPAT[b].indexOf(zones[nb].biome) >= 0; })) s += 10;
        return { z: z, s: s };
      }).sort(function (a, b2) { return b2.s - a.s; });
      if (cands.length) { cands[0].z.biome = b; locked[cands[0].z.id] = true; }
    });
    // zones hybrides : le second biome fait face à un voisin compatible
    for (i = 1; i < N; i++) {
      var zz = zones[i];
      if (!rng.chance(0.5)) continue;
      var opts = zz.neighbors.filter(function (nb) {
        var nbb = zones[nb].biome; return nbb !== zz.biome && D.COMPAT[zz.biome].indexOf(nbb) >= 0;
      });
      if (!opts.length) continue;
      var nbz = zones[rng.pick(opts)];
      zz.biome2 = nbz.biome; zz.phi = Math.atan2(nbz.my - zz.my, nbz.mx - zz.mx);
    }
    // noms
    var used = {};
    zones.forEach(function (z) {
      if (z.id === 0) { z.name = 'Le Village'; return; }
      var nm, tries = 0;
      do { nm = rng.pick(D.NAME_WORDS[z.biome]) + ' ' + rng.pick(D.NAME_SUFFIX); tries++; } while (used[nm] && tries < 30);
      used[nm] = true; z.name = nm;
    });
    var maxDist = 0; zones.forEach(function (z) { if (z.dist > maxDist) maxDist = z.dist; });
    var edges = [];
    zones.forEach(function (z) { z.neighbors.forEach(function (nb) { if (nb > z.id) edges.push([z.id, nb]); }); });
    return { seed: seed, cfg: cfg, zones: zones, edges: edges, maxDist: maxDist };
  };

  // plus court chemin (premier pas) ; evite les zones englouties par la Brume
  LR.nextHop = function (world, from, to, avoidBrume) {
    if (from === to) return from;
    var prev = {}; prev[from] = -1; var q = [from];
    while (q.length) {
      var c = q.shift();
      if (c === to) break;
      var nbs = world.zones[c].neighbors;
      for (var i = 0; i < nbs.length; i++) {
        var nb = nbs[i];
        if (prev[nb] !== undefined) continue;
        if (avoidBrume && world.zones[nb].brume) continue;
        prev[nb] = c; q.push(nb);
      }
    }
    if (prev[to] === undefined) return -1;
    var cur = to;
    while (prev[cur] !== from) cur = prev[cur];
    return cur;
  };

  // ---------- Relief ----------
  function rgb(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
  function mix(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; }
  var C = {
    grassA: rgb(0x86c95f), grassB: rgb(0x6aae4e), forA: rgb(0x4d9648), forB: rgb(0x3a7a3c), dirt: rgb(0x7a5f3c),
    sand: rgb(0xe3d3a0), wet: rgb(0xb5a77a), sandA: rgb(0xe9d28f), sandB: rgb(0xd8b56a), redrock: rgb(0xb5683c),
    rock: rgb(0x8a8780), rock2: rgb(0x6f6c68), snow: rgb(0xf6fafe), ice: rgb(0xd5e6f2),
    ash: rgb(0x4c413d), ash2: rgb(0x383130), lavaGlow: rgb(0xd2441c)
  };

  LR.terrainOf = function (world, zone) {
    if (zone.terrain) return zone.terrain;
    var s = (world.seed * 13 + zone.id * 977) | 0, R = zone.R;
    var rr = LR.rng(s + 5), p1 = rr() * 6.28, p2 = rr() * 6.28, p3 = rr() * 6.28;
    var A = zone.biome, B = zone.biome2, cphi = Math.cos(zone.phi), sphi = Math.sin(zone.phi);
    var T = { zone: zone, lava: null, vol: null, lake: null };

    function radiusAt(a) { return R * (1 + 0.09 * Math.sin(3 * a + p1) + 0.05 * Math.sin(5 * a + p2) + 0.03 * Math.sin(8 * a + p3)); }
    T.radiusAt = radiusAt;

    // sorties : un chemin par zone voisine, dans la direction de cette zone sur la carte du monde.
    // On ne change de zone qu'au bout d'un chemin ; ailleurs, le bord de la zone arrête le joueur.
    T.EXIT_HALF = 4.5;      // demi-largeur (le long du bord) de la trouée du chemin dans la lisière
    T.exits = zone.neighbors.map(function (nb) { var Z = world.zones[nb]; return { to: nb, a: Math.atan2(Z.my - zone.my, Z.mx - zone.mx) }; });
    /** zone voisine dont le chemin passe à moins de `half` du point, s'il est à moins de `margin` du bord ; sinon -1 */
    T.exitAt = function (x, z, margin, half) {
      var a = Math.atan2(z, x), rb = radiusAt(a), best = -1, bd = half === undefined ? T.EXIT_HALF : half;
      if (Math.hypot(x, z) < rb - margin) return -1;
      for (var q = 0; q < T.exits.length; q++) {
        var e = T.exits[q], da = Math.abs(Math.atan2(Math.sin(a - e.a), Math.cos(a - e.a))) * rb;
        if (da < bd) { bd = da; best = e.to; }
      }
      return best;
    };
    T.exitTo = function (to) { for (var q = 0; q < T.exits.length; q++) if (T.exits[q].to === to) return T.exits[q]; return null; };

    // volcan
    if (A === 'volcan' || B === 'volcan') {
      var prim = A === 'volcan';
      var v = { x: prim ? 0 : cphi * R * 0.55, z: prim ? 0 : sphi * R * 0.55 };
      v.rv = (prim ? 0.6 : 0.4) * R; v.rimR = (prim ? 0.18 : 0.12) * R; v.coneH = 0.4 * v.rv; v.depth = 0.45 * v.rimR;
      T.vol = v;
    }
    if (A === 'lac' || B === 'lac') {
      var prl = A === 'lac';
      T.lake = { x: prl ? 0 : cphi * R * 0.5, z: prl ? 0 : sphi * R * 0.5, r: (prl ? 0.6 : 0.38) * R };
    }
    function volH(x, z) {
      var v = T.vol; if (!v) return 0;
      var d = Math.hypot(x - v.x, z - v.z);
      if (d >= v.rv) return 0;
      if (d > v.rimR) return v.coneH * Math.pow(1 - (d - v.rimR) / (v.rv - v.rimR), 1.3);
      var q = d / v.rimR; return v.coneH - v.depth * (1 - q * q);
    }
    function lakeH(x, z) {
      var l = T.lake; if (!l) return 0;
      var d = Math.hypot(x - l.x, z - l.z) / l.r;
      return -6 * (1 - smooth(0.1, 1, d));
    }
    function baseH(b, x, z) {
      var d = Math.hypot(x, z) / R, n, r;
      switch (b) {
        case 'plaine': return 1.2 + 2.6 * fbm(x * 0.018, z * 0.018, s, 3) + 0.5 * noise(x * 0.09, z * 0.09, s + 1);
        case 'foret': return 1.5 + 3.6 * fbm(x * 0.026, z * 0.026, s + 2, 3);
        case 'desert': n = fbm(x * 0.022, z * 0.022, s + 3, 3); return 1 + 3.4 * (1 - Math.abs(2 * n - 1)) + 1.2 * noise(x * 0.12, z * 0.12, s + 4);
        case 'montagne':
          // crêtes adoucies (le haut des crêtes est arrondi) et moins hautes qu'avant : 16 m au lieu de 24
          n = fbm(x * 0.017, z * 0.017, s + 5, 4); r = 1 - Math.abs(2 * n - 1); r = r * r * (3 - 2 * r);
          return 2 + (5 + 16 * Math.pow(r, 1.4)) * (0.25 + 0.75 * smooth(0.1, 0.6, d)) + 1.0 * noise(x * 0.08, z * 0.08, s + 6);
        case 'neige':
          n = fbm(x * 0.02, z * 0.02, s + 9, 3); r = 1 - Math.abs(2 * n - 1);
          r = r * r * (3 - 2 * r);
          return 2 + 4 * fbm(x * 0.026, z * 0.026, s + 10, 3) + 10 * Math.pow(r, 2) * smooth(0.25, 0.85, d);
        case 'volcan': return 1.5 + 2.2 * fbm(x * 0.03, z * 0.03, s + 7, 3) + volH(x, z);
        case 'lac': return 1.6 + 2.0 * fbm(x * 0.03, z * 0.03, s + 8, 3) + lakeH(x, z);
      }
      return 1;
    }
    function wB(x, z) {
      if (!B) return 0;
      var u = (x * cphi + z * sphi) / R, w = smooth(-0.15, 0.5, u);
      if (A === 'volcan') w *= smooth(0.22, 0.55, Math.hypot(x, z) / R);
      return w;
    }
    T.wB = wB;
    function height(x, z) {
      var h = baseH(A, x, z), d = Math.hypot(x, z);
      if (B) { var w = wB(x, z); if (w > 0.001) h = lerp(h, baseH(B, x, z), w); }
      if (zone.id === 0) h = lerp(1.3 + 0.4 * noise(x * 0.1, z * 0.1, s), h, smooth(12, 34, d));
      var rb = radiusAt(Math.atan2(z, x));
      if (d > rb - 14) h += Math.pow(Math.min(1.6, (d - (rb - 14)) / 14), 1.8) * 4;     // le sol remonte doucement vers la frontière
      return h;
    }
    T.height = height;
    T.biomeAt = function (x, z, r) { if (!B) return A; return (r ? r() : 0.5) < wB(x, z) ? B : A; };
    T.slope = function (x, z) {
      var e = 0.9, hx = height(x + e, z) - height(x - e, z), hz = height(x, z + e) - height(x, z - e);
      return Math.hypot(hx, hz) / (2 * e);
    };
    if (T.vol) {
      var v2 = T.vol, floorY = height(v2.x, v2.z);
      T.lava = { x: v2.x, z: v2.z, y: floorY + 0.28 * v2.depth, r: v2.rimR * Math.sqrt(0.28) + 0.25, rimR: v2.rimR };
      T.lava.heatR = T.lava.r + 2.6;
    }
    T.inLava = function (x, z) { var l = T.lava; return !!l && Math.hypot(x - l.x, z - l.z) < l.r; };
    T.heat = function (x, z) { var l = T.lava; return !!l && Math.hypot(x - l.x, z - l.z) < l.heatR; };
    T.land = function (x, z) { return height(x, z) > -0.5 && !T.inLava(x, z); };

    function colB(b, x, z, h, o) {
      var n = noise(x * 0.12, z * 0.12, s + 30), n2 = noise(x * 0.5, z * 0.5, s + 31);
      if (h < -0.35) { mix(o, C.wet, C.sand, clamp((h + 3) / 3, 0, 1)); return; }
      switch (b) {
        case 'plaine': if (h < 0.35) mix(o, C.sand, C.grassA, smooth(-0.2, 0.35, h)); else mix(o, C.grassA, C.grassB, n); break;
        case 'foret': mix(o, C.forA, C.forB, n); if (n2 > 0.82) mix(o, o, C.dirt, 0.35); if (h < 0.3) mix(o, C.sand, o, smooth(-0.2, 0.3, h)); break;
        case 'desert': mix(o, C.sandA, C.sandB, n); if (noise(x * 0.04, z * 0.04, s + 32) > 0.7) mix(o, o, C.redrock, 0.35); break;
        case 'montagne':
          if (h < 2.6) mix(o, C.grassB, C.rock, smooth(1.5, 2.6, h)); else if (h < 13) mix(o, C.rock, C.rock2, n); else mix(o, C.rock2, C.snow, smooth(13, 17, h)); break;
        case 'neige': mix(o, C.snow, C.ice, n * 0.7); if (h > 7) mix(o, o, C.rock2, smooth(7, 12, h) * 0.4); break;
        case 'volcan':
          mix(o, C.ash, C.ash2, n);
          if (T.vol) { var dv = Math.hypot(x - T.vol.x, z - T.vol.z); if (dv < T.vol.rimR * 1.05) mix(o, o, C.lavaGlow, smooth(T.vol.rimR * 1.05, T.vol.rimR * 0.45, dv) * 0.75); }
          break;
        case 'lac': if (h < 1.0) mix(o, C.sand, C.grassA, smooth(0.2, 1.0, h)); else mix(o, C.grassA, C.grassB, n); break;
      }
    }
    var tmpc = [0, 0, 0];
    T.color = function (x, z, h, out) {
      colB(A, x, z, h, out);
      if (B) { var w = wB(x, z); if (w > 0.001) { colB(B, x, z, h, tmpc); mix(out, out, tmpc, w); } }
      var v = 0.95 + noise(x * 0.13, z * 0.13, s + 40) * 0.1;   // variation douce, sans taches d'un sommet à l'autre
      out[0] *= v; out[1] *= v; out[2] *= v;
      return out;
    };
    // ce terrain a-t-il de l'eau ?
    T.hasWater = false;
    for (var a = 0; a < 40 && !T.hasWater; a++) {
      var aa = rr() * 6.28, rd = Math.sqrt(rr()) * R * 0.9;
      if (height(Math.cos(aa) * rd, Math.sin(aa) * rd) < -0.7) T.hasWater = true;
    }
    if (T.lake) T.hasWater = true;
    zone.terrain = T;
    return T;
  };

  // ---------- Contenu d'une zone ----------
  LR.ensureContent = function (world, zone) {
    if (zone.content) return zone.content;
    var T = LR.terrainOf(world, zone);
    var rng = LR.rng(world.seed * 7919 + zone.id * 104729 + 17);
    var c = zone.content = { trees: [], pickups: [], bushes: [], ores: [], chests: [], chestSpots: [], animals: [], structs: [], tombs: [], huts: [] };
    var R = zone.R, area = Math.PI * R * R * 0.8;

    function randPoint(frac) {
      var a = rng() * 6.2832, r = Math.sqrt(rng()) * frac, rb = T.radiusAt(a);
      return { x: Math.cos(a) * rb * r, z: Math.sin(a) * rb * r };
    }
    function clearCenter(p, rad) { return Math.hypot(p.x, p.z) > rad; }
    function densOf(table) {
      var m = table[zone.biome] || 0;
      if (zone.biome2) m = Math.max(m, table[zone.biome2] || 0);
      return m;
    }
    function scatter(table, perUnit, make) {
      var maxD = densOf(table); if (maxD <= 0) return;
      var count = Math.round(area / 1000 * maxD * perUnit), placed = 0, guard = 0;
      while (placed < count && guard < count * 6 + 20) {
        guard++;
        var p = randPoint(0.93), b = T.biomeAt(p.x, p.z, rng), dd = table[b] || 0;
        if (rng() > dd / maxD) continue;
        if (!T.land(p.x, p.z) || !clearCenter(p, 7) || T.slope(p.x, p.z) > 0.9) continue;
        make(p, b); placed++;
      }
    }
    var huts = [];
    if (zone.id === 0) {
      var nh = 6, a0 = rng() * 6.28;
      for (var hi = 0; hi < nh; hi++) {
        var ang = a0 + hi * (6.2832 / nh) + rng() * 0.3, rad = 17 + rng() * 5;
        var hx = Math.cos(ang) * rad, hz = Math.sin(ang) * rad;
        var hh = { k: 'hut', x: hx, z: hz, y: T.height(hx, hz), rot: ang, s: 1 + rng() * 0.3, col: rng.pick([0xc98b5a, 0xb7794d, 0xd6a672]) };
        c.huts.push(hh); huts.push(hh);
      }
      c.structs.push({ k: 'forge', x: 8, z: -5, y: T.height(8, -5), perm: true });
      c.structs.push({ k: 'campfire', x: -6, z: 6, y: T.height(-6, 6), perm: true, until: 1e12 });
    }
    function nearHut(p) { for (var i = 0; i < huts.length; i++) if (Math.hypot(p.x - huts[i].x, p.z - huts[i].z) < 5) return true; return false; }

    // arbres
    scatter(D.TREE_DENS, 1, function (p, b) {
      if (nearHut(p)) return;
      var conif = (b === 'foret' || b === 'neige' || b === 'montagne');
      c.trees.push({ k: 'tree', x: p.x, z: p.z, y: T.height(p.x, p.z), s: rng.range(0.8, 1.5), rot: rng() * 6.28, conif: conif, snow: b === 'neige', b: b, alive: true, regrowAt: 0 });
    });
    // cailloux / branches au sol
    scatter(D.CAILLOU_DENS, 1, function (p, b) { if (!nearHut(p)) c.pickups.push({ k: 'caillou', item: 'caillou', x: p.x, z: p.z, y: T.height(p.x, p.z), s: rng.range(0.7, 1.2), rot: rng() * 6.28, alive: true, regrowAt: 0 }); });
    scatter(D.BRANCHE_DENS, 1, function (p, b) { if (!nearHut(p)) c.pickups.push({ k: 'branche', item: 'branche', x: p.x, z: p.z, y: T.height(p.x, p.z), s: rng.range(0.7, 1.2), rot: rng() * 6.28, alive: true, regrowAt: 0 }); });
    // un petit lot garanti près du spawn pour démarrer
    if (zone.id === 0) {
      for (var g = 0; g < 7; g++) {
        var ga = rng() * 6.28, gr = rng.range(5, 11), gx = Math.cos(ga) * gr, gz = Math.sin(ga) * gr, kind = g < 4 ? 'branche' : 'caillou';
        c.pickups.push({ k: kind, item: kind, x: gx, z: gz, y: T.height(gx, gz), s: 1, rot: rng() * 6.28, alive: true, regrowAt: 0 });
      }
    }
    // buissons à baies
    scatter(D.BUSH_DENS, 1, function (p, b) { if (!nearHut(p)) c.bushes.push({ k: 'bush', x: p.x, z: p.z, y: T.height(p.x, p.z), s: rng.range(0.8, 1.2), alive: true, regrowAt: 0 }); });

    // ---- minerais en filons ----
    var veinN = D.SIZES[zone.sizeIdx].veins, maxH = -99;
    for (var i = 0; i < 40; i++) { var pp = randPoint(0.9); var hh2 = T.height(pp.x, pp.z); if (hh2 > maxH) maxH = hh2; }
    function pickOre(biome) {
      var tab = D.ORE_TABLE[biome], tot = 0, k;
      for (k in tab) tot += tab[k];
      var r = rng() * tot;
      for (k in tab) { r -= tab[k]; if (r <= 0) return k; }
      return 'cuivre';
    }
    function sitePoint(ore) {
      var best = null, bestScore = -1e9;
      for (var t = 0; t < 30; t++) {
        var p = randPoint(0.88);
        if (!T.land(p.x, p.z) || T.slope(p.x, p.z) > 1.0 || Math.hypot(p.x, p.z) < 10) continue;
        var h = T.height(p.x, p.z), sc = rng();
        if (ore === 'diamant') {
          // plutôt en hauteur, mais pas tous au sommet : un filon de diamant se tient à 25 m au moins des autres
          sc += Math.min(h, 8) * 0.06;
          for (var q2 = 0; q2 < c.ores.length; q2++) if (c.ores[q2].ore === 'diamant' && Math.hypot(c.ores[q2].x - p.x, c.ores[q2].z - p.z) < 25) { sc -= 5; break; }
        }
        if (sc > bestScore) { bestScore = sc; best = p; }
        if (ore !== 'diamant' && t > 3) break;
      }
      return best;
    }
    function netheriteSite() {
      var l = T.lava; if (!l) return null;
      var a = rng() * 6.28, r = l.rimR * rng.range(0.66, 0.82);
      return { x: l.x + Math.cos(a) * r, z: l.z + Math.sin(a) * r };
    }
    function addVein(ore, site) {
      if (!site) return;
      var cnt = rng.int(D.VEIN_SIZE[ore][0], D.VEIN_SIZE[ore][1]), put = 0, guard = 0;
      while (put < cnt && guard < 30) {
        guard++;
        var a = rng() * 6.28, r = put === 0 ? 0 : rng.range(1.6, 3.8), x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r;
        if (!T.land(x, z) || T.slope(x, z) > 1.3) continue;
        var clash = false;
        for (var q = 0; q < c.ores.length; q++) if (Math.hypot(c.ores[q].x - x, c.ores[q].z - z) < 1.9) { clash = true; break; }
        if (clash) continue;
        c.ores.push({ k: 'ore', ore: ore, x: x, z: z, y: T.height(x, z), s: rng.range(0.9, 1.3), rot: rng() * 6.28, left: rng.int(D.ORE[ore].yield[0], D.ORE[ore].yield[1]), depleted: false, respawnAt: 0 });
        put++;
      }
    }
    var hasVol = !!T.lava, forced = [];
    if (hasVol) forced.push('netherite');
    if (zone.biome === 'montagne') forced.push('diamant', 'fer');
    if (zone.biome === 'volcan') forced.push('diamant');
    if (zone.biome === 'desert') forced.push('fer');
    if (zone.biome === 'neige') forced.push('diamant');
    forced.forEach(function (ore) { addVein(ore, ore === 'netherite' ? netheriteSite() : sitePoint(ore)); });
    var extra = Math.max(2, veinN + (rng() < 0.4 ? 1 : 0));
    for (i = 0; i < extra; i++) {
      var pp2 = randPoint(0.8), bb = T.biomeAt(pp2.x, pp2.z, rng), ore = pickOre(bb);
      if (ore === 'netherite') { if (hasVol && rng() < 0.35) addVein('netherite', netheriteSite()); else ore = 'diamant'; }
      if (ore !== 'netherite') {
        var vm = (D.VEIN_MULT[ore] || 1) * (world.cfg ? world.cfg['ore' + ore.charAt(0).toUpperCase() + ore.slice(1)] : 1);
        if (vm < 1 && rng() > vm && i > 0) continue;            // moins de filons (le premier est garanti)
        addVein(ore, sitePoint(ore));
        if (vm > 1 && rng() < vm - 1) addVein(ore, sitePoint(ore));
      }
    }

    // ---- coffres ----
    var ci = D.SIZES[zone.sizeIdx].chests, nChest = Math.floor(ci) + (rng() < (ci % 1) ? 1 : 0);
    // les coffres sont posés dans des endroits dégagés (ni sous un arbre, ni dans un buisson, ni contre un filon) pour qu'on les voie de loin
    function chestScore(sp) {
      var q3, d3, open = 12;
      for (q3 = 0; q3 < c.trees.length; q3++) { d3 = Math.hypot(c.trees[q3].x - sp.x, c.trees[q3].z - sp.z); if (d3 < 4) return -1; open = Math.min(open, d3); }
      for (q3 = 0; q3 < c.bushes.length; q3++) { d3 = Math.hypot(c.bushes[q3].x - sp.x, c.bushes[q3].z - sp.z); if (d3 < 2.5) return -1; }
      for (q3 = 0; q3 < c.ores.length; q3++) { d3 = Math.hypot(c.ores[q3].x - sp.x, c.ores[q3].z - sp.z); if (d3 < 3) return -1; }
      return rng() + open / 6;      // plus c'est dégagé autour, mieux c'est
    }
    var cand = [];
    for (i = 0; i < 48; i++) {
      var sp = randPoint(0.88);
      if (T.land(sp.x, sp.z) && T.slope(sp.x, sp.z) < 0.5 && Math.hypot(sp.x, sp.z) > 9 && !nearHut(sp)) { var scc = chestScore(sp); if (scc >= 0) cand.push({ x: sp.x, z: sp.z, sc: scc }); }
    }
    cand.sort(function (a4, b4) { return b4.sc - a4.sc; });
    cand.slice(0, 12).forEach(function (sp) { c.chestSpots.push({ x: sp.x, z: sp.z, y: T.height(sp.x, sp.z), used: false }); });
    for (i = 0; i < nChest && i < c.chestSpots.length; i++) {
      var spot = c.chestSpots[i]; spot.used = true;
      c.chests.push({ k: 'chest', spot: i, x: spot.x, z: spot.z, y: spot.y, open: false, respawnAt: 0 });
    }

    // ---- faune ----
    function addAnimal(kind, x, z) {
      var def = D.ANIMALS[kind];
      c.animals.push({ k: 'animal', kind: kind, x: x, z: z, hx: x, hz: z, hp: def.hp, maxHp: def.hp, dead: false, respawnAt: 0 });
    }
    [zone.biome, zone.biome2].forEach(function (bio, bi) {
      if (!bio) return;
      var share = zone.biome2 ? (bi === 0 ? 0.6 : 0.4) : 1;
      (D.FAUNA[bio] || []).forEach(function (row) {
        var kind = row[0], n = area / 10000 * row[1] * share, cnt = Math.floor(n) + (rng() < n % 1 ? 1 : 0);
        for (var k = 0; k < cnt; k++) {
          var x = 0, z = 0, ok = false;
          for (var t = 0; t < 25 && !ok; t++) {
            var p = randPoint(0.9); x = p.x; z = p.z;
            var h = T.height(x, z), b = T.biomeAt(x, z, rng);
            if (kind === 'croco') ok = h > -1.6 && h < 1.4 && !!T.lake && Math.hypot(x - T.lake.x, z - T.lake.z) < T.lake.r * 1.1;
            else if (kind === 'salamandre') { if (T.lava) { var a2 = rng() * 6.28, r2 = T.lava.r + rng.range(1.5, T.lava.rimR * 1.5); x = T.lava.x + Math.cos(a2) * r2; z = T.lava.z + Math.sin(a2) * r2; ok = T.land(x, z); } }
            else ok = (b === bio || !zone.biome2) && T.land(x, z) && T.slope(x, z) < 0.8 && Math.hypot(x, z) > (D.ANIMALS[kind].hostile ? 22 : 9);
          }
          if (ok) addAnimal(kind, x, z);
        }
      });
    });
    return c;
  };

  // table de butin d'un coffre
  LR.rollLoot = function (rng, danger, luck) {
    var out = {}, n = 2 + Math.floor(rng() * 3), lk = 1 + (luck || 0);
    function add(id, k) { out[id] = (out[id] || 0) + k; }
    for (var i = 0; i < n; i++) {
      var r = rng();
      if (r < 0.22) add('baie', 2 + Math.floor(rng() * 3));
      else if (r < 0.36) add('viande_cuite', 1 + Math.floor(rng() * 2));
      else if (r < 0.50) add('bois', 2 + Math.floor(rng() * 3));
      else if (r < 0.60) add('caillou', 3 + Math.floor(rng() * 3));
      else if (r < 0.74) add('cuivre', 1 + Math.floor(rng() * 2));
      else if (r < 0.90 && danger >= 1) add('fer', 1 + Math.floor(rng() * 2));
      else if (r < 0.96 && danger >= 2) add('diamant', 1);
      else add('branche', 2 + Math.floor(rng() * 2));
    }
    if (rng() < 0.05 * lk * (1 + danger * 0.6)) add('diamant', 1);
    var gearOut = [];
    if (rng() < (0.07 + danger * 0.03) * lk) {
      var slot = Math.floor(rng() * 4), tier = rng() < 0.12 + danger * 0.08 ? 1 : 0;
      gearOut.push(D.SLOTS[slot] + '_' + tier);
    }
    return { items: out, gear: gearOut };
  };
