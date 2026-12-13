// @ts-nocheck
/* Lune Rouge — pouvoirs des rôles (docs/ROLES_DESIGN.md, §3) et rencontres (§2.3).
   Tous les chiffres sont dans core/config/roles.json (« params » de chaque rôle).
   Le moteur (rules.ts) appelle LR.Pow.tick, save, spare, nightStart, dayStart, councilStart, death ;
   les joueurs humains passent par LR.Pow.use (intent « power ») ; LR.Pow.info dit au client ce qui est possible. */
import { LR } from './lr';
import './data';
import './effects';
import './rules';

(function () {
  var D = LR.D, R = LR.Rules, E = LR.Effects;
  var P = LR.Pow = {};

  function prm(id) { return (D.ROLES[id] && D.ROLES[id].params) || {}; }
  function alive(G) { return G.players.filter(function (p) { return p.alive; }); }
  function zoneName(G, id) { return G.world.zones[id].name; }
  function roleName(id) { var r = D.ROLES[id]; return r ? r.icon + ' ' + r.name : id; }
  function hasFx(p, id, src) { return (p.fx || []).some(function (f) { return f.id === id && f.src === src; }); }
  function fx(G, p, id, lvl, dur, src) { R.addEffect(G, p, id, lvl, dur, src); }
  function clearSrc(G, p, src) { var n = (p.fx || []).length; E.clear(p, src); if ((p.fx || []).length !== n) { p.fxV = (p.fxV || 0) + 1; R.refresh(p, G); } }
  // proximité : distance réelle dans une zone simulée en détail, même zone sinon (§2.3)
  function near(G, a, b, dist) {
    if (a.zone !== b.zone || a.transit > 0 || b.transit > 0) return false;
    return !G.isViewed(a.zone) || Math.hypot(a.x - b.x, a.z - b.z) <= dist;
  }
  P.near = near;

  // ---------- Rencontres ----------
  function meetTick(G, dt) {
    var M = D.ROLE_CFG.meet, al = alive(G), i, j;
    G.meetAcc = G.meetAcc || {};
    for (i = 0; i < al.length; i++) {
      var a = al[i];
      for (j = i + 1; j < al.length; j++) {
        var b = al[j];
        if (!near(G, a, b, M.dist)) continue;
        var k = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id;
        G.meetAcc[k] = (G.meetAcc[k] || 0) + dt;
        if (G.meetAcc[k] >= M.sec) {
          a.metDay = a.metDay || {}; b.metDay = b.metDay || {}; a.metEver = a.metEver || {}; b.metEver = b.metEver || {};
          a.metDay[b.id] = b.metDay[a.id] = G.dayNum; a.metEver[b.id] = b.metEver[a.id] = true;
        }
      }
    }
  }
  P.metToday = function (G, a, id) { return !!(a.metDay && a.metDay[id] === G.dayNum); };
  P.metEver = function (a, id) { return !!(a.metEver && a.metEver[id]); };

  // ---------- Boucle ----------
  P.tick = function (G, dt) {
    if (G.phase === 'council') return;     // tout le monde est réuni au Conseil : ça ne compte pas comme une rencontre
    G.powT = (G.powT || 0) + dt;
    if (G.powT < 1) return;
    var step = G.powT; G.powT = 0;
    meetTick(G, step);
    var night = G.phase === 'night';
    alive(G).forEach(function (p) {
      if (p.role === 'loup_alpha' && night) alphaAura(G, p);
      if (p.role === 'sentinelle' && night) sentinel(G, p);
      if (p.role === 'loup_traqueur' && night) tracker(G, p, step);
      if (!p.human) botPowers(G, p);
    });
  };

  // ---------- Village ----------
  // Voyante : un joueur rencontré le jour même ; 50 % vrai camp apparent, 40 % échec, 10 % fausse vision (elle ne le sait pas)
  function seerRoll(G, t) {
    var pr = prm('voyante'), r = G.rng(), appear = t.camp === 'loups' && t.role !== 'loup_masque' ? 'loups' : 'village';
    if (r < pr.ok) return appear;
    if (r < pr.ok + pr.fail) return null;
    return appear === 'loups' ? 'village' : 'loups';
  }
  P.seerTargets = function (G, h) { return alive(G).filter(function (p) { return p.id !== h.id && P.metToday(G, h, p.id); }).map(function (p) { return p.id; }); };
  // renvoie 'loup' / 'village' (vision), 'trouble' (échec), ou null (impossible)
  P.inspect = function (G, h, targetId) {
    if (!h.alive || h.role !== 'voyante' || G.phase !== 'night' || h.inspected) return null;
    var t = G.players[targetId]; if (!t || !t.alive || t.id === h.id || !P.metToday(G, h, t.id)) return null;
    h.inspected = true; if (h === G.human) G.inspected = true;
    var c = seerRoll(G, t);
    if (!c) { G.tell(h.id, '🔮 Ta vision reste trouble cette nuit : tu n\'as rien appris sur ' + t.name + '.', 'vision'); return 'trouble'; }
    h.knows[t.id] = c === 'loups' ? 'loup' : 'village';
    if (G.hooks.aiPercept) G.hooks.aiPercept(h.id, { kind: 'vision', subj: t.id, camp: c });
    G.tell(h.id, '🔮 Ta vision : ' + t.name + ' est ' + (c === 'loups' ? 'un 🐺 LOUP-GAROU' : 'du 🏡 village') + '.', 'vision');
    return h.knows[t.id];
  };
  function seerBot(G, b) {
    var cand = P.seerTargets(G, b).filter(function (id) { return !b.knows[id]; });
    if (!cand.length) return;
    var hp = G.hooks.aiSeerPick ? G.hooks.aiSeerPick(b.id) : undefined;     // l'IA choisit la vision la plus utile
    P.inspect(G, b, hp !== undefined && cand.indexOf(hp) >= 0 ? hp : G.rng.pick(cand));
  }

  // Chasseur : 60 % tue, 30 % blesse de 50 à 99 % des PV max (sans armure ni Résistance), 10 % rate
  P.hunterShot = function (G, h, t) {
    var pr = prm('chasseur'), r = G.rng();
    if (r < pr.kill) return 'kill';
    if (r < pr.kill + pr.hurt) {
      var dmg = t.maxHp * (pr.hurtMin + G.rng() * (pr.hurtMax - pr.hurtMin));
      t.hp -= dmg; t.hurtT = 6;
      R.ev(G, { t: 'hurt', id: t.id, amt: dmg, from: h.id, zone: t.zone, to: t.human ? t.id : undefined });
      return t.hp <= 0 ? 'kill' : 'hurt';
    }
    return 'miss';
  };

  // Guérisseuse : une fois par cycle, cible à moins de 10 m, pas elle-même, pas deux jours de suite la même personne
  P.healTargets = function (G, h) {
    if (h.healDay === G.dayNum) return [];
    var pr = prm('guerisseuse');
    return alive(G).filter(function (p) { return p.id !== h.id && near(G, h, p, pr.range) && !(h.healLast === p.id && h.healLastDay === G.dayNum - 1); }).map(function (p) { return p.id; });
  };
  P.heal = function (G, h, targetId) {
    if (!h.alive || h.role !== 'guerisseuse' || G.phase === 'council' || P.healTargets(G, h).indexOf(targetId) < 0) return false;
    var t = G.players[targetId], pr = prm('guerisseuse');
    h.healDay = G.dayNum; h.healLast = t.id; h.healLastDay = G.dayNum;
    pr.effects.forEach(function (e) { fx(G, t, e[0], e[1], pr.dur, 'soin:' + h.id); });
    G.tell(h.id, '🌿 Tu soignes ' + t.name + ' (Résistance II et Régénération I pendant ' + pr.dur + ' s).', 'sys');
    if (t.human) G.tell(t.id, '🌿 Quelqu\'un t\'a soigné : tu te sens plus solide.', 'sys');
    return true;
  };

  // Sentinelle : alerte privée quand un loup transformé (pas la Louve furtive) entre dans sa zone ; décompte à l'aube
  function sentinel(G, s) {
    s.sentSeen = s.sentSeen || {};
    G.players.forEach(function (w) {
      if (!w.alive || w.form !== 'wolf' || w.role === 'louve_furtive' || w.zone !== s.zone || w.transit > 0) return;
      var k = w.id + ':' + G.dayNum + ':' + s.zone;
      if (s.sentSeen[k]) return;
      s.sentSeen[k] = true; s.sentN = (s.sentN || 0) + 1;
      if (s.human) G.tell(s.id, '🔔 Un loup transformé rôde dans ta zone !', 'alert');
    });
  }

  // Doyen : la première fois qu'il devrait mourir la nuit, il reste à 1 PV, Immunité 5 s, puis Régénération IV et Vitesse II pendant 8 s
  P.save = function (G, v, killer, cause) {
    if (v.role !== 'doyen' || cause !== 'night' || v.doyenUsed) return false;
    var pr = prm('doyen');
    v.doyenUsed = true; v.hp = 1;
    fx(G, v, 'immunite', 1, pr.immuneDur, 'doyen');
    fx(G, v, 'regeneration', pr.regenLvl, pr.boostDur, 'doyen');
    fx(G, v, 'vitesse', pr.speedLvl, pr.boostDur, 'doyen');
    G.fights = G.fights.filter(function (f) { return f.target !== v.id; });
    if (v.human) G.tell(v.id, '🧓 Ta seconde vie te sauve : immunisé ' + pr.immuneDur + ' s, puis fuis !', 'alert');
    else if (v.ai) { v.ai.fleeFrom = killer ? killer.id : -1; v.ai.fleeT = pr.boostDur; }
    R.ev(G, { t: 'doyen', id: v.id, zone: v.zone });
    return true;
  };

  // Simplet : survit à sa première condamnation, est révélé, et ne vote plus
  P.spare = function (G, v) {
    if (v.role !== 'simplet' || v.simpletUsed) return false;
    v.simpletUsed = true; v.noVote = true; v.revealed = true;
    G.say(-1, '⚖️ Le village condamne ' + v.name + '... mais c\'est le 🤪 Simplet ! On l\'épargne, mais il ne votera plus.', 'sys');
    return true;
  };

  // Crieur : une fois par jour, avant le Conseil, désigne un joueur rencontré (n'importe quel jour) : 2 voix contre lui
  P.crierTargets = function (G, h, anyPhase) {
    if (h.crierDay === G.dayNum || (G.phase !== 'day' && !anyPhase)) return [];
    return alive(G).filter(function (p) { return p.id !== h.id && P.metEver(h, p.id); }).map(function (p) { return p.id; });
  };
  P.crier = function (G, h, targetId, anyPhase) {
    if (!h.alive || h.role !== 'crieur' || P.crierTargets(G, h, anyPhase).indexOf(targetId) < 0) return false;
    h.crierDay = G.dayNum; G.crierPick = { by: h.id, target: targetId, day: G.dayNum };
    G.tell(h.id, '📯 Tu désignes ' + G.players[targetId].name + ' : il commencera le Conseil avec ' + prm('crieur').votes + ' voix contre lui.', 'sys');
    return true;
  };

  // Herboriste : potions (recettes réservées, 2 par jour au plus) ; la limite est vérifiée par la salle
  P.canBrew = function (G, p) { return p.role === 'herboriste' && (p.potDay !== G.dayNum || (p.potN || 0) < prm('herboriste').perDay); };
  P.brewed = function (G, p) { if (p.potDay !== G.dayNum) { p.potDay = G.dayNum; p.potN = 0; } p.potN++; };
  P.drink = function (G, p, item) {
    (item.fx || []).forEach(function (e) { fx(G, p, e[0], e[1], e[2], 'potion'); });
  };

  // ---------- Loups ----------
  // Loup Alpha : Force I aux loups transformés à moins de 50 m (lui compris s'il a un autre loup près de lui)
  function alphaAura(G, a) {
    if (a.form !== 'wolf') return;
    var pr = prm('loup_alpha'), pack = G.players.filter(function (w) { return w.alive && w.camp === 'loups' && w.form === 'wolf' && w.id !== a.id && near(G, a, w, pr.range); });
    if (pack.length) pack.concat([a]).forEach(function (w) {
      var had = hasFx(w, pr.aura[0], 'alpha');
      E.add(w, pr.aura[0], pr.aura[1], 1.6, 'alpha');
      if (!had) { w.fxV = (w.fxV || 0) + 1; R.refresh(w, G); }
    });
  }
  // Loup Hurleur : une fois par nuit, Lenteur II + Vulnérabilité I aux non-loups de sa zone et des zones voisines
  P.howl = function (G, h) {
    if (!h.alive || h.role !== 'loup_hurleur' || G.phase !== 'night' || h.howlDay === G.dayNum || h.transit > 0) return false;
    var pr = prm('loup_hurleur'), zs = [h.zone].concat(G.world.zones[h.zone].neighbors);
    h.howlDay = G.dayNum;
    alive(G).forEach(function (p) {
      if (p.camp === 'loups' || zs.indexOf(p.zone) < 0) return;
      pr.effects.forEach(function (e) { fx(G, p, e[0], e[1], pr.dur, 'hurlement'); });
    });
    G.say(-1, '🌕 Un hurlement glacial monte de ' + zoneName(G, h.zone) + '...', 'sys');
    R.ev(G, { t: 'howl', id: h.id, zone: h.zone });
    return true;
  };
  // Loup Devin : une fois par partie, la nuit, un joueur rencontré le jour même ; 70 % rôle exact, 30 % échec
  P.seerTargetsDevin = function (G, h) { return h.devinUsed || G.phase !== 'night' ? [] : P.seerTargets(G, h).filter(function (id) { return G.players[id].camp !== 'loups'; }); };
  P.probe = function (G, h, targetId) {
    if (!h.alive || h.role !== 'loup_devin' || P.seerTargetsDevin(G, h).indexOf(targetId) < 0) return false;
    var t = G.players[targetId];
    h.devinUsed = true;
    if (G.rng() < prm('loup_devin').ok) {
      h.knows[t.id] = t.camp === 'loups' ? 'loup' : 'village';
      G.tell(h.id, '🔍 Ton flair ne te trompe pas : ' + t.name + ' est ' + roleName(t.role) + '.', 'vision');
      G.say(h.id, '🔍 ' + t.name + ' est ' + roleName(t.role) + '.', 'meute');
    } else G.tell(h.id, '🔍 Ton flair ne t\'apprend rien sur ' + t.name + '. Ton pouvoir est utilisé.', 'vision');
    return true;
  };
  // proie de la meute : la dernière désignation de la nuit, sinon la cible la plus suivie par les loups bots
  P.packTarget = function (G) {
    if (G.packTarget && G.packTarget.day === G.dayNum && G.players[G.packTarget.id].alive) return G.packTarget.id;
    var votes = {}, best = -1, bv = 0;
    G.players.forEach(function (w) { if (w.alive && !w.human && w.camp === 'loups' && w.ai && w.ai.target >= 0) votes[w.ai.target] = (votes[w.ai.target] || 0) + 1; });
    for (var k in votes) if (votes[k] > bv && G.players[k].alive) { bv = votes[k]; best = +k; }
    return best;
  };
  // Loup Traqueur : voit la zone de la proie, mise à jour toutes les 20 s
  function tracker(G, p, dt) {
    p.trackT = (p.trackT || 0) - dt;
    if (p.trackT > 0) return;
    p.trackT = prm('loup_traqueur').every;
    var id = P.packTarget(G);
    if (id < 0) return;
    var t = G.players[id], z = t.transit > 0 ? t.dest : t.zone;
    p.track = { id: id, zone: z };
    if (p.human) G.tell(p.id, '🐾 Ta proie, ' + t.name + ', est à ' + zoneName(G, z) + '.', 'meute');
    else if (p.ai) { p.ai.target = id; p.ai.retarget = 20; }
  }

  // ---------- Bots (comportement minimal, §6.3) ----------
  function botPowers(G, b) {
    if (b.role === 'guerisseuse' && b.healDay !== G.dayNum) {
      var hurt = P.healTargets(G, b).map(function (id) { return G.players[id]; }).filter(function (p) { return p.hp < p.maxHp * 0.5 && !b.sawWolf[p.id] && b.knows[p.id] !== 'loup'; });
      hurt.sort(function (x, y) { return x.hp / x.maxHp - y.hp / y.maxHp; });
      if (hurt.length) P.heal(G, b, hurt[0].id);
    }
    if (b.role === 'herboriste' && b.hp < b.maxHp * 0.5 && P.canBrew(G, b) && !hasFx(b, 'regeneration', 'potion')) {
      P.brewed(G, b); fx(G, b, 'regeneration', 1, 30, 'potion');      // le bot « boit une tisane » sans gérer les recettes
    }
    if (b.role === 'loup_hurleur' && G.phase === 'night' && b.form === 'wolf' && b.howlDay !== G.dayNum && R.inFight && R.inFight(G, b.id)) P.howl(G, b);
  }

  // ---------- Crochets appelés par rules.ts ----------
  P.nightStart = function (G) {
    G.packTarget = null;
    alive(G).forEach(function (p) {
      if (p.human) return;
      if (p.role === 'voyante') seerBot(G, p);
      if (p.role === 'loup_devin' && !p.devinUsed && G.dayNum >= 2) {
        var c = P.seerTargetsDevin(G, p), claimed = c.filter(function (id) { return G.claims[id]; });
        if (c.length) P.probe(G, p, claimed.length ? claimed[0] : G.rng.pick(c));
      }
      if (p.role === 'guerisseuse' && p.healDay !== G.dayNum) {
        var tg = P.healTargets(G, p).filter(function (id) { return p.knows[id] !== 'loup' && !p.sawWolf[id]; });
        if (tg.length) P.heal(G, p, G.rng.pick(tg));
      }
    });
  };
  P.dayStart = function (G) {
    G.meetAcc = {};
    if (G.curseUntil && G.dayNum >= G.curseUntil) { G.players.forEach(function (p) { clearSrc(G, p, 'doyen-malediction'); }); G.curseUntil = 0; }
    G.players.forEach(function (p) { clearSrc(G, p, 'alpha-mort'); });
    alive(G).forEach(function (s) {
      if (s.role !== 'sentinelle') return;
      var n = s.sentN || 0; s.sentLast = n; s.sentN = 0;
      if (s.human) G.tell(s.id, '🔔 Cette nuit, ' + (n ? n + ' passage(s) de loup transformé dans ta zone.' : 'aucun loup transformé n\'est passé dans ta zone.'), 'sys');
    });
  };
  P.councilStart = function (G, c) {
    alive(G).forEach(function (p) {
      if (p.human) return;
      if (p.role === 'crieur' && p.crierDay !== G.dayNum) {
        // le bot désigne, juste avant le Conseil, le joueur contre qui il voterait (s'il en a un)
        var t = G.hooks.aiVote ? G.hooks.aiVote(p.id) : -1;
        if (t !== undefined && t >= 0) P.crier(G, p, t, true);
      }
      if (p.role === 'sentinelle' && p.sentLast > 0) G.speechQ.push({ t: G.rng.range(2, 10), id: p.id, fn: function () { G.say(p.id, '🔔 Je suis la Sentinelle : cette nuit, ' + p.sentLast + ' loup(s) transformé(s) sont passés près de moi.', 'claim'); } });
    });
    var cp = G.crierPick;
    if (cp && cp.day === G.dayNum && G.players[cp.by].alive && G.players[cp.target].alive) {
      c.bonus = {}; c.bonus[cp.target] = prm('crieur').votes;
      G.say(-1, '📯 Le Crieur a désigné ' + G.players[cp.target].name + ' : ' + prm('crieur').votes + ' voix contre lui d\'office.', 'sys');
    }
  };
  P.death = function (G, v, killer, cause) {
    // l'effet de la Guérisseuse disparaît avec elle
    if (v.role === 'guerisseuse') G.players.forEach(function (p) { clearSrc(G, p, 'soin:' + v.id); });
    // la Voyante morte : l'Apprentie prend sa place
    if (v.role === 'voyante') {
      var ap = alive(G).filter(function (p) { return p.role === 'apprentie'; })[0];
      if (ap) { ap.role = 'voyante'; ap.inspected = false; ap.fxV = (ap.fxV || 0) + 1; R.refresh(ap, G); G.tell(ap.id, '🕯️ La Voyante est morte : tu deviens la 🔮 Voyante !', 'alert'); }
    }
    // le Doyen exécuté maudit le village jusqu'à la fin du cycle suivant
    if (v.role === 'doyen' && cause === 'vote') {
      var curse = prm('doyen').curse;
      alive(G).forEach(function (p) { if (p.camp === 'village') curse.forEach(function (e) { fx(G, p, e[0], e[1], 99999, 'doyen-malediction'); }); });
      G.curseUntil = G.dayNum + 2;
      G.say(-1, '🧓 Le village a exécuté son Doyen : malédiction ! Malchance II et Faiblesse I pour tout le village jusqu\'à l\'aube du jour ' + G.curseUntil + '.', 'sys');
    }
    // l'Alpha mort : Faiblesse II pour la meute jusqu'à la fin de la nuit
    if (v.role === 'loup_alpha' && G.phase === 'night') {
      var dfx = prm('loup_alpha').deathFx;
      alive(G).forEach(function (p) { if (p.camp === 'loups') dfx.forEach(function (e) { fx(G, p, e[0], e[1], 99999, 'alpha-mort'); }); });
      G.say(-1, '👑 L\'Alpha est tombé : la meute vacille.', 'meute');
    }
  };

  // ---------- Pouvoir du joueur humain (intent « power ») ----------
  // info : ce que le client affiche ; null si le rôle n'a pas de pouvoir à bouton
  P.info = function (G, p) {
    var r = D.ROLES[p.role], pw = r && r.power;
    if (!pw || !p.alive) return null;
    var tg = [], can = false;
    if (p.role === 'voyante') { can = G.phase === 'night' && !p.inspected; tg = can ? P.seerTargets(G, p) : []; }
    else if (p.role === 'guerisseuse') { tg = G.phase === 'council' ? [] : P.healTargets(G, p); can = p.healDay !== G.dayNum && G.phase !== 'council'; }
    else if (p.role === 'crieur') { tg = P.crierTargets(G, p); can = G.phase === 'day' && p.crierDay !== G.dayNum; }
    else if (p.role === 'loup_hurleur') { can = G.phase === 'night' && p.howlDay !== G.dayNum; }
    else if (p.role === 'loup_devin') { tg = P.seerTargetsDevin(G, p); can = G.phase === 'night' && !p.devinUsed; }
    return { n: pw.name, i: pw.icon || r.icon, can: can ? 1 : 0, tg: pw.target === 'none' ? null : tg };
  };
  P.use = function (G, p, targetId) {
    switch (p.role) {
      case 'voyante': return P.inspect(G, p, targetId) ? '' : 'Vision impossible (un joueur rencontré aujourd\'hui, une fois par nuit).';
      case 'guerisseuse': return P.heal(G, p, targetId) ? '' : 'Soin impossible (à moins de ' + prm('guerisseuse').range + ' m, une fois par jour).';
      case 'crieur': return P.crier(G, p, targetId) ? '' : 'Désignation impossible (de jour, un joueur rencontré, une fois par jour).';
      case 'loup_hurleur': return P.howl(G, p) ? '' : 'Tu as déjà hurlé cette nuit.';
      case 'loup_devin': return P.probe(G, p, targetId) ? '' : 'Pouvoir impossible (la nuit, un joueur rencontré aujourd\'hui, une fois par partie).';
    }
    return 'Ton rôle n\'a pas de pouvoir à déclencher.';
  };
})();
