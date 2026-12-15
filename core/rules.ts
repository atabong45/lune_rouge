// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import { LR } from './lr';
import './data';
import './effects';
import './world';
/* Lune Rouge — règles du jeu du loup-garou, bots, cycle jour/nuit, Conseil. Logique pure (testable sans navigateur). */
  var D = LR.D;
  var R = LR.Rules = {};

  var E = LR.Effects;
  // cadence des coups (secondes entre deux coups) ; les bonus et malus des loups sont des effets (effects.js)
  R.hitInterval = function (p) { return p.form === 'wolf' ? D.HIT_INTERVAL.wolf : D.HIT_INTERVAL.human; };
  R.WITNESS_P = 0.85; R.QUOTA_K = 0.5; R.VICTIM_SUS = 6; R.PANIC = 0.5; R.HUNTER_NOISE = 2;   // un villageois surpris par un loup se défend mal
  R.isNight = function (G) { return G.phase === 'night'; };
  // modificateurs issus des effets (mis en cache pour l'instant de jeu courant)
  R.mods = function (G, p) {
    var key = G.phase + '|' + p.form + '|' + (p.fxV || 0);
    if (p._mk !== key || p._mt !== G.time) { p._mk = key; p._mt = G.time; p._mods = E.mods(p, G.phase); }
    return p._mods;
  };
  R.dmgMult = function (G, p) { return R.mods(G, p).dmg; };
  R.speedMult = function (G, p) { return R.mods(G, p).speed; };
  R.enduMult = function (G, p) { return R.mods(G, p).endu; };
  R.effects = function (G, p) { return E.active(p, G.phase); };
  // ajoute un effet temporaire à un joueur (potions, rôles futurs...)
  R.addEffect = function (G, p, id, level, dur, src) { var f = E.add(p, id, level, dur, src); p.fxV = (p.fxV || 0) + 1; R.refresh(p, G); return f; };
  R.baseDmg = function (p) { return p.weapon < 0 ? D.FIST_DMG : D.SWORD_DMG[p.weapon]; };

  // ---------- Statistiques ----------
  LR.statsFromTiers = function (tiers) {
    var st = { hp: D.BASE_HP, def: 0, spd: 0, force: 0, luck: 0, vis: 0, endu: 100, fire: 0 }, all = true, first = tiers[0];
    for (var s = 0; s < 4; s++) {
      var t = tiers[s];
      if (t < 0) { all = false; continue; }
      var a = D.ARMOR_STATS[t];
      st.hp += a.hp * D.SLOT_W.hp[s]; st.def += a.def * D.SLOT_W.def[s]; st.spd += a.spd * D.SLOT_W.spd[s];
      st.force += a.force * D.SLOT_W.force[s]; st.luck += a.luck * D.SLOT_W.luck[s];
      if (s === 0) st.vis += 2 + t * 1.4;
      if (s === 2) st.endu += 6 * (t + 1);
      if (t === 3) st.fire += 0.25; else if (t === 2) st.fire += 0.1;
      if (t !== first) all = false;
    }
    if (all && first >= 0) { st.def += 0.03; st.hp += 2; }
    st.def = Math.min(st.def, 0.8); st.fire = Math.min(st.fire, 0.95);
    return st;
  };
  R.tiersOf = function (p) {
    if (p.equip) {
      var out = [];
      for (var i = 0; i < 4; i++) { var e = p.equip[i]; out.push(e && e.dur > 0 ? D.ITEMS[e.id].tier : -1); }
      return out;
    }
    return p.gear;
  };
  R.statsOf = function (p) {
    var t = R.tiersOf(p), key = t.join(',');
    if (p._sk !== key) { p._sk = key; p._st = LR.statsFromTiers(t); }
    return p._st;
  };
  R.refresh = function (p, G) {
    var st = R.statsOf(p), ratio = p.maxHp > 0 ? p.hp / p.maxHp : 1;
    p.maxHp = st.hp * E.mods(p, G ? G.phase : null).hp; p.hp = Math.min(p.maxHp, Math.max(1, ratio * p.maxHp));
  };
  R.dps = function (p, G) {
    var st = R.statsOf(p), m = G ? R.dmgMult(G, p) : 1;
    return R.baseDmg(p) * m / R.hitInterval(p) * (1 + st.force);
  };
  R.gearScore = function (p) { var t = R.tiersOf(p), s = 0; for (var i = 0; i < 4; i++) s += t[i] + 1; return s / 4; };

  // ---------- Création ----------
  R.newGame = function (opts) {
    var cfg = LR.makeCfg(opts.cfg);
    var seed = opts.seed || ((Math.random() * 1e9) | 0), n = Math.max(4, Math.min(cfg.maxPlayers, opts.n || 8));
    var world = LR.generateWorld(seed, n, cfg);
    var rng = LR.rng(seed ^ 0x9e3779b9);
    var roles = D.roleList(n, rng, cfg);
    if (opts.role && opts.role !== 'random') {
      var ix = roles.indexOf(opts.role), want = D.ROLES[opts.role];
      // rôle demandé absent de la composition : il remplace un rôle de son camp (de préférence un rôle simple)
      if (ix < 0 && want) {
        var plain = want.camp === 'loups' ? 'loup' : 'villageois';
        ix = roles.indexOf(plain);
        if (ix < 0) ix = roles.findIndex(function (r) { return D.ROLES[r] && D.ROLES[r].camp === want.camp; });
        if (ix >= 0) roles[ix] = opts.role;
      }
      if (ix > 0) { var tmp = roles[0]; roles[0] = roles[ix]; roles[ix] = tmp; }
    }
    var colorIdx = []; for (var c = 0; c < D.LOOK_COLORS.length; c++) colorIdx.push(c);
    rng.shuffle(colorIdx);
    // humans : liste des joueurs humains ({ name }) ; par défaut un seul (mode solo), aucun en simulation
    var humans = opts.humans || (opts.autoplay ? [] : [{ name: opts.name || 'Toi' }]), nh = Math.min(humans.length, n);
    var taken = {}; humans.forEach(function (h) { taken[String(h.name).toLowerCase()] = true; });
    var names = rng.shuffle(D.BOT_NAMES.slice()).filter(function (nm) { return !taken[nm.toLowerCase()]; });
    var players = [];
    for (var i = 0; i < n; i++) {
      var role = roles[i];
      players.push({
        id: i, name: i < nh ? humans[i].name : i === 0 && opts.name ? opts.name : names[i % names.length] + (i >= names.length ? ' ' + (1 + Math.floor(i / names.length)) : ''), color: colorIdx[i % colorIdx.length], hat: rng.int(0, D.HATS.length - 1),
        human: i < nh, inspected: false, role: role, camp: D.ROLES[role] ? D.ROLES[role].camp : 'village', alive: true,
        zone: 0, x: rng.range(-6, 6), z: rng.range(-6, 6), form: 'human', hp: D.BASE_HP, maxHp: D.BASE_HP, sawWolf: {}, sawAtk: {},
        gear: [-1, -1, -1, -1], weapon: -1, equip: null, sus: {}, knows: {}, claimed: false,
        transit: 0, dest: -1, hurtT: 0, iframes: 0, safeT: 0, fx: [], food: 2, foodT: rng.range(20, 50), eatCd: 0, assist: -1, gearT: rng.range(8, 30), moveT: rng.range(10, 40),
        ai: { target: -1, retarget: 0, stalk: 0, hopT: 0, rest: 0, hideT: rng.range(5, 25), bold: rng.chance(0.4) }
      });
    }
    var wolves = players.filter(function (p) { return p.camp === 'loups'; });
    wolves.forEach(function (w) { wolves.forEach(function (o) { if (o !== w) w.knows[o.id] = 'loup'; }); });
    if (!cfg.cycleLimit) cfg.cycleLimit = wolves.length + D.AUTO_DAYS;     // limite de jours automatique : nombre de loups + 4
    var G = {
      seed: seed, cfg: cfg, world: world, players: players, human: players[0], n: n, time: 0, phase: 'assembly', phaseT: cfg.assemblyLen, dayNum: 1, dayDeaths: [], dayMurders: 0, seenT: 0,
      fights: [], council: null, over: null, log: [], seq: 0, events: [], rng: rng, viewZone: nh ? 0 : -1, hooks: {},
      inspected: false, hunter: null, brumeNext: [], nightDeaths: [], speechQ: [], claims: {}, collect: !opts.headless,
      stats: { kills: 0, executed: 0 }
    };
    // zone : identifiant de zone pour un message local, absent pour un message global
    G.say = function (from, text, kind, zone) {
      kind = kind || 'chat';
      if (zone === undefined && from >= 0 && (kind === 'chat' || kind === 'claim') && !R.globalChat(G)) zone = G.players[from].zone;
      G.log.push({ id: ++G.seq, t: G.time, from: from, text: text, kind: kind, zone: zone === undefined || zone === null ? -1 : zone });
      if (G.log.length > 160) G.log.shift();
    };
    // message privé du système à un seul joueur
    G.tell = function (to, text, kind) { G.log.push({ id: ++G.seq, t: G.time, from: -1, text: text, kind: kind || 'sys', zone: -1, to: to }); if (G.log.length > 160) G.log.shift(); };
    // une zone « vue » est simulée en détail (positions réelles) ; les autres sont résolues de façon abstraite
    G.isViewed = function (zid) { return zid === G.viewZone; };
    G.say(-1, '🏡 Assemblée du village : faites connaissance avant de partir. Les portes s\'ouvrent dans ' + cfg.assemblyLen + ' secondes.', 'sys');
    players.forEach(function (p) { if (!p.human && rng() < 0.75) G.speechQ.push({ t: rng.range(2, Math.max(3, cfg.assemblyLen - 4)), id: p.id, fn: function () { G.say(p.id, rng.pick(HELLO)); } }); });
    return G;
  };
  var HELLO = ['Salut tout le monde !', 'Bonne chance à tous... enfin, aux honnêtes gens.', 'Je pars vers la forêt chercher du bois, qui vient ?', 'Restons groupés, c\'est plus sûr.',
    'Il paraît qu\'il y a du fer dans les montagnes.', 'Méfiez-vous de ceux qui partent seuls.', 'On se retrouve au Conseil ce soir.', 'Quelqu\'un sait fabriquer une pioche ?',
    'Je sens que la nuit va être longue...', 'Moi je reste près du village aujourd\'hui.', 'Premier arrivé au cuivre, premier servi !', 'Bonjour ! Je ne suis pas un loup, promis.'];
  // le tchat est global pendant l'assemblée et le Conseil, local à la zone le reste du temps
  R.globalChat = function (G) { return G.phase === 'assembly' || G.phase === 'council'; };
  R.hears = function (G, p, zone) { return zone < 0 || p.zone === zone; };
  function ev(G, e) { if (G.collect) { G.events.push(e); if (G.events.length > 300) G.events.shift(); } }
  R.ev = ev;

  // crochets des rôles ajoutés par core/roles.ts (registerRole)
  function roleHook(G, p, name, a, b) { var h = LR.RoleHooks && LR.RoleHooks[p.role]; if (h && h[name]) h[name](G, p, a, b); }
  function alive(G) { return G.players.filter(function (p) { return p.alive; }); }
  R.alive = alive;
  function maxHpOf(p) { return R.statsOf(p).hp; }
  function zoneName(G, id) { return G.world.zones[id].name; }
  function nameOf(G, id) { return G.players[id].name; }
  function addSus(p, id, v) { if (p.camp === 'loups') return; p.sus[id] = (p.sus[id] || 0) + v; }
  // observations transmises aux cerveaux des bots (core/ai) ; sans IA installée, rien ne se passe
  function perceive(G, id, pc) { if (G.hooks.aiPercept) G.hooks.aiPercept(id, pc); }
  function perceiveAll(G, list, pc, exceptId) {
    if (!G.hooks.aiPercept) return;
    for (var i = 0; i < list.length; i++) { var q = list[i]; if (q.alive && !q.human && q.id !== exceptId) G.hooks.aiPercept(q.id, pc); }
  }
  function zoneBots(G, zid) { return G.players.filter(function (p) { return p.alive && !p.human && p.zone === zid && p.transit <= 0; }); }
  function deathPc(G, d, night, day) { var v = G.players[d.id], rv = G.cfg.revealOnDeath === undefined ? 2 : G.cfg.revealOnDeath; return { kind: 'death', subj: v.id, zone: d.zone, camp: rv >= 1 ? v.camp : 'village', role: rv >= 2 ? v.role : '', night: night, day: day }; }

  // ---------- Pas de simulation ----------
  R.step = function (G, dt) {
    if (G.over) return;
    G.time += dt; G.phaseT -= dt;
    commonTick(G, dt);
    if (G.phase === 'assembly') {
      speechTick(G, dt);
      if (G.phaseT <= 0) { G.phase = 'day'; G.phaseT = Math.max(10, G.cfg.day1Len - G.cfg.assemblyLen - G.cfg.councilLen); G.say(-1, '☀️ Les portes du village sont ouvertes. Équipez-vous avant la nuit !', 'sys'); ev(G, { t: 'phase', phase: 'day' }); }
    } else if (G.phase === 'day') {
      dayTick(G, dt);
      if (G.phaseT <= 0) startCouncil(G);
    } else if (G.phase === 'council') {
      councilTick(G, dt);
    } else if (G.phase === 'night') {
      nightTick(G, dt);
      if (G.phaseT <= 0) startDay(G);
    }
    if (!G.over && G.phase !== 'assembly' && G.phase !== 'council') fightsTick(G, dt);     // le monde est en pause pendant le Conseil
    if (!G.over && G.hooks.ai) G.hooks.ai(G, dt);     // cerveaux des bots (core/ai), après les règles du pas
  };
  function speechTick(G, dt) {
    for (var i = G.speechQ.length - 1; i >= 0; i--) { G.speechQ[i].t -= dt; if (G.speechQ[i].t <= 0) { var q = G.speechQ.splice(i, 1)[0]; if (G.players[q.id] && G.players[q.id].alive) q.fn(); } }
  }

  function commonTick(G, dt) {
    var i, p;
    for (i = 0; i < G.players.length; i++) {
      p = G.players[i];
      if (!p.alive) continue;
      if (p.hurtT > 0) p.hurtT -= dt;
      if (p.iframes > 0) p.iframes -= dt;
      if (p.safeT > 0) p.safeT -= dt;
      if (p.eatCd > 0) p.eatCd -= dt;
      if (p.fx && p.fx.length && E.tick(p, dt)) { p.fxV = (p.fxV || 0) + 1; R.refresh(p, G); }
      var md = R.mods(G, p);
      if (md.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + md.regen * p.maxHp * dt);     // régénération : part des PV max par seconde
      if (!p.human) botEat(G, p, dt);
      if (p.transit > 0) {
        p.transit -= dt;
        if (p.transit <= 0) {
          var from = p.zone;
          p.zone = p.dest; p.dest = -1; p.x = G.rng.range(-8, 8); p.z = G.rng.range(-8, 8);
          if (G.hooks.arrive) G.hooks.arrive(p, from);
          arrived(G, p);
        }
      }
    }
    // quiconque croise un loup transformé connaît son identité
    G.seenT -= dt;
    if (G.seenT <= 0) {
      G.seenT = 1.5;
      for (i = 0; i < G.players.length; i++) {
        var w = G.players[i];
        if (!w.alive || w.form !== 'wolf' || w.transit > 0) continue;
        if (G.phase === 'night' && !G.isViewed(w.zone)) continue;     // de nuit, hors de vue du joueur : seuls les témoins de la transformation comptent
        for (var j = 0; j < G.players.length; j++) {
          var o = G.players[j];
          if (!o.alive || o.camp === 'loups' || o.zone !== w.zone || o.transit > 0 || o.sawWolf[w.id]) continue;
          if (G.isViewed(w.zone) && Math.hypot(o.x - w.x, o.z - w.z) > seenDist(G, w)) continue;
          if (!G.isViewed(w.zone) && !furtiveRoll(G, w, o)) continue;
          o.sawWolf[w.id] = true;
          if (o.human) { G.tell(o.id, '🐺 Tu reconnais ' + w.name + ' (' + D.LOOK_NAMES[w.color] + ') sous sa forme de loup !', 'alert'); ev(G, { t: 'witness', id: w.id, to: o.id }); }     // de jour comme de nuit (14 m la nuit, 30 m le jour)
          else { addSus(o, w.id, 7); perceive(G, o.id, { kind: 'wolfSeen', subj: w.id }); }
        }
      }
    }
    // chasseur
    if (G.hunter) {
      G.hunter.t -= dt;
      var h = G.players[G.hunter.id];
      if (!h.human || G.hunter.t <= 0) {
        if (!h.human && G.hunter.t > 12.5) { /* petit délai de mise en scène */ }
        else hunterAuto(G);
      }
    }
    if (LR.Pow) LR.Pow.tick(G, dt);     // rencontres et pouvoirs des rôles (core/powers.ts)
  }
  // portée à laquelle on reconnaît un loup transformé ; la Louve furtive ne se reconnaît que de tout près
  function seenDist(G, w) { return w.role === 'louve_furtive' ? D.ROLES.louve_furtive.params.seen : G.phase === 'night' ? 14 : 30; }
  // hors de la vue du joueur, chaque témoin n'a qu'une petite chance (tirée une fois par jour) de reconnaître la Louve furtive
  function furtiveRoll(G, w, o) {
    if (w.role !== 'louve_furtive') return true;
    var k = w.id + ':' + G.dayNum + G.phase; o.furRoll = o.furRoll || {};
    if (o.furRoll[k] === undefined) o.furRoll[k] = G.rng() < D.ROLES.louve_furtive.params.offViewChance;
    return o.furRoll[k];
  }

  // les bots trouvent de quoi manger en journée et se soignent quand ils sont blessés (réglable : cfg.foodHeal, cfg.botFood)
  function botEat(G, b, dt) {
    if (!G.cfg.botFood || G.phase === 'council') return;
    if (G.phase === 'day' && b.transit <= 0) { b.foodT -= dt; if (b.foodT <= 0) { b.foodT = G.rng.range(35, 60); if (b.food < 4) b.food++; } }
    if (b.food > 0 && b.eatCd <= 0 && b.hp < b.maxHp * 0.5 && b.form !== 'wolf') {
      b.food--; b.eatCd = 5; b.hp = Math.min(b.maxHp, b.hp + D.BOT_FOOD_HEAL * G.cfg.foodHeal);
      ev(G, { t: 'eat', id: b.id, zone: b.zone });
    }
  }
  R.foodHeal = function (G, it) { return it.heal * (G ? G.cfg.foodHeal : 1); };

  function arrived(G, p) {
    if (G.world.zones[p.zone].brume) evacuate(G, p);
  }
  function evacuate(G, p) {
    if (p.transit > 0) return;
    var nh = LR.nextHop(G.world, p.zone, 0, true);
    if (nh < 0) nh = 0;
    startTransit(G, p, nh === p.zone ? 0 : nh, G.rng.range(5, 10));
  }

  R.travel = function (G, p, dest, dur) { startTransit(G, p, dest, dur); };
  function startTransit(G, p, dest, dur) {
    if (G.hooks.leave) G.hooks.leave(p);
    if (G.hooks.aiPercept && dest !== p.zone && p.transit <= 0) perceiveAll(G, zoneBots(G, p.zone), { kind: 'left', subj: p.id, from: p.zone, to: dest }, p.id);
    p.transit = dur; p.dest = dest;
    // un combat en cours est interrompu
    G.fights = G.fights.filter(function (f) { return f.wolf !== p.id && f.target !== p.id; });
  }

  // ---------- Jour ----------
  function tierCap(G, zid) {
    var z = G.world.zones[zid], c = D.BIOMES[z.biome].cap;
    if (z.biome2) c = Math.max(c, D.BIOMES[z.biome2].cap);
    return c;
  }
  function upgradeBot(G, b) {
    var cap = tierCap(G, b.zone), s = G.rng.int(0, 4), z = G.world.zones[b.zone];
    if (b.weapon < 0 && (b.camp === 'loups' || G.rng() < 0.5)) s = 4;      // une épée d'abord (vital pour un loup)
    if (s < 4) {
      var nxt = b.gear[s] + 1;
      if (nxt <= cap) { b.gear[s] = nxt; R.refresh(b); }
      else if (nxt === 3 && (z.biome === 'volcan' || z.biome2 === 'volcan') && G.rng() < 0.2) { b.gear[s] = 3; R.refresh(b); }
    } else {
      var wc = D.WEAPON_FOR_TIER[Math.min(cap, 3)];
      if (b.weapon < wc) b.weapon++;
    }
  }
  function botMoveDay(G, b) {
    var z = G.world.zones[b.zone], opts = z.neighbors.filter(function (nb) { return !G.world.zones[nb].brume; });
    if (!opts.length) return;
    var avg = R.gearScore(b) - 1, best = -1, bc = -1;
    if (avg < 1.5) {
      opts.forEach(function (nb) { var c = tierCap(G, nb); if (c > bc) { bc = c; best = nb; } });
    }
    var dest = (best >= 0 && bc > tierCap(G, b.zone) && G.rng() < 0.6) ? best : G.rng.pick(opts);
    startTransit(G, b, dest, G.rng.range(6, 14));
  }
  function inFight(G, id) { for (var i = 0; i < G.fights.length; i++) if (G.fights[i].wolf === id || G.fights[i].target === id) return true; return false; }
  function attacks(G, id) { for (var i = 0; i < G.fights.length; i++) if (G.fights[i].wolf === id && !G.fights[i].manual) return G.fights[i]; return null; }
  function power(G, p) { return R.dps(p, G) * p.hp / (1 - Math.min(0.8, R.statsOf(p).def)); }
  R.power = power;
  R.inFight = inFight;
  // un joueur (bot) en attaque un autre, hors du cadre « loup transformé de nuit »
  R.startFight = function (G, a, t, noDef) { startFight(G, a, t, noDef); };
  function startFight(G, a, t, noDef) {
    if (attacks(G, a.id)) return;
    G.fights.push({ wolf: a.id, target: t.id, manual: false, any: true, noDef: !!noDef, ttl: 25, inRange: false });
    if (!t.human && !attacks(G, t.id)) {
      var rp = G.hooks.aiReply ? G.hooks.aiReply(t.id, a.id) : undefined;     // riposter ou fuir, et où (core/ai/survive/combat)
      if (rp !== undefined) {
        if (rp === -2) G.fights.push({ wolf: t.id, target: a.id, manual: false, any: true, noDef: true, ttl: 25, inRange: false });
        else if (rp >= 0 && !G.isViewed(t.zone)) startTransit(G, t, rp, G.rng.range(4, 8));
        else { t.ai.fleeFrom = a.id; t.ai.fleeT = 10; }
        return;
      }
      if (power(G, t) < power(G, a) * 0.55 && !t.ai.bold && G.rng() < 0.6) {       // trop faible : il s'enfuit
        var opts = G.world.zones[t.zone].neighbors.filter(function (nb) { return !G.world.zones[nb].brume; });
        if (opts.length && !G.isViewed(t.zone)) { startTransit(G, t, G.rng.pick(opts), G.rng.range(4, 8)); return; }
        t.ai.fleeFrom = a.id; t.ai.fleeT = 10;
      } else G.fights.push({ wolf: t.id, target: a.id, manual: false, any: true, noDef: true, ttl: 25, inRange: false });
    }
  }
  function dawnWolf(G, b, dt) {
    var wit = nonWolvesInZone(G, b.zone, b.id).length;
    if (!wit) { b.ai.revT = (b.ai.revT || 0) + dt; if (b.ai.revT >= 3) { b.ai.revT = 0; R.revert(G, b); } }
    else {
      b.ai.revT = 0; b.ai.fleeT = (b.ai.fleeT || 0) - dt;
      if (b.ai.fleeT <= 0) {
        b.ai.fleeT = 4;
        var opts = G.world.zones[b.zone].neighbors.filter(function (nb) { return !G.world.zones[nb].brume; });
        if (opts.length) startTransit(G, b, G.rng.pick(opts), G.rng.range(4, 7));
      }
    }
  }
  function dayBrawls(G) {
    var al = alive(G);
    al.forEach(function (b) {
      if (b.human || b.transit > 0 || attacks(G, b.id)) return;
      if (G.hooks.aiBrawl && G.hooks.aiBrawl(b.id)) return;     // l'IA pèse le rapport de force (core/ai/survive/combat)
      if (b.camp !== 'loups') {
        // justicier : il a vu un loup, il le croise de jour
        var k = null;
        al.forEach(function (o) { if (!k && o.id !== b.id && o.zone === b.zone && o.transit <= 0 && (b.sawWolf[o.id] || b.knows[o.id] === 'loup')) k = o; });
        if (!k) return;
        var allies = nonWolvesInZone(G, b.zone, b.id).filter(function (o) { return !o.human && (o.sawWolf[k.id] || o.sawAtk[k.id]); }).length;
        if ((k.form === 'wolf' || allies >= 1) && G.rng() < 0.22) {
          G.say(b.id, k.form === 'wolf' ? 'Le loup est affaibli, tous sur ' + k.name + ' !' : 'Je sais ce que tu es, ' + k.name + ' !', 'chat');
          startFight(G, b, k, true);
        }
      } else if (b.form !== 'wolf' && G.dayNum >= 2 && G.dayMurders < 1 && G.phaseT > 25 && G.rng() < 0.05) {
        // meurtre discret de jour : une seule victime isolée, sans témoin
        var c = nonWolvesInZone(G, b.zone, b.id);
        if (c.length === 1 && power(G, b) > power(G, c[0]) * 1.6) { G.dayMurders++; startFight(G, b, c[0], false); }
      }
    });
  }
  function dayTick(G, dt) {
    var i, b;
    speechTick(G, dt);
    for (i = 0; i < G.players.length; i++) {
      b = G.players[i];
      if (!b.alive || b.human || b.transit > 0) continue;
      if (b.ai.fleeT > 0 && b.form !== 'wolf') b.ai.fleeT -= dt;
      if (b.form === 'wolf') { dawnWolf(G, b, dt); continue; }
      var busy = inFight(G, b.id);
      if (!(G.hooks.aiDayBot && G.hooks.aiDayBot(b.id, dt, busy))) {     // l'IA mine, fabrique et rentre avant la nuit (core/ai/survive)
        b.gearT -= dt;
        if (b.gearT <= 0) { b.gearT = G.rng.range(26, 46); upgradeBot(G, b); }
        b.moveT -= dt;
        if (b.moveT <= 0 && !busy) { b.moveT = G.rng.range(30, 75); botMoveDay(G, b); }
      }
      if (b.hurtT <= 0 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.02 * R.mods(G, b).natRegen * dt);
    }
    G.brawlT = (G.brawlT === undefined ? 4 : G.brawlT) - dt;
    if (G.brawlT <= 0) { G.brawlT = 3; dayBrawls(G); }
    // bavardages (entendus seulement dans la zone de celui qui parle)
    G.speechT = (G.speechT === undefined ? G.rng.range(8, 18) : G.speechT) - dt;
    if (G.speechT <= 0) {
      G.speechT = G.rng.range(9, 18);
      var bots = alive(G).filter(function (p) { return !p.human && p.transit <= 0; });
      var hz = {}; G.players.forEach(function (p) { if (p.human && p.alive) hz[p.zone] = true; });
      var here = bots.filter(function (p) { return hz[p.zone]; });
      if (here.length && G.rng() < 0.6) botSpeak(G, G.rng.pick(here)); else if (bots.length) botSpeak(G, G.rng.pick(bots));
    }
  }

  var AMBIENT = ['Je n\'ai rien vu de suspect pour l\'instant.', 'Restons groupés ce soir.', 'Il faut s\'équiper avant la nuit !',
    'Quelqu\'un a trouvé du fer ?', 'Les loups sont parmi nous...', 'Gardez un œil sur vos voisins.', 'Je file vers les montagnes chercher du minerai.',
    'Qui a déjà une épée ?', 'Je n\'aime pas quand quelqu\'un part seul.', 'On se retrouve au village avant la nuit ?'];
  function botSpeak(G, b) {
    var glob = R.globalChat(G), al0 = alive(G), al = al0.filter(function (p) { return glob || p.zone === b.zone; });
    var others = al0.filter(function (p) { return p.id !== b.id; }), t, i;
    if (b.role === 'voyante' && !b.claimed && glob) {
      var wolf = null;
      for (i = 0; i < others.length; i++) if (b.knows[others[i].id] === 'loup') { wolf = others[i]; break; }
      if (wolf && G.hooks.aiSeerReveal && !G.hooks.aiSeerReveal(b.id, wolf.id)) wolf = null;     // l'IA garde sa vision pour plus tard
      if (wolf) {
        b.claimed = true; G.claims[b.id] = true;
        G.say(b.id, '🔮 Je suis la Voyante ! J\'ai vu que ' + wolf.name + ' est un loup-garou !', 'claim');
        al.forEach(function (v) { if (!v.human && v.camp !== 'loups' && v.id !== b.id && G.rng() < 0.7) addSus(v, wolf.id, 8); });
        perceiveAll(G, al, { kind: 'seerClaim', speaker: b.id, target: wolf.id, camp: 'loups' }, b.id);
        if (G.hooks.aiSeerClaimed) { G.hooks.aiSeerClaimed(b.id, wolf.id); return; }     // la meute répond (core/ai : contre-déclaration)
        var cc = false;
        al.forEach(function (w) {
          if (w.camp === 'loups' && !w.human && !cc && G.rng() < 0.6) {
            cc = true;
            G.speechQ.push({ t: G.rng.range(3, 10), id: w.id, fn: function () {
              G.say(w.id, 'Ne l\'écoutez pas, ' + b.name + ' ment ! Le loup, c\'est ' + b.name + ' !', 'chat');
              al.forEach(function (v) { if (!v.human && v.camp !== 'loups' && G.rng() < 0.3) addSus(v, b.id, 3); });
              perceiveAll(G, al, { kind: 'accuse', speaker: w.id, target: b.id, basis: 'saw' }, w.id);
            } });
          }
        });
        return;
      }
    }
    if (G.hooks.aiSpeak && G.hooks.aiSpeak(b.id)) return;     // l'IA parle (core/ai/social : accusations argumentées, alibis)
    if (b.camp === 'loups') {
      var vill = others.filter(function (p) { return p.camp !== 'loups'; });
      if (vill.length && G.rng() < (glob ? 0.55 : 0.25) && G.dayNum > 1) {
        var wa = G.hooks.aiAccuse ? G.hooks.aiAccuse(b.id) : undefined;     // l'IA détourne les soupçons (core/ai)
        t = wa && G.players[wa.target] && G.players[wa.target].alive ? G.players[wa.target] : G.rng.pick(vill);
        G.say(b.id, 'Je trouve ' + t.name + ' suspect(e)... ce ' + D.HAT_NAMES[t.hat] + ' me dit quelque chose.', 'chat');
        al.forEach(function (v) { if (!v.human && v.camp !== 'loups' && G.rng() < 0.35) addSus(v, t.id, 1.5); });
        perceiveAll(G, al, { kind: 'accuse', speaker: b.id, target: t.id, basis: 'vague' }, b.id);
      } else G.say(b.id, G.rng.pick(AMBIENT), 'chat');
      return;
    }
    var top = null, topV = 0, basis = '';
    var hk = G.hooks.aiAccuse ? G.hooks.aiAccuse(b.id) : undefined;     // l'IA choisit qui accuser d'après ses croyances
    if (hk !== undefined) { if (hk) { top = G.players[hk.target]; basis = hk.basis; topV = 9; } }
    else others.forEach(function (p) { var v = b.sus[p.id] || 0; if (v > topV) { topV = v; top = p; } });
    if (top && top.alive && topV >= 4) {
      if (!basis) basis = b.sawWolf[top.id] ? 'saw' : b.sawAtk[top.id] ? 'attack' : 'vague';
      G.say(b.id, basis === 'saw' ? 'J\'ai vu ' + top.name + ' sous sa forme de loup, j\'en suis sûr(e) !' : basis === 'attack' ? 'J\'ai vu ' + top.name + ' attaquer quelqu\'un !' : 'Je suis presque sûr(e) que ' + top.name + ' est un loup.', 'chat');
      al.forEach(function (v) { if (!v.human && v.camp !== 'loups' && v.id !== b.id && G.rng() < 0.5) addSus(v, top.id, b.sawWolf[top.id] ? 2.6 : 1.8); });
      perceiveAll(G, al, { kind: 'accuse', speaker: b.id, target: top.id, basis: basis }, b.id);
    } else G.say(b.id, G.rng.pick(AMBIENT), 'chat');
  }

  // ---------- Conseil du village ----------
  // ce que révèle une mort, selon le réglage revealOnDeath : 0 rien, 1 le camp, 2 le rôle (par défaut)
  function roleTxt(G, p) {
    var rv = G.cfg.revealOnDeath === undefined ? 2 : G.cfg.revealOnDeath, r = D.ROLES[p.role];
    if (rv <= 0) return '❔ rôle inconnu';
    if (rv === 1 || !r) return p.camp === 'loups' ? '🐺 loup-garou' : '🏡 villageois';
    return r.icon + ' ' + r.name + (p.camp === 'loups' && p.role !== 'loup' ? ' (loup-garou)' : '');
  }
  R.roleTxt = roleTxt;
  function startCouncil(G) {
    G.phase = 'council'; G.phaseT = G.cfg.councilLen; G.fights = [];
    var votes = {}, sched = {};
    alive(G).forEach(function (p) {
      if (p.human) return;
      var hi = Math.max(8, G.cfg.councilLen - 8), f = G.hooks.aiVoteAt ? G.hooks.aiVoteAt(p.id) : undefined;     // l'IA choisit quand voter
      sched[p.id] = G.rng.range(6, hi);
      if (f !== undefined) sched[p.id] = 6 + f * (hi - 6);
    });
    G.council = { votes: votes, sched: sched, resolved: false, result: null, endT: 0, bonus: null };
    if (LR.Pow) LR.Pow.councilStart(G, G.council);     // Crieur, Sentinelle
    G.say(-1, G.dayNum === 1 ? '⚖️ Premier Conseil : parlez, puis votez. Vous pouvez choisir « Personne ».' : '⚖️ Le Conseil du village est réuni. Votez pour désigner un suspect, ou « Personne ».', 'sys');
    if (G.dayDeaths.length) G.say(-1, '💀 Aujourd\'hui : ' + G.dayDeaths.map(function (d) { return nameOf(G, d.id) + ' (' + roleTxt(G, G.players[d.id]) + ') est mort à ' + zoneName(G, d.zone); }).join(' ; ') + '.', 'sys');
    G.dayDeaths.forEach(function (d) { perceiveAll(G, G.players, deathPc(G, d, false, G.dayNum)); });
    G.dayDeaths = [];
    alive(G).filter(function (p) { return !p.human; }).forEach(function (p) {
      if (G.rng() < 0.6) G.speechQ.push({ t: G.rng.range(2, 24), id: p.id, fn: function () { if (p.alive) botSpeak(G, p); } });
    });
    ev(G, { t: 'phase', phase: 'council' });
  }
  function botVote(G, b) {
    if (G.hooks.aiVote) { var hv = G.hooks.aiVote(b.id); if (hv !== undefined) return hv; }     // vote raisonné (core/ai)
    var cands = alive(G).filter(function (p) { return p.id !== b.id; }), pub = {}, k;
    for (k in G.council.votes) { var tv = G.council.votes[k]; if (tv >= 0) pub[tv] = (pub[tv] || 0) + 1; }
    var ws = [], total = 0, strong = 0;
    cands.forEach(function (c) {
      var w;
      if (b.camp === 'loups') {
        if (c.camp === 'loups') { ws.push(0); return; }
        w = 1 + (G.claims[c.id] ? 3 : 0) + (pub[c.id] || 0) * 0.6;
        strong = Math.max(strong, (pub[c.id] || 0) * 2);
      } else {
        w = 0.25 + Math.max(0, b.sus[c.id] || 0) * 0.9 + (pub[c.id] || 0) * 0.45;
        if (b.knows[c.id] === 'loup' || b.sawWolf[c.id]) w += 25;
        if (b.knows[c.id] === 'village') w = 0.02;
        strong = Math.max(strong, w - 0.25);
      }
      ws.push(w); total += w;
    });
    // sans vraie piste, on vote « personne » (presque toujours le premier soir)
    var none = strong >= 3.5 ? 0.04 : G.dayNum === 1 ? 0.88 : strong >= 1.5 ? 0.15 : 0.3;
    if (!cands.length || total <= 0 || G.rng() < none) return -1;
    var r = G.rng() * total;
    for (var i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) return cands[i].id; }
    return cands[cands.length - 1].id;
  }
  function castVote(G, voterId, targetId) {
    if (G.council.votes[voterId] !== undefined) return;
    G.council.votes[voterId] = targetId;
    G.say(voterId, targetId >= 0 ? '🗳️ vote contre ' + nameOf(G, targetId) : '🗳️ vote « personne »', 'vote');
    if (targetId >= 0) perceiveAll(G, G.players, { kind: 'vote', voter: voterId, target: targetId, day: G.dayNum }, voterId);
    ev(G, { t: 'vote', from: voterId, target: targetId });
  }
  R.humanVote = function (G, targetId, voter) {
    voter = voter || G.human;
    if (G.phase !== 'council' || !G.council || G.council.resolved || !voter.alive) return false;
    if (targetId !== -1 && (!G.players[targetId] || !G.players[targetId].alive || targetId === voter.id)) return false;
    if (G.council.votes[voter.id] !== undefined || voter.noVote) return false;
    castVote(G, voter.id, targetId); return true;
  };
  function councilTick(G, dt) {
    var c = G.council;
    speechTick(G, dt);
    if (c.resolved) {
      c.endT -= dt;
      if (c.endT <= 0 && !G.hunter) startNight(G);
      return;
    }
    var elapsed = G.cfg.councilLen - G.phaseT;
    alive(G).forEach(function (p) {
      if (p.human || p.noVote || c.votes[p.id] !== undefined) return;
      if (c.sched[p.id] === undefined) c.sched[p.id] = elapsed + G.rng.range(2, 8);
      if (elapsed >= c.sched[p.id]) castVote(G, p.id, botVote(G, p));
    });
    var allVoted = alive(G).every(function (p) { return p.noVote || c.votes[p.id] !== undefined; });
    if (allVoted || G.phaseT <= 0) resolveCouncil(G);
  }
  function resolveCouncil(G) {
    var c = G.council, counts = {}, k, none = 0;
    for (k in c.votes) { var t = c.votes[k]; if (t >= 0) counts[t] = (counts[t] || 0) + 1; else none++; }
    if (c.bonus) for (k in c.bonus) if (G.players[k].alive) counts[k] = (counts[k] || 0) + c.bonus[k];     // voix du Crieur
    var best = -1, bv = 0, second = 0;
    for (k in counts) {
      if (counts[k] > bv) { second = bv; bv = counts[k]; best = +k; } else if (counts[k] > second) second = counts[k];
    }
    c.resolved = true; c.endT = 5; c.counts = counts; c.none = none;
    if (best >= 0 && bv >= 2 && bv > second && bv > none) {
      c.result = best;
      var v = G.players[best];
      if (LR.Pow && LR.Pow.spare(G, v)) { c.result = -1; ev(G, { t: 'councilResult', id: -1 }); return; }     // le Simplet est épargné
      G.say(-1, '⚖️ Le village condamne ' + v.name + ' (' + bv + ' voix). C\'était : ' + roleTxt(G, v) + '.', 'sys');
      G.stats.executed++;
      perceiveAll(G, G.players, deathPc(G, { id: v.id, zone: v.zone }, false, G.dayNum), v.id);
      kill(G, v, null, 'vote');
    } else {
      c.result = -1;
      G.say(-1, none >= bv && none > 0 ? '⚖️ Le village décide de n\'exécuter personne ce soir.' : '⚖️ Pas de majorité : personne n\'est condamné.', 'sys');
    }
    ev(G, { t: 'councilResult', id: c.result });
  }

  // ---------- Nuit ----------
  function zonesToConsume(G, nextDay) {
    if (nextDay < 4) return [];
    var keep = Math.max(0, G.world.maxDist - (nextDay - 3));
    return G.world.zones.filter(function (z) { return z.dist > keep && !z.brume; }).map(function (z) { return z.id; });
  }
  function startNight(G) {
    G.phase = 'night'; G.phaseT = G.cfg.nightLen;
    G.players.forEach(function (p) { p.safeT = 3; });      // trois secondes de répit à la sortie du Conseil
    G.inspected = false; G.players.forEach(function (p) { p.inspected = false; }); G.nightDeaths = []; G.council = null;
    G.nightQuota = Math.max(1, Math.ceil(alive(G).filter(function (p) { return p.camp === 'loups'; }).length * R.QUOTA_K)); G.nightKills = 0;
    G.fights = []; G.dayMurders = 0;
    G.players.forEach(function (p) { p.assist = -1; if (p.ai) { p.ai.fleeT = 0; p.ai.fleeFrom = -1; } });
    G.brumeNext = zonesToConsume(G, G.dayNum + 1);
    G.say(-1, '🌙 La nuit tombe... les loups-garous rôdent.', 'sys');
    if (G.brumeNext.length) {
      G.say(-1, '🌫️ La Brume avancera à l\'aube : ' + G.brumeNext.map(function (z) { return zoneName(G, z); }).join(', ') + '.', 'sys');
    }
    alive(G).forEach(function (p) {
      roleHook(G, p, 'nightStart');
      if (p.camp === 'loups' && !p.human) { p.ai.target = -1; p.ai.retarget = 0; p.ai.stalk = 0; p.ai.rest = 0; p.ai.hopT = G.rng.range(1, 6); }
      if (p.camp !== 'loups') p.ai.hideT = G.rng.range(3, 20);
    });
    // les loups-garous se concertent
    if (LR.Pow) LR.Pow.nightStart(G);     // Voyante, Loup Devin, Guérisseuse (bots)
    var wolves = alive(G).filter(function (p) { return p.camp === 'loups'; });
    if (wolves.length > 1 && wolves.some(function (w) { return w.human; })) G.say(-1, '🐺 La meute est éveillée. Appuie sur « Se transformer » pour chasser.', 'meute');
    ev(G, { t: 'phase', phase: 'night' });
  }
  // vision de la Voyante : voir core/powers.ts (rencontre du jour, 60 / 30 / 10 %)
  R.inspect = function (G, targetId, seer) { return LR.Pow.inspect(G, seer || G.human, targetId); };

  function nonWolvesInZone(G, zid, exceptId) {
    return G.players.filter(function (p) { return p.alive && p.zone === zid && p.transit <= 0 && p.camp !== 'loups' && p.id !== exceptId; });
  }
  function pickTarget(G, b) {
    var cands = alive(G).filter(function (p) { return p.camp !== 'loups' && p.transit <= 0; });
    if (!cands.length) return -1;
    var ws = [], tot = 0;
    cands.forEach(function (p) {
      var w = 1;
      if (G.claims[p.id]) w += 4;
      if (p.marked) w += 1.5;
      var d = G.world.zones[b.zone].dist; // proximité
      if (p.zone === b.zone) w += 2.5; else if (G.world.zones[b.zone].neighbors.indexOf(p.zone) >= 0) w += 1;
      var wit = nonWolvesInZone(G, p.zone, p.id).length;
      w /= (1 + wit * 1.3);
      w /= (1 + R.gearScore(p) * 0.35);
      if (G.world.zones[p.zone].brume) w *= 0.1;
      ws.push(w); tot += w;
    });
    var r = G.rng() * tot;
    for (var i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) return cands[i].id; }
    return cands[0].id;
  }
  R.transform = function (G, w) {
    if (w.form === 'wolf' || !w.alive || w.camp !== 'loups' || G.phase !== 'night') return false;
    w.form = 'wolf';
    var wit = nonWolvesInZone(G, w.zone, w.id);
    wit.forEach(function (o) {
      var furt = w.role === 'louve_furtive';
      if (o.human) {
        if (G.isViewed(w.zone) && Math.hypot(o.x - w.x, o.z - w.z) > (furt ? seenDist(G, w) : 30)) return;
        o.sawWolf[w.id] = true;
        G.tell(o.id, '🐺 ' + w.name + ' (' + D.LOOK_NAMES[w.color] + ', ' + D.HAT_NAMES[w.hat] + ') vient de se transformer en loup !', 'alert');
        ev(G, { t: 'witness', id: w.id, to: o.id });
      } else if (furt ? (G.isViewed(w.zone) ? Math.hypot(o.x - w.x, o.z - w.z) <= seenDist(G, w) : furtiveRoll(G, w, o)) : G.rng() < R.WITNESS_P) { addSus(o, w.id, 6); o.sawWolf[w.id] = true; perceive(G, o.id, { kind: 'wolfSeen', subj: w.id }); }
    });
    ev(G, { t: 'transform', id: w.id, zone: w.zone });
    return true;
  };
  function hasFightAsWolf(G, w) { for (var i = 0; i < G.fights.length; i++) if (G.fights[i].wolf === w.id && !G.fights[i].manual) return true; return false; }
  function nightTick(G, dt) {
    var i, b, t;
    speechTick(G, dt);
    for (i = 0; i < G.players.length; i++) {
      b = G.players[i];
      if (!b.alive || b.human || b.transit > 0) continue;
      if (b.camp === 'loups') wolfAI(G, b, dt); else villagerNightAI(G, b, dt);
    }
    // les bots récupèrent hors combat
    G.players.forEach(function (p) { if (p.alive && !p.human && p.form !== 'wolf' && p.hurtT <= 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.01 * dt); });
  }
  function villagerNightAI(G, b, dt) {
    if (G.hooks.aiNightBot && G.hooks.aiNightBot(b.id, dt)) return;     // regroupement réfléchi (core/ai/survive)
    var mv = G.hooks.aiNightMove ? G.hooks.aiNightMove(b.id) : undefined;     // réaction à un cri de mort entendu (core/ai, avantage A6)
    if (mv !== undefined && mv >= 0 && mv !== b.zone) {
      var nh0 = LR.nextHop(G.world, b.zone, mv, true);
      if (nh0 >= 0 && nh0 !== b.zone) { startTransit(G, b, nh0, G.rng.range(6, 12)); b.ai.hideT = G.rng.range(20, 45); return; }
    }
    b.ai.hideT -= dt;
    if (b.ai.hideT > 0) return;
    b.ai.hideT = G.rng.range(20, 45);
    if (b.zone !== 0 && G.rng() < 0.5) {
      var nh = LR.nextHop(G.world, b.zone, 0, true);
      if (nh >= 0 && nh !== b.zone) startTransit(G, b, nh, G.rng.range(6, 12));
    }
  }
  function wolfAI(G, b, dt) {
    var ai = b.ai, mh = maxHpOf(b);
    if (G.nightKills >= G.nightQuota) {
      // la meute est rassasiée : elle se terre jusqu'à l'aube
      if (b.form === 'wolf') { b.form = 'human'; G.fights = G.fights.filter(function (f) { return f.wolf !== b.id; }); }
      ai.rest = 999;
    }
    if (ai.rest > 0) {
      ai.rest -= dt; b.hp = Math.min(mh, b.hp + mh * 0.05 * dt);
      if (ai.rest <= 0 && G.nightKills < G.nightQuota) b.form = 'wolf';
      return;
    }
    ai.retarget -= dt;
    var t = G.players[ai.target];
    if ((t && (!t.alive || t.camp === 'loups')) || ai.retarget <= 0 || (!t && !(ai.huntZone >= 0))) {
      var hz = G.hooks.aiWolfTarget ? G.hooks.aiWolfTarget(b.id) : undefined;     // l'IA choisit sa proie (zone, flair A3)
      if (hz !== undefined) { ai.target = hz.id; ai.huntZone = hz.zone; ai.retarget = hz.id >= 0 ? G.rng.range(9, 18) : G.rng.range(2, 4); }
      else { ai.target = pickTarget(G, b); ai.huntZone = -1; ai.retarget = G.rng.range(9, 18); }
      t = G.players[ai.target];
      ai.stalk = 0;
    }
    if (!t) { if (ai.huntZone >= 0 && ai.huntZone !== b.zone) hopToward(G, b, dt, ai.huntZone); return; }
    if (b.form === 'wolf' && b.hp < 0.3 * mh && !hasFightAsWolf(G, b)) {
      // se replie pour se soigner
      b.form = 'human'; ai.rest = G.rng.range(12, 20);
      var opts = G.world.zones[b.zone].neighbors.filter(function (nb) { return !G.world.zones[nb].brume; });
      if (opts.length) startTransit(G, b, G.rng.pick(opts), G.rng.range(5, 9));
      return;
    }
    if (b.zone === t.zone && t.transit <= 0) {
      var wit = nonWolvesInZone(G, b.zone, t.id).length;
      if (b.form !== 'wolf') {
        ai.stalk += dt;
        var mt = G.hooks.aiMayTransform ? G.hooks.aiMayTransform(b.id, wit, ai.stalk) : undefined;     // l'IA évite les témoins
        if (mt !== undefined ? mt : (wit === 0 || (ai.bold && wit <= 1) || ai.stalk > 14)) R.transform(G, b);
        else if (ai.stalk > 9 && wit > 0) { ai.retarget = 0; }
      }
      if (b.form === 'wolf' && !hasFightAsWolf(G, b)) G.fights.push({ wolf: b.id, target: t.id, manual: false, inRange: false });
    } else hopToward(G, b, dt, t.zone);
  }
  function hopToward(G, b, dt, zone) {
    var ai = b.ai;
    ai.hopT -= dt;
    if (ai.hopT <= 0) {
      var nh = LR.nextHop(G.world, b.zone, zone, true);
      if (nh >= 0 && nh !== b.zone) { startTransit(G, b, nh, G.rng.range(5, 10)); ai.stalk = 0; }
      ai.hopT = 1;
    }
  }

  // ---------- Combat ----------
  function near(G, a, b) {
    if (a.zone !== b.zone) return false;
    if (!G.isViewed(a.zone)) return true;
    return Math.hypot(a.x - b.x, a.z - b.z) < 2.8;
  }
  R.near = near;
  function fightsTick(G, dt) {
    var i, f, w, t, done = {};
    strikesTick(G, dt);
    for (i = G.fights.length - 1; i >= 0; i--) {
      f = G.fights[i]; w = G.players[f.wolf]; t = G.players[f.target];
      if (f.manual) { f.idle = (f.idle || 0) + dt; if (f.idle > 6) { G.fights.splice(i, 1); continue; } }
      if (f.any && !f.manual) { f.ttl -= dt; if (f.ttl <= 0) { G.fights.splice(i, 1); continue; } }
      if (!w.alive || !t.alive || w.zone !== t.zone || w.transit > 0 || t.transit > 0 || (!f.any && w.form !== 'wolf')) { G.fights.splice(i, 1); continue; }
    }
    for (i = 0; i < G.fights.length; i++) {
      f = G.fights[i]; w = G.players[f.wolf]; t = G.players[f.target];
      f.inRange = near(G, w, t);
      if (f.inRange && f.any) f.ttl = 25;
      if (!f.manual && f.inRange && !w.human) botStrike(G, w, t, 1, done);
      if (!w.alive || !t.alive || f.noDef) continue;
      // défenseurs : la cible (bot) + ceux qui ont vu l'agression
      var defenders = [];
      if (!t.human && near(G, t, w) && !(t.ai.fleeT > 0 && t.ai.fleeFrom === w.id)) defenders.push(t);
      for (var k = 0; k < G.players.length && defenders.length < 5; k++) {
        var a = G.players[k];
        if (!a.alive || a.human || a.camp === 'loups' || a.id === t.id || a.id === w.id || a.transit > 0 || a.zone !== w.zone) continue;
        if (a.assist >= 0 && a.assist !== w.id) continue;
        if (w.form !== 'wolf' && (!a.sawAtk[w.id] || t.form === 'wolf' || a.sawWolf[t.id])) continue;
        f.join = f.join || {};
        if (f.join[a.id] === undefined) f.join[a.id] = G.hooks.aiJoin ? !!G.hooks.aiJoin(a.id, w.id, t.id) : G.rng() < (a.ai.bold ? 0.7 : 0.2);     // l'IA pèse confiance et rapport de force     // tout le monde n'a pas le courage d'intervenir
        if (!f.join[a.id]) continue;
        if (!near(G, a, w)) { if (w.form === 'wolf' || a.sawAtk[w.id]) a.assist = w.id; continue; }
        a.assist = w.id; defenders.push(a);
      }
      defenders.forEach(function (d) { botStrike(G, d, w, d === t ? (w.form === 'wolf' && !d.ai.bold ? R.PANIC : 1) : 0.8, done); });
    }
  }
  // Les bots frappent par coups séparés, comme les humains : une préparation visible (R.WIND s), puis le coup,
  // puis une pause jusqu'au coup suivant. Mêmes dégâts par seconde qu'avant (dps × intervalle par coup),
  // mais le coup se lit et s'esquive (roulade, ou s'éloigner pendant la préparation).
  R.WIND = 0.3; R.STRIKE_RANGE = 3.3;
  function botStrike(G, a, t, mult, done) {
    if (done[a.id]) return; done[a.id] = 1;
    var s = a.bh || (a.bh = { cd: G.rng() * 0.25, wind: -1, tgt: -1, m: 1 });
    if (s.wind >= 0 || s.cd > 0) return;
    s.wind = R.WIND + Math.min(0, s.cd); s.tgt = t.id; s.m = mult;          // report du temps en trop : même cadence quel que soit le pas de simulation
    ev(G, { t: 'swing', id: a.id, zone: a.zone, tel: R.WIND, tgt: t.id });
  }
  function strikesTick(G, dt) {
    for (var i = 0; i < G.players.length; i++) {
      var a = G.players[i], s = a.bh; if (!s) continue;
      if (s.cd > 0) s.cd -= dt;
      if (s.wind < 0) continue;
      s.wind -= dt; if (s.wind > 0) continue;
      s.cd = Math.max(0.05, R.hitInterval(a) - R.WIND + s.wind); s.wind = -1;
      var t = G.players[s.tgt];
      if (!a.alive || !t || !t.alive || t.zone !== a.zone || t.transit > 0 || a.transit > 0) continue;
      if (G.isViewed(a.zone) && Math.hypot(a.x - t.x, a.z - t.z) > R.STRIKE_RANGE) continue;          // la cible s'est écartée : coup dans le vide
      if (t.human && t.iframes > 0) continue;                                     // roulade
      R.damage(G, a, t, R.dps(a, G) * R.hitInterval(a) * s.m * (0.85 + G.rng() * 0.3));
    }
  }
  // témoins d'une agression entre joueurs
  function markAttack(G, att, vic) {
    if (G.time - (att.atkMark || -9) < 1.5) return;
    att.atkMark = G.time;
    // celui qui riposte ou vient défendre une victime n'est pas un agresseur
    var justified = vic.form === 'wolf' || G.fights.some(function (f) { return f.wolf === vic.id && (f.manual || f.any) && G.players[f.target].form !== 'wolf' && !f.noDef; }), first = true;
    if (!vic.human && vic.camp !== 'loups' && !justified) { vic.sawAtk[att.id] = true; addSus(vic, att.id, att.form === 'wolf' ? R.VICTIM_SUS : 4); perceive(G, vic.id, { kind: 'attack', att: att.id, vic: vic.id, unprovoked: true, wolf: att.form === 'wolf' }); }
    nonWolvesInZone(G, vic.zone, vic.id).forEach(function (o) {
      if (o.id === att.id || o.human) return;
      if (G.isViewed(vic.zone) && Math.hypot(o.x - vic.x, o.z - vic.z) > 24) return;
      if (justified || o.sawWolf[vic.id] || o.sawAtk[vic.id]) return;
      // hors de la vue du joueur, chaque témoin potentiel ne remarque la scène qu'une fois sur deux environ
      if (!G.isViewed(vic.zone)) { var wk = att.id + ':' + G.dayNum + G.phase; o.witRoll = o.witRoll || {}; if (o.witRoll[wk] === undefined) o.witRoll[wk] = G.rng() < R.WITNESS_P * 0.6; if (!o.witRoll[wk]) return; }
      if (!o.sawAtk[att.id]) {
        o.sawAtk[att.id] = true; addSus(o, att.id, att.form === 'wolf' ? 6 : 4);
        perceive(G, o.id, { kind: 'attack', att: att.id, vic: vic.id, unprovoked: true, wolf: att.form === 'wolf' });
        if (first && att.form !== 'wolf') { first = false; G.say(o.id, '😱 ' + att.name + ' attaque ' + vic.name + ' !', 'chat'); }
      }
    });
  }
  // src === 'env' : dégât du terrain (Brume, chaleur, lave), sans coup porté
  R.damage = function (G, attacker, victim, raw, src) {
    if (!victim.alive || G.over || G.phase === 'assembly' || G.phase === 'council' || victim.safeT > 0) return;
    var st = R.statsOf(victim), dmg = raw * (1 - st.def) * R.mods(G, victim).taken;
    victim.hp -= dmg; victim.hurtT = 6;
    ev(G, { t: 'hurt', id: victim.id, amt: dmg, from: attacker ? attacker.id : -1, zone: victim.zone, to: victim.human ? victim.id : undefined, env: src === 'env' ? 1 : undefined });
    if (attacker && attacker !== victim) markAttack(G, attacker, victim);
    if (attacker && attacker.human && victim.camp === 'loups' && !victim.human && victim.form === 'wolf') { victim.ai.target = attacker.id; victim.ai.retarget = 10; }
    if (attacker && attacker.human) {
      var ex = null;
      for (var i = 0; i < G.fights.length; i++) if (G.fights[i].wolf === attacker.id && G.fights[i].target === victim.id) { ex = G.fights[i]; break; }
      if (ex) ex.idle = 0;
      else {
        G.fights.push({ wolf: attacker.id, target: victim.id, manual: true, any: true, inRange: true, idle: 0 });
        // la victime (bot) trop faible prend la fuite au lieu de riposter
        if (!victim.human && victim.form !== 'wolf' && attacker.form !== 'wolf') {
          var rq = G.hooks.aiReply ? G.hooks.aiReply(victim.id, attacker.id) : undefined;
          if (rq !== undefined ? rq !== -2 : power(G, victim) < power(G, attacker) * 0.55 && !victim.ai.bold) { victim.ai.fleeFrom = attacker.id; victim.ai.fleeT = 10; }
        }
      }
    }
    // « night » = victime des loups pendant la nuit ; un loup tué la nuit (ou une mort sans tueur) n'en est pas une
    if (victim.hp <= 0) kill(G, victim, attacker, G.phase === 'night' && attacker && attacker.camp === 'loups' && victim.camp !== 'loups' ? 'night' : attacker ? 'murder' : 'other');
  };

  function kill(G, victim, killer, cause) {
    if (!victim.alive) return;
    if (LR.Pow && LR.Pow.save(G, victim, killer, cause)) return;     // seconde vie du Doyen
    victim.alive = false; victim.hp = 0; victim.form = 'human';
    G.fights = G.fights.filter(function (f) { return f.wolf !== victim.id && f.target !== victim.id; });
    G.players.forEach(function (p) { if (p.assist === victim.id) p.assist = -1; });
    if (cause === 'night') { G.nightDeaths.push({ id: victim.id, zone: victim.zone }); G.stats.kills++; G.nightKills = (G.nightKills || 0) + 1; if (G.hooks.aiCry) G.hooks.aiCry(victim.zone); }
    else if (cause === 'murder' || cause === 'other') {
      G.dayDeaths.push({ id: victim.id, zone: victim.zone }); if (cause === 'murder' && killer && killer.camp === 'loups' && victim.camp !== 'loups') G.stats.kills++;
      G.say(-1, '💀 ' + victim.name + ' vient de mourir ici' + (killer && cause === 'murder' ? ', tué par ' + killer.name : '') + '. C\'était : ' + roleTxt(G, victim) + '.', 'sys', victim.zone);
      if (killer && cause === 'murder') nonWolvesInZone(G, victim.zone, victim.id).forEach(function (o) { if (!o.human && o.id !== killer.id && !o.sawWolf[victim.id] && victim.camp !== 'loups') addSus(o, killer.id, 5); });
      if (G.hooks.aiPercept) {
        var zb = zoneBots(G, victim.zone);
        if (killer && cause === 'murder') perceiveAll(G, zb, { kind: 'murder', killer: killer.id, vic: victim.id }, killer.id);
        perceiveAll(G, zb, deathPc(G, { id: victim.id, zone: victim.zone }, false, G.dayNum));
      }
    }
    roleHook(G, victim, 'death', killer, cause);
    if (LR.Pow) LR.Pow.death(G, victim, killer, cause);
    ev(G, { t: 'death', id: victim.id, cause: cause, zone: victim.zone, x: victim.x, z: victim.z, by: killer ? killer.id : -1 });
    if (victim.human) G.tell(victim.id, '💀 Tu es mort. Tu deviens spectateur.', 'sys');
    if (victim.role === 'chasseur' && cause !== 'hunter') {
      G.hunter = { id: victim.id, t: 30 };     // un humain a 30 s pour lire le tchat et choisir ; un bot tire vite (voir plus bas)
      if (victim.human) G.tell(victim.id, '🏹 Chasseur : désigne ton dernier tir !', 'sys');
      else G.hunter.t = 14;
    }
    checkOver(G);
  }
  R.kill = kill;
  function hunterAuto(G) {
    var h = G.players[G.hunter.id], al = alive(G).filter(function (p) { return p.id !== h.id; });
    if (!al.length) { G.hunter = null; return; }
    var pick;
    var hh = !h.human && G.hooks.aiHunterPick ? G.hooks.aiHunterPick(h.id) : undefined;     // tir raisonné (core/ai)
    if (h.human) pick = G.rng.pick(al);
    else if (hh !== undefined && G.players[hh] && G.players[hh].alive && hh !== h.id) pick = G.players[hh];
    else {
      var bestV = -1;
      al.forEach(function (p) { var v = (h.sus[p.id] || 0) + (h.knows[p.id] === 'loup' ? 20 : 0) + G.rng() * R.HUNTER_NOISE - (h.knows[p.id] === 'village' ? 50 : 0); if (v > bestV) { bestV = v; pick = p; } });
    }
    R.hunterShoot(G, pick.id);
  }
  // dernier tir du Chasseur : 60 % mortel, 30 % blesse gravement, 10 % raté (core/powers.ts)
  R.hunterShoot = function (G, targetId) {
    if (!G.hunter) return;
    var h = G.players[G.hunter.id], t = G.players[targetId];
    G.hunter = null;
    if (!t || !t.alive) return;
    var res = LR.Pow.hunterShot(G, h, t);
    if (res === 'miss') { G.say(-1, '🏹 ' + h.name + ' tire un dernier trait sur ' + t.name + '... et le rate.', 'sys'); return; }
    if (res === 'hurt') { G.say(-1, '🏹 ' + h.name + ' tire un dernier trait et blesse gravement ' + t.name + '.', 'sys'); return; }
    G.say(-1, '🏹 ' + h.name + ' tire un dernier trait et emporte ' + t.name + ' (' + roleTxt(G, t) + ').', 'sys');
    perceiveAll(G, G.players, deathPc(G, { id: t.id, zone: t.zone }, G.phase === 'night', G.dayNum), t.id);
    kill(G, t, h, 'hunter');
  };

  function checkOver(G) {
    if (G.over) return;
    var wolves = alive(G).filter(function (p) { return p.camp === 'loups'; }).length;
    var vill = alive(G).filter(function (p) { return p.camp !== 'loups'; }).length;
    if (wolves === 0) G.over = { winner: 'village', reason: 'Tous les loups-garous ont été éliminés.' };
    else if (vill === 0) G.over = { winner: 'loups', reason: 'Plus aucun villageois en vie.' };
    if (G.over) { G.say(-1, G.over.winner === 'village' ? '🏡 Le village a gagné !' : '🐺 Les loups-garous ont gagné !', 'sys'); ev(G, { t: 'over' }); }
  }

  // ---------- Aube ----------
  function startDay(G) {
    G.dayNum++;
    var died = G.nightDeaths.slice();
    G.fights = [];
    alive(G).forEach(function (p) {
      roleHook(G, p, 'dayStart');
      p.assist = -1;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
      if (p.camp === 'loups' && !p.human) { p.ai.rest = 0; p.ai.revT = 0; p.ai.fleeT = G.rng.range(0.5, 2.5); }
    });
    if (G.dayNum > G.cfg.cycleLimit) {
      G.over = { winner: 'loups', reason: 'Le village n\'a pas démasqué les loups à temps.' };
      G.say(-1, '🐺 Les loups-garous ont gagné : le village n\'a pas su les démasquer.', 'sys'); ev(G, { t: 'over' });
      return;
    }
    if (LR.Pow) LR.Pow.dayStart(G);     // fin des malédictions, décompte de la Sentinelle, nouvelles rencontres
    G.phase = 'day'; G.phaseT = Math.max(10, G.cfg.dayLen - G.cfg.councilLen); G.speechT = G.rng.range(6, 14);
    G.say(-1, '☀️ Jour ' + G.dayNum + ' — le soleil se lève.', 'sys');
    if (died.length) {
      G.say(-1, '💀 Cette nuit : ' + died.map(function (d) { return nameOf(G, d.id) + ' (' + roleTxt(G, G.players[d.id]) + ', ' + zoneName(G, d.zone) + ')'; }).join(', ') + (died.length > 1 ? ' n\'ont pas survécu.' : ' n\'a pas survécu.'), 'sys');
    } else G.say(-1, '🌅 Personne n\'est mort cette nuit.', 'sys');
    died.forEach(function (d) { perceiveAll(G, G.players, deathPc(G, d, true, G.dayNum - 1)); });
    // la Brume avance
    if (G.brumeNext.length) {
      G.brumeNext.forEach(function (zid) { G.world.zones[zid].brume = true; });
      G.say(-1, '🌫️ La Brume a englouti : ' + G.brumeNext.map(function (z) { return zoneName(G, z); }).join(', ') + '.', 'sys');
      alive(G).forEach(function (p) { if (!p.human && p.transit <= 0 && G.world.zones[p.zone].brume) evacuate(G, p); });
      ev(G, { t: 'brume', zones: G.brumeNext.slice() });
      G.brumeNext = [];
    }
    G.players.forEach(function (p) { if (p.human && p.alive && p.form === 'wolf') G.tell(p.id, '🐺 Le jour se lève : sous ta forme de loup tu es affaibli. Fuis, puis reste immobile 3 s pour redevenir humain.', 'alert'); });
    ev(G, { t: 'phase', phase: 'day' });
  }
  R.revert = function (G, p) { if (p.form !== 'wolf') return false; p.form = 'human'; G.fights = G.fights.filter(function (f) { return !(f.wolf === p.id && !f.any); }); ev(G, { t: 'revert', id: p.id, zone: p.zone }); return true; };

  // ---------- Actions du joueur humain ----------
  function norm(t) { return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var RX_DEF = /(innocent|confiance|garant|pas (un |une |le |la )?(loup|louve)|gentil|honnete|alibi|laissez)/,
    RX_ACC = /(accuse|suspect|loup|louve|coupable|menteu|\bment\b|\btue|assassin|attaqu|louche|vote[zr]? (contre|pour)|transform|c'est (lui|elle)|mefie)/,
    RX_HELP = /(a l'aide|au secours|aidez|help|aide moi|aide-moi|venez)/, RX_HI = /(salut|bonjour|bonsoir|hello|coucou|\byo\b|\bcc\b)/;
  // le joueur écrit dans le tchat : les bots qui l'entendent réagissent aux tournures simples
  R.humanSay = function (G, text, speaker) {
    var h = speaker || G.human, rng = G.rng;
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text || !h.alive || G.over) return false;
    if (G.time - (h.lastSay === undefined ? -9 : h.lastSay) < 0.8) return false;
    h.lastSay = G.time;
    var glob = R.globalChat(G);
    G.say(h.id, text, 'chat');
    var n = norm(text), al = alive(G), L = al.filter(function (p) { return !p.human && p.transit <= 0 && (glob || p.zone === h.zone); });
    if (!L.length) {
      // « personne ne t'entend » seulement s'il n'y a vraiment personne : les autres joueurs humains comptent aussi
      var heard = al.some(function (p) { return p.id !== h.id && p.transit <= 0 && (glob || p.zone === h.zone); });
      return heard ? true : 'alone';
    }
    function reply(b, txt, d) { G.speechQ.push({ t: d || rng.range(1.2, 3.2), id: b.id, fn: function () { G.say(b.id, txt, 'chat'); } }); }
    if (G.hooks.aiHear) {
      // l'IA analyse la phrase en actes de parole (core/ai/social/parser.ts) et fait réagir les bots ;
      // ici, seulement les effets de règle : appel à l'aide, déclaration de Voyante (et contre-déclaration de la vraie)
      var acts = G.hooks.aiHear(h.id, text) || [];
      acts.forEach(function (a) {
        if (a.k === 'callHelp') L.forEach(function (v) { if (v.camp !== 'loups' && v.zone === h.zone) { v.ai.helpT = 14; v.ai.helpId = h.id; } });
        if (a.k === 'claimRole' && a.role === 'voyante' && !G.claims[h.id]) {
          G.claims[h.id] = true;
          var real0 = L.filter(function (p) { return p.role === 'voyante'; })[0];
          if (real0 && h.role !== 'voyante') {
            real0.claimed = true; G.claims[real0.id] = true; reply(real0, 'Menteur ! C\'est moi la Voyante !');
            perceiveAll(G, L, { kind: 'seerClaim', speaker: real0.id, target: -1, camp: '' }, real0.id);
            perceiveAll(G, L, { kind: 'accuse', speaker: real0.id, target: h.id, basis: 'saw' }, real0.id);
          }
        }
        if (a.k === 'accuse' && G.players[a.target] && G.players[a.target].camp === 'loups') h.marked = true;
      });
      return true;
    }
    var named = al.filter(function (p) { return !p.human && n.indexOf(norm(p.name)) >= 0; }), t = named[0], m;
    var vill = L.filter(function (p) { return p.camp !== 'loups'; }), any = rng.pick(L);
    h.accT = h.accT || {};
    if (t && RX_DEF.test(n)) {
      perceiveAll(G, L, { kind: 'vouch', speaker: h.id, target: t.id });
      vill.forEach(function (v) { if (v.id !== t.id && !v.sawWolf[t.id] && rng() < 0.45) v.sus[t.id] = Math.max(0, (v.sus[t.id] || 0) - 1.2); });
      if (L.indexOf(t) >= 0) reply(t, rng.pick(['Merci ' + h.name + ' !', 'Enfin quelqu\'un de sensé.', 'Je te revaudrai ça, ' + h.name + '.']));
      else if (rng() < 0.5) reply(any, rng.pick(['Si tu le dis...', 'On verra bien cette nuit.']));
    } else if (t && RX_ACC.test(n)) {
      if (G.time - (h.accT[t.id] || -99) > 8) {
        h.accT[t.id] = G.time;
        perceiveAll(G, L, G.claims[h.id] ? { kind: 'seerClaim', speaker: h.id, target: t.id, camp: 'loups' } : { kind: 'accuse', speaker: h.id, target: t.id, basis: 'vague' });
        var wgt = G.claims[h.id] ? 2.4 : 1.2;
        vill.forEach(function (v) { if (v.id !== t.id && v.knows[t.id] !== 'village' && rng() < 0.45) addSus(v, t.id, wgt); });
        if (t.camp === 'loups') { h.marked = true; vill.forEach(function (v) { if (rng() < 0.15) addSus(v, h.id, 0.6); }); }
      }
      if (L.indexOf(t) >= 0) {
        var oth = al.filter(function (p) { return p.id !== t.id && p.id !== h.id && p.camp !== 'loups'; });
        reply(t, rng.pick(['C\'est faux, je n\'ai rien fait !', 'Tu m\'accuses sans preuve, ' + h.name + ' ?', oth.length ? 'N\'importe quoi. Regarde plutôt du côté de ' + rng.pick(oth).name + '.' : 'N\'importe quoi !']));
      }
      var ag = vill.filter(function (v) { return v.id !== t.id && (v.sus[t.id] || 0) >= 3; });
      if (ag.length) reply(rng.pick(ag), rng.pick(['Je me méfiais aussi de ' + t.name + '.', 'Pareil, ' + t.name + ' ne m\'inspire pas confiance.']), rng.range(2.5, 5));
      else if (rng() < 0.4 && vill.length) reply(rng.pick(vill), rng.pick(['Tu as des preuves ?', 'Qu\'est-ce que tu as vu exactement ?', 'Hmm... à surveiller.']), rng.range(2.5, 5));
    } else if ((m = /je suis (la |le |un |une )?(voyante|chasseur|villageois|innocent|loup|louve)/.exec(n))) {
      if (m[2] === 'loup' || m[2] === 'louve') { perceiveAll(G, L, { kind: 'confess', speaker: h.id }); vill.forEach(function (v) { addSus(v, h.id, 5); }); reply(any, rng.pick(['Quoi ?!', 'Il vient d\'avouer là, non ?'])); }
      else {
        var real = L.filter(function (p) { return p.role === 'voyante'; })[0];
        if (m[2] === 'voyante') {
          G.claims[h.id] = true;
          perceiveAll(G, L, { kind: 'seerClaim', speaker: h.id, target: -1, camp: '' });
          if (real && h.role !== 'voyante') {
            real.claimed = true; G.claims[real.id] = true; reply(real, 'Menteur ! C\'est moi la Voyante !');
            perceiveAll(G, L, { kind: 'seerClaim', speaker: real.id, target: -1, camp: '' }, real.id);
            perceiveAll(G, L, { kind: 'accuse', speaker: real.id, target: h.id, basis: 'saw' }, real.id); vill.forEach(function (v) { if (rng() < 0.5) addSus(v, h.id, 3); }); }
          else { vill.forEach(function (v) { if (rng() < 0.5) v.sus[h.id] = Math.max(0, (v.sus[h.id] || 0) - 1.5); }); reply(any, rng.pick(['On te croit, ' + h.name + '... pour l\'instant.', 'Alors dis-nous qui est le loup !'])); }
        } else { vill.forEach(function (v) { if (rng() < 0.3) v.sus[h.id] = Math.max(0, (v.sus[h.id] || 0) - 0.5); }); if (rng() < 0.6) reply(any, rng.pick(['C\'est ce que dirait un loup.', 'Moi aussi, figure-toi.', 'Noté.'])); }
      }
    } else if (RX_HELP.test(n)) {
      var helpers = vill.filter(function (v) { return v.zone === h.zone; });
      helpers.forEach(function (v) { v.ai.helpT = 14; v.ai.helpId = h.id; });
      if (helpers.length) reply(helpers[0], rng.pick(['J\'arrive, ' + h.name + ' !', 'Tiens bon, on vient !']), 0.8); else reply(any, 'Je suis trop loin, désolé !');
    } else if (RX_HI.test(n)) {
      reply(any, rng.pick(['Salut ' + h.name + ' !', 'Bonjour ' + h.name + '.', 'Hé, ' + h.name + ' !']));
      if (L.length > 2 && rng() < 0.5) reply(rng.pick(L), rng.pick(HELLO), rng.range(2.5, 5));
    } else if (/\?/.test(text) || /(qui|quelqu'un|des infos|vu quelque)/.test(n)) {
      var b = vill.length ? rng.pick(vill) : any, top = null, tv = 0;
      al.forEach(function (p) { var v = b.sus[p.id] || 0; if (p.id !== b.id && p.id !== h.id && v > tv) { tv = v; top = p; } });
      reply(b, top && tv >= 3 && b.camp !== 'loups' ? 'Moi, je surveille ' + top.name + '.' : rng.pick(['Rien vu de suspect pour l\'instant.', 'Aucune idée, désolé.', 'Je cherche encore.']));
    } else if (rng() < 0.4) reply(any, rng.pick(AMBIENT));
    return true;
  };
  // canal privé des loups, la nuit : désigner un villageois le fait prendre pour cible par la meute
  R.packSay = function (G, text, speaker) {
    var h = speaker || G.human; text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text || !h.alive || h.camp !== 'loups') return false;
    G.say(h.id, text, 'meute');
    var n = norm(text), pack = alive(G).filter(function (p) { return p.camp === 'loups' && !p.human; });
    var t = alive(G).filter(function (p) { return p.camp !== 'loups' && n.indexOf(norm(p.name)) >= 0; })[0];
    if (t) G.packTarget = { id: t.id, day: G.dayNum };     // proie désignée (Loup Traqueur)
    if (!pack.length) return true;
    if (t) { pack.forEach(function (w) { w.ai.target = t.id; w.ai.retarget = 25; w.ai.stalk = 0; }); G.speechQ.push({ t: 1.5, id: pack[0].id, fn: function () { G.say(pack[0].id, 'Compris, on s\'occupe de ' + t.name + '.', 'meute'); } }); }
    else G.speechQ.push({ t: 1.5, id: pack[0].id, fn: function () { G.say(pack[0].id, G.rng.pick(['Bien reçu.', 'Dis-nous qui viser.', 'Je rôde près du village.']), 'meute'); } });
    return true;
  };
  // un bot reprend le personnage d'un joueur absent ; giveBack le lui rend à son retour
  R.takeOver = function (G, p) {
    if (!p.human) return;
    p.human = false; p.gear = R.tiersOf(p).slice(); p.savedEquip = p.equip; p.equip = null; p._sk = null;
    p.ai.target = -1; p.ai.retarget = 0; p.ai.rest = 0; p.gearT = G.rng.range(20, 40); p.moveT = G.rng.range(20, 50);
    G.fights = G.fights.filter(function (f) { return !(f.wolf === p.id && f.manual); });
    R.refresh(p, G);
  };
  R.giveBack = function (G, p) {
    if (p.human) return;
    p.human = true;
    var eq = [null, null, null, null];
    for (var s2 = 0; s2 < 4; s2++) {
      var old = p.savedEquip && p.savedEquip[s2], t2 = p.gear[s2];
      if (t2 >= 0) eq[s2] = old && D.ITEMS[old.id].tier === t2 && old.dur > 0 ? old : D.newGear(D.SLOTS[s2] + '_' + t2);
    }
    p.equip = eq; p.savedEquip = null; p._sk = null; p.assist = -1;
    if (p.transit > 0) { p.zone = p.dest >= 0 ? p.dest : p.zone; p.transit = 0; p.dest = -1; }
    G.fights = G.fights.filter(function (f) { return !(f.wolf === p.id && !f.manual); });
    R.refresh(p, G);
  };
  R.accuse = function (G, targetId) { var t = G.players[targetId]; if (t && t.alive) return R.humanSay(G, 'J\'accuse ' + t.name + ' !'); };
  R.vouch = function (G, targetId) { var t = G.players[targetId]; if (t && t.alive) return R.humanSay(G, 'Je me porte garant de ' + t.name + '.'); };
