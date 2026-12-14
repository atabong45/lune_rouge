// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import * as THREE from 'three';
import { LR } from '../../core/lr';
import '../../core/index';
/* Lune Rouge — sons synthétisés (WebAudio), volume volontairement très bas. Aucun fichier audio. */
  // volume : niveau de base (très bas) ; vol.main, vol.music, vol.sfx : réglages du joueur (0..1, voir settings.ts)
  var S = LR.Sfx = { muted: false, volume: 0.11, vol: { main: 1, music: 0.6, sfx: 1 } };
  var ctx = null, master = null, sfxBus = null, noiseBuf = null, amb = null, mus = null, lastPlay = {};
  function mainGain() { return S.muted ? 0 : S.volume * S.vol.main; }

  S.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = mainGain();
      var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6;
      master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = S.vol.sfx; sfxBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      startAmbient(); startMusic();
    } catch (e) { ctx = null; }
  };
  /** réglages de volume (0..1) : général, musique, effets */
  S.setVolumes = function (v) {
    for (var k in v) if (typeof v[k] === 'number') S.vol[k] = Math.max(0, Math.min(1, v[k]));
    if (!ctx) return;
    master.gain.setTargetAtTime(mainGain(), ctx.currentTime, 0.05);
    sfxBus.gain.setTargetAtTime(S.vol.sfx, ctx.currentTime, 0.05);
    if (mus) mus.bus.gain.setTargetAtTime(S.vol.music, ctx.currentTime, 0.1);
  };
  S.setMuted = function (m) {
    S.muted = m; try { localStorage.setItem('lr_mute', m ? '1' : '0'); } catch (e) { }
    if (master) master.gain.setTargetAtTime(mainGain(), ctx.currentTime, 0.05);
  };
  try { S.muted = localStorage.getItem('lr_mute') === '1'; } catch (e) { }

  function env(g, t, a, d, vol) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  // o : {f, to, dur, type, vol, at, a, vib}
  function tone(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.at || 0), osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.dur);
    if (o.vib) { var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f * 0.03; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + o.dur + 0.1); }
    env(g, t, o.a || 0.006, o.dur, o.vol || 0.3);
    var out = g;
    if (o.lp) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); out = f; }
    osc.connect(g); out.connect(o.dest || sfxBus); osc.start(t); osc.stop(t + o.dur + (o.a || 0.006) + 0.05);
  }
  // o : {dur, vol, type, f, to, q, at, a}
  function noise(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.at || 0), src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q || 1;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    env(g, t, o.a || 0.004, o.dur, o.vol || 0.3);
    src.connect(f); f.connect(g); g.connect(o.dest || sfxBus);
    src.start(t, Math.random() * 0.9); src.stop(t + o.dur + (o.a || 0.004) + 0.05);
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var DEF = {
    click: function (v) { tone({ f: 660, to: 880, dur: 0.05, type: 'triangle', vol: 0.18 * v }); },
    open: function (v) { noise({ dur: 0.12, f: 900, to: 2400, vol: 0.14 * v, q: 0.8 }); tone({ f: 420, to: 640, dur: 0.09, type: 'triangle', vol: 0.12 * v }); },
    close: function (v) { noise({ dur: 0.1, f: 2000, to: 700, vol: 0.12 * v, q: 0.8 }); },
    error: function (v) { tone({ f: 180, to: 140, dur: 0.14, type: 'square', vol: 0.12 * v, lp: 900 }); },
    step: function (v) { noise({ dur: 0.07, f: rnd(500, 800), vol: 0.13 * v, q: 0.7, type: 'lowpass' }); },
    stepSnow: function (v) { noise({ dur: 0.11, f: rnd(1800, 2600), vol: 0.1 * v, q: 1.4 }); },
    stepSand: function (v) { noise({ dur: 0.1, f: rnd(1000, 1500), vol: 0.09 * v, q: 0.5 }); },
    stepRock: function (v) { noise({ dur: 0.045, f: rnd(1400, 2000), vol: 0.13 * v, q: 2 }); tone({ f: rnd(120, 160), to: 80, dur: 0.04, vol: 0.1 * v }); },
    splash: function (v) { noise({ dur: 0.22, f: 900, to: 2600, vol: 0.14 * v, q: 0.6 }); },
    stepWolf: function (v) { noise({ dur: 0.09, f: 320, vol: 0.2 * v, type: 'lowpass' }); tone({ f: 70, to: 45, dur: 0.08, vol: 0.2 * v }); },
    chop: function (v) { noise({ dur: 0.06, f: 1200, vol: 0.3 * v, q: 1 }); tone({ f: rnd(150, 190), to: 90, dur: 0.1, type: 'triangle', vol: 0.3 * v }); },
    mine: function (v) { tone({ f: rnd(1500, 1900), to: 1100, dur: 0.09, type: 'triangle', vol: 0.2 * v }); noise({ dur: 0.05, f: 3200, vol: 0.2 * v, q: 2 }); tone({ f: 200, to: 110, dur: 0.06, vol: 0.2 * v }); },
    treefall: function (v) { noise({ dur: 0.5, f: 700, to: 200, vol: 0.22 * v, q: 0.5 }); tone({ f: 110, to: 50, dur: 0.3, vol: 0.3 * v, at: 0.45 }); noise({ dur: 0.25, f: 1800, vol: 0.14 * v, at: 0.45, q: 0.4 }); },
    orebreak: function (v) { noise({ dur: 0.18, f: 2600, to: 900, vol: 0.25 * v, q: 0.8 }); for (var i = 0; i < 3; i++) tone({ f: rnd(1800, 3200), dur: 0.12, vol: 0.1 * v, at: 0.03 * i, type: 'triangle' }); },
    pick: function (v) { tone({ f: 520, to: 880, dur: 0.07, type: 'triangle', vol: 0.2 * v }); },
    rustle: function (v) { noise({ dur: 0.16, f: 3000, to: 1800, vol: 0.12 * v, q: 0.5 }); },
    twinkle: function (v) { [1568, 2093, 2637, 3136].forEach(function (f, i) { tone({ f: f, dur: 0.22, type: 'triangle', vol: 0.06 * v, at: i * 0.09 }); }); },
    loot: function (v) { [660, 880, 1320].forEach(function (f, i) { tone({ f: f, dur: 0.12, type: 'triangle', vol: 0.16 * v, at: i * 0.06 }); }); },
    chest: function (v) { tone({ f: 140, to: 220, dur: 0.18, type: 'sawtooth', vol: 0.12 * v, lp: 800 }); [784, 988, 1175, 1568].forEach(function (f, i) { tone({ f: f, dur: 0.16, type: 'triangle', vol: 0.15 * v, at: 0.16 + i * 0.07 }); }); },
    craft: function (v) { tone({ f: 900, to: 700, dur: 0.05, type: 'square', vol: 0.1 * v, lp: 2500 }); tone({ f: 1100, to: 800, dur: 0.05, type: 'square', vol: 0.1 * v, at: 0.1, lp: 2500 }); tone({ f: 1320, dur: 0.16, type: 'triangle', vol: 0.16 * v, at: 0.2 }); },
    anvil: function (v) { tone({ f: 2100, dur: 0.3, type: 'triangle', vol: 0.14 * v }); tone({ f: 3150, dur: 0.2, vol: 0.07 * v }); noise({ dur: 0.04, f: 4000, vol: 0.2 * v, q: 1 }); },
    equip: function (v) { noise({ dur: 0.08, f: 2400, vol: 0.14 * v, q: 1.5 }); tone({ f: 300, to: 420, dur: 0.08, type: 'triangle', vol: 0.14 * v, at: 0.03 }); },
    eat: function (v) { for (var i = 0; i < 3; i++) noise({ dur: 0.05, f: rnd(700, 1100), vol: 0.16 * v, at: i * 0.11, q: 1.5 }); },
    swing: function (v) { noise({ dur: 0.14, f: 700, to: 2600, vol: 0.14 * v, q: 1.2 }); },
    claw: function (v) { noise({ dur: 0.13, f: 1500, to: 4200, vol: 0.2 * v, q: 1.5 }); tone({ f: 90, to: 60, dur: 0.12, type: 'sawtooth', vol: 0.12 * v, lp: 500 }); },
    hit: function (v) { tone({ f: 170, to: 70, dur: 0.11, type: 'triangle', vol: 0.4 * v }); noise({ dur: 0.07, f: 1000, vol: 0.25 * v, q: 0.6 }); },
    hurt: function (v) { tone({ f: 300, to: 150, dur: 0.16, type: 'sawtooth', vol: 0.2 * v, lp: 1200 }); noise({ dur: 0.08, f: 500, vol: 0.2 * v, type: 'lowpass' }); },
    dodge: function (v) { noise({ dur: 0.2, f: 500, to: 1800, vol: 0.13 * v, q: 0.7 }); },
    poof: function (v) { noise({ dur: 0.22, f: 1400, to: 300, vol: 0.2 * v, q: 0.5 }); },
    cluck: function (v) { tone({ f: rnd(700, 900), to: 500, dur: 0.07, type: 'square', vol: 0.08 * v, lp: 2200 }); },
    growl: function (v) { tone({ f: rnd(75, 95), to: 60, dur: 0.45, type: 'sawtooth', vol: 0.22 * v, lp: 420, vib: 28 }); noise({ dur: 0.4, f: 260, vol: 0.1 * v, type: 'lowpass' }); },
    roar: function (v) { tone({ f: 150, to: 70, dur: 0.6, type: 'sawtooth', vol: 0.26 * v, lp: 700, vib: 22 }); noise({ dur: 0.5, f: 500, to: 250, vol: 0.16 * v, q: 0.5 }); },
    howl: function (v) {
      if (!ctx) return;
      var t = ctx.currentTime, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'sine'; f.type = 'lowpass'; f.frequency.value = 1300;
      [o, o2].forEach(function (x, i) {
        var m = i ? 2 : 1;
        x.frequency.setValueAtTime(200 * m, t); x.frequency.exponentialRampToValueAtTime(430 * m, t + 0.45);
        x.frequency.setValueAtTime(430 * m, t + 1.2); x.frequency.exponentialRampToValueAtTime(250 * m, t + 2.0);
      });
      var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = 7; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 2.2);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.35); g.gain.setValueAtTime(0.22 * v, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(master); o.start(t); o2.start(t); o.stop(t + 2.2); o2.stop(t + 2.2);
    },
    transform: function (v) { noise({ dur: 0.5, f: 200, to: 1800, vol: 0.2 * v, q: 0.6 }); tone({ f: 60, to: 180, dur: 0.45, type: 'sawtooth', vol: 0.2 * v, lp: 600 }); },
    night: function (v) { tone({ f: 110, dur: 1.8, type: 'sine', vol: 0.2 * v, a: 0.4 }); tone({ f: 164.8, dur: 1.8, type: 'sine', vol: 0.12 * v, a: 0.5 }); tone({ f: 155.5, dur: 1.6, vol: 0.1 * v, a: 0.6, at: 0.3 }); },
    day: function (v) { [523, 659, 784, 1047].forEach(function (f, i) { tone({ f: f, dur: 0.3, type: 'triangle', vol: 0.14 * v, at: i * 0.12 }); }); },
    bell: function (v) { for (var i = 0; i < 2; i++) { tone({ f: 392, dur: 1.2, type: 'sine', vol: 0.2 * v, at: i * 0.7 }); tone({ f: 784, dur: 0.8, vol: 0.08 * v, at: i * 0.7 }); tone({ f: 1180, dur: 0.5, vol: 0.05 * v, at: i * 0.7 }); } },
    vote: function (v) { tone({ f: 300, to: 220, dur: 0.07, type: 'square', vol: 0.09 * v, lp: 1500 }); },
    verdict: function (v) { tone({ f: 98, dur: 0.9, type: 'sawtooth', vol: 0.2 * v, lp: 500 }); noise({ dur: 0.12, f: 300, vol: 0.3 * v, type: 'lowpass' }); },
    death: function (v) { [392, 349, 311, 262].forEach(function (f, i) { tone({ f: f, dur: 0.4, type: 'triangle', vol: 0.16 * v, at: i * 0.22 }); }); },
    win: function (v) { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone({ f: f, dur: 0.35, type: 'triangle', vol: 0.16 * v, at: i * 0.13 }); }); },
    lose: function (v) { [330, 311, 262, 196].forEach(function (f, i) { tone({ f: f, dur: 0.5, type: 'sine', vol: 0.18 * v, at: i * 0.25 }); }); },
    travel: function (v) { noise({ dur: 0.6, f: 300, to: 2400, vol: 0.14 * v, q: 0.6, a: 0.2 }); },
    brume: function (v) { noise({ dur: 1.4, f: 200, to: 600, vol: 0.14 * v, q: 0.4, a: 0.5 }); tone({ f: 82, dur: 1.4, vol: 0.14 * v, a: 0.4 }); },
    vision: function (v) { [880, 1109, 1319, 1760].forEach(function (f, i) { tone({ f: f, dur: 0.5, vol: 0.1 * v, at: i * 0.09 }); }); },
    shot: function (v) { noise({ dur: 0.1, f: 2400, to: 500, vol: 0.2 * v, q: 0.8 }); tone({ f: 500, to: 1200, dur: 0.12, type: 'triangle', vol: 0.12 * v }); },
    fire: function (v) { noise({ dur: 0.03, f: rnd(1500, 3500), vol: 0.1 * v, q: 2 }); },
    sizzle: function (v) { noise({ dur: 0.3, f: 4500, vol: 0.1 * v, q: 0.8 }); },
    place: function (v) { tone({ f: 130, to: 90, dur: 0.12, type: 'triangle', vol: 0.3 * v }); noise({ dur: 0.1, f: 800, vol: 0.14 * v, q: 0.5 }); },
    burn: function (v) { noise({ dur: 0.18, f: 3000, to: 1200, vol: 0.12 * v, q: 0.7 }); },
    chirp: function (v) { var f = rnd(2200, 3600); for (var i = 0; i < (2 + Math.random() * 3 | 0); i++) tone({ f: f, to: f * rnd(1.1, 1.4), dur: 0.07, vol: 0.05 * v, at: i * 0.11 }); },
    cricket: function (v) { for (var i = 0; i < 4; i++) tone({ f: 4300, dur: 0.035, type: 'square', vol: 0.018 * v, at: i * 0.06, lp: 6000 }); },
    owl: function (v) { tone({ f: 330, to: 300, dur: 0.22, vol: 0.06 * v, a: 0.05 }); tone({ f: 300, to: 270, dur: 0.4, vol: 0.06 * v, at: 0.35, a: 0.05 }); }
  };
  // vol : 0..1 (atténuation par la distance) ; gap : délai mini entre deux lectures (s)
  S.play = function (name, vol, gap) {
    if (!ctx || S.muted || !DEF[name]) return;
    var now = ctx.currentTime;
    if (gap && lastPlay[name] && now - lastPlay[name] < gap) return;
    lastPlay[name] = now;
    try { DEF[name](vol === undefined ? 1 : vol); } catch (e) { }
  };
  S.at = function (name, dist, gap) { if (dist < 34) S.play(name, Math.max(0.05, 1 - dist / 34), gap); };

  // ---------- Ambiance continue ----------
  function startAmbient() {
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.0;
    src.connect(f); f.connect(g); g.connect(sfxBus); src.start();
    amb = { wind: g, windF: f, t: 0, next: 2, fireT: 0 };
  }
  // st : {night, biome, fire, brume, active}
  S.ambient = function (dt, st) {
    if (!ctx || !amb) return;
    var now = ctx.currentTime;
    var w = !st.active ? 0.02 : st.brume ? 0.11 : st.biome === 'neige' || st.biome === 'montagne' ? 0.085 : st.biome === 'desert' ? 0.06 : 0.04;
    w *= 1 + Math.sin(now * 0.35) * 0.35;
    amb.wind.gain.setTargetAtTime(w, now, 0.6);
    amb.windF.frequency.setTargetAtTime(st.brume ? 260 : 380 + Math.sin(now * 0.23) * 120, now, 0.8);
    music(st);
    if (!st.active || S.muted) return;
    amb.next -= dt;
    if (amb.next <= 0) {
      if (st.night) { amb.next = rnd(1.2, 4); Math.random() < 0.12 ? S.play('owl', 0.9) : S.play('cricket', rnd(0.5, 1)); }
      else if (st.biome === 'plaine' || st.biome === 'foret' || st.biome === 'lac') { amb.next = rnd(2.5, 7); S.play('chirp', rnd(0.4, 1)); }
      else amb.next = 3;
    }
    if (st.fire) { amb.fireT -= dt; if (amb.fireT <= 0) { amb.fireT = rnd(0.05, 0.35); S.play('fire', rnd(0.3, 1)); } }
  };
  // ---------- Musique (synthétisée, discrète) : jour, approche du Conseil, nuit ----------
  var NOTE = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
  var DAY_PENTA = [60, 62, 64, 67, 69, 72, 74, 76];                       // do majeur pentatonique
  var DAY_CHORDS = [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]];   // do, la m, fa, sol
  var NIGHT_SCALE = [62, 63, 65, 67, 69, 70, 72];                           // ré phrygien
  function startMusic() {
    mus = { bus: ctx.createGain(), g: {}, mode: '', next: 0, step: 0, mel: 3 };
    mus.bus.gain.value = S.vol.music; mus.bus.connect(master);
    ['day', 'tense', 'night'].forEach(function (k) { var g = ctx.createGain(); g.gain.value = 0; g.connect(mus.bus); mus.g[k] = g; });
    // nappes continues : la nuit, une quinte grave qui respire ; avant le Conseil, un bourdon tendu
    drone([NOTE(38), NOTE(45)], 'sine', 260, 0.05, mus.g.night, 0.07);
    drone([NOTE(33), NOTE(40), NOTE(46)], 'sawtooth', 170, 0.035, mus.g.tense, 0.18);
  }
  function drone(fs, type, lp, vol, dest, lfoHz) {
    var f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = lp; g.gain.value = vol; f.connect(g); g.connect(dest);
    l.frequency.value = lfoHz; lg.gain.value = vol * 0.6; l.connect(lg); lg.connect(g.gain); l.start();
    fs.forEach(function (fr) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = rnd(-6, 6); o.connect(f); o.start(); });
  }
  function musicStep(mode, at) {
    var st = mus.step++;
    if (mode === 'day') {
      if (st % 8 === 0) DAY_CHORDS[(st / 8) % 4].forEach(function (m) { tone({ f: NOTE(m), dur: 3.6, type: 'sine', vol: 0.045, a: 0.6, at: at, lp: 1400, dest: mus.g.day }); });
      if (Math.random() < 0.5) {
        mus.mel = Math.max(0, Math.min(DAY_PENTA.length - 1, mus.mel + (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.25 ? 2 : 1)));
        tone({ f: NOTE(DAY_PENTA[mus.mel]), dur: 0.55, type: 'triangle', vol: 0.05, a: 0.02, at: at, lp: 2600, dest: mus.g.day });
      }
      return 0.5;
    }
    if (mode === 'tense') {
      tone({ f: 62, to: 48, dur: 0.22, type: 'sine', vol: st % 2 ? 0.06 : 0.12, a: 0.005, at: at, dest: mus.g.tense });
      if (st % 8 === 4) tone({ f: NOTE(Math.random() < 0.5 ? 81 : 82), dur: 1.4, type: 'triangle', vol: 0.02, a: 0.3, at: at, lp: 2200, dest: mus.g.tense });
      return 0.42;
    }
    if (Math.random() < 0.2) tone({ f: NOTE(NIGHT_SCALE[Math.floor(Math.random() * NIGHT_SCALE.length)] - (Math.random() < 0.3 ? 12 : 0)), dur: 2.6, type: 'sine', vol: 0.04, a: 0.25, at: at, lp: 1200, dest: mus.g.night });
    return 0.6;
  }
  // st : {active, ph, soon} ; appelée avec l'ambiance
  function music(st) {
    if (!mus) return;
    var now = ctx.currentTime, mode = !st.active ? '' : st.ph === 'night' ? 'night' : st.ph === 'council' || st.soon ? 'tense' : 'day';
    if (mode !== mus.mode) {
      for (var k in mus.g) mus.g[k].gain.setTargetAtTime(k === mode ? 1 : 0, now, 1.2);
      mus.mode = mode; mus.next = Math.max(mus.next, now + 0.05);
    }
    if (!mode || S.muted || S.vol.music <= 0) { mus.next = now + 0.1; return; }
    while (mus.next < now + 0.3) { var at = mus.next - now; mus.next += musicStep(mode, Math.max(0, at)); }
  }

  // reprise du son après une mise en arrière-plan (iOS suspend ou interrompt le contexte audio)
  S.resume = function () { try { if (ctx && ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { }); } } catch (e) { } };
