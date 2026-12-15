// @ts-nocheck — interface (HUD, sac, carte, Conseil et tchat), héritée de la V1. Elle lit le miroir de jeu tenu par play.ts
// et envoie toutes les actions à l'hôte par P.send : elle ne modifie jamais l'état du jeu elle-même.
import { pickTip } from './guide';
import { LR } from '../../core/lr';
import '../../core/index';
import './play';
import { PRESETS, presetById } from '../../shared/presets';
/* Lune Rouge — interface : HUD, commandes tactiles/clavier, sac, fabrication, carte, Conseil, pouvoirs, menu, fin. */
  var D = LR.D, R = LR.Rules, Inv = LR.Inv, P = LR.Play, Sfx = LR.Sfx;
  var UI = LR.UI = { mode: 'menu', timeScale: 1 };
  var G = null, me = null, hooks = {};
  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  var eqTap = { u: -1, t: 0 }, packMode = false, bagTab = 'inv', bagSel = null, craftCat = 'all', lastTap = 0, hpPrev = -1, lastPhaseSoon = false, mapKind = 'view', mapOpenAt = 0, mapHit = [], powerKind = '', lastLogId = 0, councilLogFrom = 0, endTimer = 0;
  var feedItems = [], bannerT = 0, hudAcc = 0, mapAcc = 0, lastCouncilKey = '';
  // textes du panneau de pouvoir, par rôle
  var POWER_HINT = {
    voyante: 'Un joueur rencontré aujourd\'hui (5 s à moins de 50 m). La vision peut rester trouble, ou plus rarement te tromper.',
    guerisseuse: 'Un joueur à moins de 10 m : Résistance II et Régénération I pendant 60 s. Une fois par jour, pas deux jours de suite la même personne.',
    crieur: 'Un joueur que tu as déjà rencontré : il commencera le Conseil avec 2 voix contre lui. Une fois par jour, avant le Conseil.',
    loup_devin: 'Une seule fois dans la partie : un joueur rencontré aujourd\'hui. 70 % de chances d\'apprendre son rôle exact.'
  };
  var POWER_EMPTY = { voyante: 'tu n\'as rencontré personne aujourd\'hui.', guerisseuse: 'approche-toi à moins de 10 m de quelqu\'un.', crieur: 'tu n\'as encore rencontré personne.', loup_devin: 'tu n\'as rencontré personne aujourd\'hui.' };
  // info-bulle de l'horloge, par phase
  var PHASE_TIP = {
    assembly: '🏡 Assemblée : tout le monde se retrouve au village avant le premier jour. Le temps restant est affiché à droite.',
    day: '☀️ Jour : explore, récolte, fabrique ton équipement. À la fin du jour vient le Conseil.',
    council: '⚖️ Conseil : le village vote pour éliminer un suspect. Le panneau de vote s\'ouvre tout seul.',
    night: '🌙 Nuit : les loups se transforment et chassent. Reste en groupe ou au village jusqu\'à l\'aube.'
  };
  // astuce de la carte de rôle
  var ROLE_TIP = {
    loup: 'fabrique vite une épée : transformé, tu frappes plus fort la nuit (Force II). À l\'aube, fuis et redeviens humain.',
    voyante: 'reste au moins 5 s près des joueurs que tu veux sonder : la nuit, utilise 🔮 sur l\'un d\'eux.',
    chasseur: 'équipe-toi bien : si tu meurs, tu choisis ta dernière cible.',
    guerisseuse: 'garde 🌿 pour un joueur en danger : ton soin disparaît si tu meurs.',
    sentinelle: 'la nuit, tu es prévenue quand un loup transformé entre dans ta zone ; à l\'aube, tu sais combien sont passés.',
    doyen: 'la première attaque mortelle de nuit ne te tue pas : profite de l\'immunité pour fuir. Mais si le village t\'exécute, il sera maudit.',
    crieur: 'le jour, avant le Conseil, désigne avec 📯 un joueur que tu as déjà rencontré.',
    simplet: 'si le village te condamne, tu survis une fois, mais tu ne voteras plus.',
    herboriste: 'près d\'un feu, ouvre le sac (onglet Fabrication, 🧪 Potions) : 2 potions par jour au plus.',
    mineur: 'tu mines 30 % plus vite et trouves plus de butin dans les coffres.',
    apprentie: 'si la Voyante meurt, tu prends sa place.',
    loup_alpha: 'reste près de ta meute la nuit : elle frappe plus fort à moins de 50 m de toi.',
    loup_masque: 'la Voyante te voit comme un villageois.',
    loup_hurleur: 'une fois par nuit, 🌕 hurle pour ralentir et affaiblir les villageois alentour.',
    louve_furtive: 'transformée, on ne te reconnaît que de tout près (6 m).',
    loup_devin: 'une fois dans la partie, sonde 🔍 un joueur rencontré le jour même pour apprendre son rôle.',
    loup_traqueur: 'la nuit, tu sais toujours où se trouve la proie de la meute (écris son nom dans le canal de la meute).'
  };

  function gem(a, b, c, d, shape) {
    var p = shape === 'bar' ? ['5,9 19,9 22,18 2,18', '5,9 19,9 17,6 7,6', '19,9 22,18 17,6', '5,9 2,18 7,6'] : shape === 'nug' ? ['4,10 11,3 19,6 21,14 14,21 6,19', '4,10 11,3 12,11', '11,3 19,6 12,11', '21,14 14,21 12,11 19,6'] :
      shape === 'shard' ? ['3,20 8,5 12,14 15,2 21,20', '8,5 12,14 7,20 3,20', '15,2 21,20 13,20 12,14', '12,14 13,20 7,20'] : ['12,2 21,9 12,22 3,9', '12,2 21,9 12,10', '12,2 3,9 12,10', '21,9 12,22 12,10'];
    return '<svg class="gem" viewBox="0 0 24 24"><polygon points="' + p[0] + '" fill="' + a + '" stroke="rgba(0,0,0,.45)" stroke-width="1"/><polygon points="' + p[1] + '" fill="' + b + '"/><polygon points="' + p[2] + '" fill="' + c + '"/><polygon points="' + p[3] + '" fill="' + d + '"/><circle cx="9" cy="8" r="1.3" fill="#fff" opacity=".85"/></svg>';
  }
  var GEMS = { cuivre: gem('#d9762f', '#ffb37a', '#f08c44', '#a8521a', 'nug'), fer: gem('#aeb6bf', '#f1f4f7', '#d3d9df', '#7d8791', 'bar'), diamant: gem('#2fd6d0', '#b9fffb', '#6ff0ea', '#149c97', 'gem'), netherite: gem('#3a2a46', '#8a5aa8', '#5b3f72', '#1d1424', 'shard') };
  function ico(id) { return GEMS[id] || D.ITEMS[id].icon; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hex(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }
  function mmss(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
  function show(e, on) { e.classList.toggle('hidden', !on); }

  // ---------- Initialisation ----------
  UI.init = function (h) {
    hooks = h || {};
    ['hud', 'hpFill', 'hpTxt', 'stFill', 'statTxt', 'phaseTxt', 'zoneTxt', 'roleChip', 'feed', 'warn', 'banner', 'toasts', 'progress', 'progFill', 'ctx',
      'bAct', 'bAtk', 'bDodge', 'bEat', 'bRole', 'bAcc', 'cTitle', 'cScope', 'cClose', 'cInput', 'cSend', 'cQuick', 'cPack', 'stBar', 'fxBar', 'bBag', 'bMap', 'bSet', 'bSetM', 'settings', 'setClose', 'specbar', 'specName', 'specNext', 'specFast', 'stick', 'knob', 'vig', 'fade',
      'bag', 'bagClose', 'forgeTag', 'colEq', 'colInv', 'colCraft', 'hpBar', 'hpLag', 'bSnd', 'bSndM', 'bHelp', 'help', 'helpClose', 'segN', 'segRole', 'bPow', 'segAdv', 'segDiff', 'bAdvSet', 'advSet', 'bHelpG', 'helpTabs', 'helpBody', 'helpRules', 'eatN', 'rotate', 'rotOff', 'map', 'mapc', 'mapHint', 'mapTitle', 'mapClose', 'council', 'cList', 'cLog', 'cTimer', 'cAbst',
      'power', 'powerTitle', 'powerHint', 'powerList', 'powerClose', 'powerChat', 'powerLog', 'menu', 'bPlay', 'inName', 'reveal', 'revealCard', 'end', 'endCard', 'c'
    ].forEach(function (id) { el[id] = $(id); });
    bindInputs();
    function seg(box) { each(box, '.chip', function (c) { c.onclick = function () { each(box, '.chip', function (o) { o.classList.remove('on'); }); c.classList.add('on'); Sfx.init(); Sfx.play('click'); }; }); }
    function segVal(box) { var c = box.querySelector('.chip.on'); return c ? c.getAttribute('data-v') : null; }
    // choix du rôle en solo : tous les rôles du catalogue (core/config/roles.json)
    el.segRole.innerHTML = '<button class="chip on" data-v="random">🎲 Hasard</button>' + Object.keys(D.ROLES).map(function (id) { var r = D.ROLES[id]; return '<button class="chip tipme" data-v="' + id + '" title="' + esc(r.icon + ' ' + r.name + ' (' + (r.camp === 'loups' ? 'loups' : 'village') + ') : ' + r.desc) + '">' + r.icon + '</button>'; }).join('');
    el.segRole.style.flexWrap = 'wrap';
    seg(el.segN); seg(el.segRole);
    // difficulté (préréglages de shared/presets.ts) et paramètres avancés, mémorisés d'une partie à l'autre
    var advBoxes = Array.prototype.slice.call(el.advSet.querySelectorAll('.seg[data-k]'));
    el.segDiff.innerHTML = PRESETS.map(function (p) { return '<button class="chip tipme" data-v="' + p.id + '" title="' + esc(p.desc) + '">' + p.icon + ' ' + p.name + '</button>'; }).join('') +
      '<button class="chip custom hidden" data-v="perso" title="Tu as changé des paramètres avancés">✏️ Perso</button>';
    each(el.segAdv, '.chip', function (c) { c.classList.add('tipme'); });
    function pick(box, v) { var hit = null; each(box, '.chip', function (c) { var on = Number(c.getAttribute('data-v')) === Number(v); c.classList.toggle('on', on); if (on) hit = c; }); if (!hit) { var cs = box.querySelectorAll('.chip'); if (cs[1]) cs[1].classList.add('on'); } }
    function readSolo() {
      var cfg = {};
      advBoxes.forEach(function (box) { var k = box.getAttribute('data-k'), v = Number(segVal(box)); if (k === 'ore') { cfg.oreCuivre = cfg.oreFer = cfg.oreDiamant = v; } else cfg[k] = v; });
      each(el.segAdv, '.chip', function (c) { cfg['adv' + c.getAttribute('data-v')] = c.classList.contains('on') ? 1 : 0; });
      return cfg;
    }
    function writeSolo(cfg) {
      advBoxes.forEach(function (box) { var k = box.getAttribute('data-k'); pick(box, k === 'ore' ? cfg.oreCuivre : cfg[k]); });
      each(el.segAdv, '.chip', function (c) { c.classList.toggle('on', cfg['adv' + c.getAttribute('data-v')] !== 0); });
    }
    // le préréglage affiché suit les champs : s'ils ne correspondent plus à aucun, « Perso »
    function syncDiff() {
      // le niveau de repli (botLevel) n'est pas dans les champs : on compare sans lui
      var cfg = readSolo(), id = 'perso';
      PRESETS.forEach(function (q) { var ok = true; for (var k in q.cfg) if (k !== 'botLevel' && Number(cfg[k]) !== q.cfg[k]) ok = false; if (ok) id = q.id; });
      each(el.segDiff, '.chip', function (c) { c.classList.toggle('on', c.getAttribute('data-v') === id); });
      el.segDiff.querySelector('[data-v="perso"]').classList.toggle('hidden', id !== 'perso');
      return id;
    }
    advBoxes.forEach(function (box) { each(box, '.chip', function (c) { c.onclick = function () { each(box, '.chip', function (o) { o.classList.remove('on'); }); c.classList.add('on'); Sfx.init(); Sfx.play('click'); syncDiff(); }; }); });
    each(el.segAdv, '.chip', function (c) { c.onclick = function () { c.classList.toggle('on'); Sfx.init(); Sfx.play('click'); syncDiff(); }; });
    each(el.segDiff, '.chip', function (c) {
      c.onclick = function () { var id = c.getAttribute('data-v'); if (id === 'perso') return; Sfx.init(); Sfx.play('click'); writeSolo(presetById(id).cfg); syncDiff(); };
    });
    el.bAdvSet.onclick = function () { Sfx.init(); Sfx.play('click'); var open = el.advSet.classList.toggle('hidden') === false; el.bAdvSet.textContent = open ? '⚙️ Masquer les paramètres avancés' : '⚙️ Paramètres avancés'; };
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('lr_solo_cfg') || 'null'); } catch (e) { saved = null; }
    writeSolo(saved && typeof saved === 'object' ? Object.assign({}, presetById('moyen').cfg, saved) : presetById('moyen').cfg);
    syncDiff();
    el.bPlay.onclick = function () {
      Sfx.init(); Sfx.play('open');
      var cfg = readSolo(), id = syncDiff();
      cfg.botLevel = id === 'perso' ? Math.max(cfg.botLevelAlly, cfg.botLevelFoe) : presetById(id).cfg.botLevel;
      var o = { name: (el.inName.value || 'Joueur').trim().slice(0, 14) || 'Joueur', n: +segVal(el.segN) || 8, role: segVal(el.segRole) || 'random', cfg: cfg };
      try { localStorage.setItem('lr_name', o.name); localStorage.setItem('lr_solo_cfg', JSON.stringify(cfg)); } catch (e) { }
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) { try { var d = document.documentElement; if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().then(function () { try { screen.orientation.lock('landscape').catch(function () { }); } catch (e) { } }).catch(function () { }); } catch (e) { } }
      hooks.start && hooks.start(o);
    };
    el.bHelp.onclick = function () { Sfx.init(); UI.openHelp(); };
    el.bHelpG.onclick = function () { UI.openHelp(); };
    el.helpClose.onclick = function () { if (UI.mode === 'help') closePanels(); else { Sfx.play('close'); el.help.classList.remove('on'); } };
    el.rotOff.onclick = function () { el.rotate.classList.add('off'); };
    function sndBtn() { el.bSnd.textContent = el.bSndM.textContent = Sfx.muted ? '🔇' : '🔊'; }
    UI.syncSound = sndBtn;
    el.bSnd.onclick = el.bSndM.onclick = function () { Sfx.init(); Sfx.setMuted(!Sfx.muted); sndBtn(); if (!Sfx.muted) Sfx.play('click'); };
    sndBtn();
    try { var nm = localStorage.getItem('lr_name'); if (nm) el.inName.value = nm; } catch (e) { }
    el.bagClose.onclick = closePanels; el.powerClose.onclick = closePanels;
    el.mapClose.onclick = function () { if (mapKind === 'border') { P.returnFromBorder(); } closePanels(); };
    el.bBag.onclick = function () { UI.openBag('inv'); };
    el.bMap.onclick = function () { UI.openMap('view'); };
    el.bAcc.onclick = function () { UI.openChat(); };
    el.cClose.onclick = closePanels;
    el.cSend.onclick = function () { sendChat(); };
    el.cInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sendChat(); } else if (e.key === 'Escape' && UI.mode === 'chat') { el.cInput.blur(); closePanels(); } e.stopPropagation(); });
    el.cPack.onclick = function () { packMode = !packMode; renderCouncil(true); };
    each(el.cQuick, '[data-q]', function (b) { b.onclick = function () { sendChat(b.getAttribute('data-q')); }; });
    // réglages (settings.ts) : depuis le menu ou en jeu
    el.bSet.onclick = el.bSetM.onclick = function () {
      Sfx.init(); Sfx.play('open');
      if (G && me && UI.mode === 'play') { closeAllPanels(); UI.mode = 'settings'; }
      LR.Settings.open();
    };
    el.setClose.onclick = function () { if (UI.mode === 'settings') closePanels(); else { Sfx.play('close'); LR.Settings.close(); } };
    el.specNext.onclick = function () { P.nextSpectate(); };
    el.specFast.onclick = function () { UI.timeScale = UI.timeScale === 1 ? 3 : 1; el.specFast.textContent = UI.timeScale === 1 ? '⏩ ×3' : '⏸ ×1'; };
    LR.Tips.install();
    el.cAbst.onclick = function () { if (G && G.council) { P.send({ t: 'vote', id: -1 }); } };
    // choix d'une zone sur la carte : un vrai toucher (appui puis relâché sur la même zone), jamais dans le premier tiers
    // de seconde après l'ouverture, pour qu'un doigt ou un clic déjà en cours ne choisisse pas une destination à ta place
    var mapDown = null;
    el.map.addEventListener('pointerdown', function (e) { mapDown = e.target === el.mapc && performance.now() - mapOpenAt > 350 ? mapPick(e) : null; });
    el.map.addEventListener('pointerup', function (e) { var z = e.target === el.mapc ? mapPick(e) : null; if (z !== null && z === mapDown) travel(z); mapDown = null; });
  };

  UI.attach = function (game) {
    G = game; me = G.human; lastLogId = G.seq; feedItems = []; el.feed.innerHTML = ''; bagSel = null; bagTab = 'inv'; UI.timeScale = 1;
    el.specFast.textContent = '⏩ ×3'; lastCouncilKey = ''; el.specFast.style.display = G.solo ? '' : 'none';
    clearTimeout(endTimer);
    show(el.hud, false); UI.mode = 'reveal'; hpPrev = -1; craftCat = 'all';
    el.menu.classList.remove('on'); el.end.classList.remove('on');
    var role = D.ROLES[me.role], allies = '';
    if (me.camp === 'loups') {
      var w = G.players.filter(function (p) { return me.knows[p.id] === 'loup' && p.id !== me.id; });
      allies = w.length ? '<p>Ta meute : ' + w.map(function (p) { return '<span class="tag w">' + esc(p.name) + '</span>'; }).join('') + '</p>' : '<p>Tu es le seul loup-garou. Sois prudent.</p>';
    }
    el.revealCard.innerHTML = '<div class="big">' + role.icon + '</div><h2>' + role.name + '</h2><span class="tag ' + (role.camp === 'loups' ? 'w' : 'v') + '">' + (role.camp === 'loups' ? 'Camp des loups-garous' : 'Camp du village') + '</span>' +
      '<p style="font-size:14px;line-height:1.5">' + role.desc + '</p>' + allies +
      '<div class="tip"><b>Jour 1 (7 min) :</b> assemblée au village, puis exploration, puis premier Conseil. Un village de ' + G.n + ' joueurs, un monde de ' + G.world.zones.length + ' zones.<br>' +
      '<b>Astuce :</b> ' + (ROLE_TIP[me.role] || 'reste en groupe, parle dans le tchat (💬) et surveille qui s\'éloigne.') + (me.camp === 'loups' && me.role !== 'loup' ? ' Tu te transformes la nuit comme tout loup (🐺).' : '') + '</div>' +
      '<button class="btn pri" id="bGo" style="width:100%;padding:12px;font-size:16px">Entrer dans le village</button>';
    el.reveal.classList.add('on');
    Sfx.play(me.camp === 'loups' ? 'growl' : 'vision');
    $('bGo').onclick = function () { Sfx.play('day'); el.reveal.classList.remove('on'); UI.mode = 'play'; show(el.hud, true); UI.banner('🏡 Assemblée du village', 'Faites connaissance : le tchat est ouvert à tous'); setTimeout(function () { if (G && UI.mode === 'play' && G.phase === 'assembly') UI.openChat(); }, 1400); };
    updateHud(0, true);
  };

  UI.showMenu = function () {
    G = null; me = null; UI.mode = 'menu'; show(el.hud, false); closeAllPanels(); hooks.menu && hooks.menu();
    el.end.classList.remove('on'); el.reveal.classList.remove('on'); el.menu.classList.add('on');
  };

  // ---------- Commandes ----------
  var keys = {};
  function bindInputs() {
    var cv = el.c, look = null, stick = null, tap = null;
    function over(e) { return e.target !== cv; }
    cv.addEventListener('pointerdown', function (e) {
      if (UI.mode !== 'play' && UI.mode !== 'bag') return;
      try { cv.setPointerCapture(e.pointerId); } catch (x) { }
      var isTouch = e.pointerType === 'touch';
      if (isTouch) P.input.touch = true;
      if (isTouch && e.clientX < window.innerWidth * 0.45 && !stick) {
        stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
        el.stick.style.display = 'block'; el.stick.style.left = e.clientX + 'px'; el.stick.style.top = e.clientY + 'px'; el.knob.style.transform = 'translate(0,0)';
      } else if (!look) {
        look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, touch: isTouch };
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (stick && e.pointerId === stick.id) {
        var dx = e.clientX - stick.x, dy = e.clientY - stick.y, r = 46, l = Math.hypot(dx, dy), k = l > r ? r / l : 1;
        el.knob.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px)';
        // zone morte de 12 % : un pouce posé au centre ne fait pas dériver le personnage
        var ln = Math.min(1, l / r), dz0 = 0.12, g = ln > dz0 ? (ln - dz0) / (1 - dz0) / (l || 1) : 0;
        P.input.touchMx = Math.max(-1, Math.min(1, dx * g)); P.input.touchMz = Math.max(-1, Math.min(1, -dy * g));
      } else if (look && e.pointerId === look.id) {
        var ddx = e.clientX - look.x, ddy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; look.moved += Math.abs(ddx) + Math.abs(ddy);
        if (UI.mode === 'play' || e.pointerType === 'mouse') P.look(ddx, ddy);
      }
    });
    function up(e) {
      if (stick && e.pointerId === stick.id) { stick = null; el.stick.style.display = 'none'; P.input.touchMx = 0; P.input.touchMz = 0; }
      if (look && e.pointerId === look.id) {
        if (!look.touch && look.moved < 6 && UI.mode === 'play') P.attack();
        look = null;
      }
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) { e.preventDefault(); P.zoom(e.deltaY * 0.01); }, { passive: false });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function hold(id, fn) {
      el[id].addEventListener('pointerdown', function (e) { e.preventDefault(); if (e.pointerType === 'touch') P.input.touch = true; fn(); });
    }
    hold('bAct', function () { P.action(); });
    hold('bAtk', function () { P.attack(); });
    hold('bDodge', function () { P.dodge(); });
    hold('bEat', function () { P.eat(); });
    hold('bRole', roleAction);
    hold('bPow', powerAction);

    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      var k = e.key.toLowerCase();
      keys[k] = true;
      if (!G || UI.mode === 'menu' || UI.mode === 'reveal' || UI.mode === 'end') return;
      if (k === 'escape') { if (UI.mode === 'map' && mapKind === 'border') return; if (UI.mode !== 'council' && UI.mode !== 'power') closePanels(); return; }
      if ((k === 'enter' || k === 'c') && UI.mode === 'play') { e.preventDefault(); UI.openChat(); return; }
      if (k === 'i' || k === 'b') { UI.mode === 'bag' ? closePanels() : (UI.mode === 'play' && UI.openBag('inv')); return; }
      if (UI.mode === 'chat') return;
      if (k === 'm') { UI.mode === 'map' && mapKind === 'view' ? closePanels() : (UI.mode === 'play' && UI.openMap('view')); return; }
      if (k === 'h' || k === '?') { UI.mode === 'help' ? closePanels() : (UI.mode === 'play' && UI.openHelp()); return; }
      if (UI.mode !== 'play') return;
      if (k === 'e') P.action(); else if (k === 'f') P.attack(); else if (k === ' ') { P.dodge(); e.preventDefault(); }
      else if (k === 'r') P.eat(); else if (k === 't' || k === 'v') roleAction(); else if (k === 'g') powerAction();
      if (k.indexOf('arrow') === 0) e.preventDefault();
    });
    window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', function () { keys = {}; });
  }
  function roleAction() {
    if (!G || !me || !me.alive || UI.mode !== 'play') return;
    if (me.camp === 'loups' && (G.phase === 'night' || me.form === 'wolf')) P.transform();
    else powerAction();
  }
  // pouvoir du rôle (core/powers.ts) : liste des cibles possibles, ou effet immédiat (hurlement)
  function powerAction() {
    if (!G || !me || !me.alive || UI.mode !== 'play' || !G.pw || !G.pw.can) return;
    if (!G.pw.tg) { P.power(-1); Sfx.play('growl'); return; }
    openPower('role');
  }
  function pollMove() {
    var mx = 0, mz = 0;
    if (keys.arrowleft || keys.q || keys.a) mx -= 1;
    if (keys.arrowright || keys.d) mx += 1;
    if (keys.arrowup || keys.z || keys.w) mz += 1;
    if (keys.arrowdown || keys.s) mz -= 1;
    if (mx || mz) { P.input.mx = mx; P.input.mz = mz; }
    else { P.input.mx = P.input.touchMx || 0; P.input.mz = P.input.touchMz || 0; }
    // clavier : on court par défaut et Maj maintenue fait marcher (réglage « Courir par défaut ») ; au tactile, le bord du joystick fait courir
    P.input.sprint = (mx || mz) && P.runDefault !== false ? !keys.shift : !!keys.shift;
  }

  // ---------- Toasts / bannières ----------
  UI.toast = function (t, k) {
    var d = document.createElement('div'); d.className = 'toast ' + (k || ''); d.textContent = t;
    el.toasts.appendChild(d);
    while (el.toasts.children.length > 4) el.toasts.removeChild(el.toasts.firstChild);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 3600);
  };
  UI.banner = function (t, sub) {
    el.banner.innerHTML = t + (sub ? '<small>' + sub + '</small>' : '');
    el.banner.classList.add('on'); bannerT = 3.2;
  };

  // ---------- Panneaux ----------
  function closeAllPanels() {
    ['bag', 'map', 'council', 'power', 'help', 'settings'].forEach(function (id) { el[id].classList.remove('on'); });
    if (el.cInput && document.activeElement === el.cInput) el.cInput.blur();
  }
  function closePanels() {
    if (UI.mode === 'bag' || UI.mode === 'map' || UI.mode === 'power' || UI.mode === 'chat' || UI.mode === 'help' || UI.mode === 'settings') Sfx.play('close');
    closeAllPanels();
    if (UI.mode === 'bag' || UI.mode === 'map' || UI.mode === 'power' || UI.mode === 'chat' || UI.mode === 'help' || UI.mode === 'settings') UI.mode = 'play';
    if (me && me.mapLock && UI.mode === 'play') { /* sécurité : ne jamais rester bloqué */ me.mapLock = false; }
  }
  // ---------- Aide : ma partie, mon rôle, les rôles, règles et commandes ----------
  var helpTab = 'game';
  UI.openHelp = function () {
    var inGame = !!(G && me && UI.mode === 'play');
    if (!inGame && (helpTab === 'game' || helpTab === 'me')) helpTab = 'rules';
    if (inGame) { closeAllPanels(); UI.mode = 'help'; }
    Sfx.play('open'); renderHelp(inGame); el.help.classList.add('on');
  };
  function renderHelp(inGame) {
    var tabs = (inGame ? [['game', '🧭 Ma partie'], ['me', '🎭 Mon rôle']] : []).concat([['roles', '📜 Les rôles'], ['rules', '📖 Règles et commandes']]);
    el.helpTabs.innerHTML = tabs.map(function (t) { return '<button class="chip' + (helpTab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('');
    each(el.helpTabs, '.chip', function (c) { c.onclick = function () { helpTab = c.getAttribute('data-t'); Sfx.play('click'); renderHelp(inGame); }; });
    el.helpBody.innerHTML = helpTab === 'rules' ? el.helpRules.innerHTML : helpTab === 'roles' ? helpRoles() : helpTab === 'me' ? helpMe() : helpGame();
    el.helpBody.scrollTop = 0;
  }
  function campTxt(c) { return c === 'loups' ? '🐺 camp des loups' : '🏡 camp du village'; }
  function helpGame() {
    var ph = G.phase, n = G.players.length, alive = G.players.filter(function (p) { return p.alive; }), dead = G.players.filter(function (p) { return !p.alive; });
    var wolves = Math.max(1, Math.min(Math.floor((n - 1) / 2), Math.round(n * G.cfg.wolfRatio)));
    var phName = ph === 'assembly' ? '🏡 Assemblée' : ph === 'day' ? '☀️ Jour ' + G.dayNum : ph === 'council' ? '⚖️ Conseil du jour ' + G.dayNum : '🌙 Nuit ' + G.dayNum;
    var next = ph === 'assembly' ? 'le premier jour' : ph === 'day' ? 'le Conseil' : ph === 'council' ? 'la nuit' : 'le jour ' + (G.dayNum + 1);
    var goal = me.camp === 'loups' ? 'Éliminer les villageois sans te faire démasquer, avec ta meute.' : 'Trouver et éliminer les ' + wolves + ' loup' + (wolves > 1 ? 's' : '') + ' avant la fin du jour ' + G.cfg.cycleLimit + '.';
    var h = '<p><b>' + phName + '</b> : encore ' + mmss(G.phaseT) + ' avant ' + next + '.</p>' +
      '<p><b>Ton objectif :</b> ' + goal + (me.camp === 'loups' ? ' Si personne n\'a gagné à la fin du jour ' + G.cfg.cycleLimit + ', les loups gagnent.' : ' Sinon, les loups gagnent.') + '</p>' +
      '<p><b>En vie :</b> ' + alive.length + ' sur ' + n + ' · <b>loups au départ :</b> ' + wolves + '</p>';
    if (dead.length) h += '<p><b>Morts :</b> ' + dead.map(function (p) { return esc(p.name); }).join(', ') + '</p>';
    var known = G.players.filter(function (p) { return p.id !== me.id && me.knows && me.knows[p.id]; });
    if (known.length) h += '<p><b>Ce que tu sais :</b> ' + known.map(function (p) { var k = me.knows[p.id]; return esc(p.name) + ' ' + (k === 'loup' ? '🐺 loup' : k === 'village' ? '🏡 innocent' : esc(D.ROLES[k] ? D.ROLES[k].icon + ' ' + D.ROLES[k].name : k)); }).join(', ') + '</p>';
    var tip = ph === 'assembly' ? 'Présente-toi dans le tchat et observe qui parle de quoi.' : ph === 'day' ? (G.phaseT < 60 ? 'Le Conseil approche : réfléchis à qui tu vas voter.' : 'Récolte, fabrique une armure et une épée, et garde un œil sur ceux qui s\'éloignent.') :
      ph === 'council' ? 'Vote pour le joueur le plus suspect, ou « Personne » si tu n\'as pas d\'indice.' : me.camp === 'loups' ? 'Transforme-toi (🐺) et chasse avec ta meute. À l\'aube, redeviens humain à l\'abri des regards.' : 'Reste en groupe ou au village jusqu\'à l\'aube.';
    return h + '<p><b>Conseil du moment :</b> ' + tip + '</p>';
  }
  function helpMe() {
    var r = D.ROLES[me.role];
    var h = '<p style="font-size:15px"><b>' + r.icon + ' ' + r.name + '</b> · ' + campTxt(me.camp) + '</p><p>' + esc(r.desc) + '</p>';
    if (ROLE_TIP[me.role]) h += '<p><b>Astuce :</b> ' + esc(ROLE_TIP[me.role]) + '</p>';
    if (POWER_HINT[me.role]) h += '<p><b>Ton pouvoir (✨) :</b> ' + esc(POWER_HINT[me.role]) + '</p>';
    if (me.camp === 'loups') {
      var pack = G.players.filter(function (p) { return p.id !== me.id && me.knows && me.knows[p.id] === 'loup'; });
      h += '<p><b>Ta meute :</b> ' + (pack.length ? pack.map(function (p) { return esc(p.name) + (p.alive ? '' : ' 💀'); }).join(', ') : 'tu chasses seul.') + '</p>';
      h += '<p>La nuit, transforme-toi (🐺) : tu es plus fort et plus rapide. Le jour, sous forme de loup, tu es affaibli.</p>';
    }
    return h;
  }
  function helpRoles() {
    var ids = Object.keys(D.ROLES), h = '';
    [['village', '🏡 Camp du village'], ['loups', '🐺 Camp des loups']].forEach(function (c) {
      h += '<div class="sect" style="margin-top:8px">' + c[1] + '</div>';
      ids.filter(function (id) { return D.ROLES[id].camp === c[0]; }).forEach(function (id) { var r = D.ROLES[id]; h += '<p><b>' + r.icon + ' ' + r.name + '</b> : ' + esc(r.desc) + '</p>'; });
    });
    return h;
  }
  UI.openBag = function (tab) {
    if (UI.mode !== 'play' || !me || !me.alive) return;
    closeAllPanels(); UI.mode = 'bag'; bagSel = null; if (tab === 'craft') craftCat = 'all'; renderBag(); el.bag.classList.add('on'); Sfx.play('open');
  };
  UI.openMap = function (kind) {
    if (!G || !me) return;
    if (UI.mode !== 'play' && kind !== 'border') return;
    if (UI.mode === 'bag' || UI.mode === 'power') closeAllPanels();
    mapKind = kind; UI.mode = 'map'; mapOpenAt = performance.now();
    el.mapTitle.textContent = kind === 'border' ? '🧭 Frontière de la zone' : '🗺️ Carte du monde';
    el.mapClose.textContent = kind === 'border' ? 'Rester ici' : 'Fermer';
    el.mapHint.textContent = kind === 'border' ? 'Tu es au bord de la zone. Touche une zone voisine en surbrillance dorée pour t\'y rendre.' : 'Zones découvertes. La Brume (☠) dévore les zones les plus éloignées du centre.';
    el.map.classList.add('on'); Sfx.play('open');
    requestAnimationFrame(drawMap);
  };
  UI.onResize = function () { if (UI.mode === 'map') drawMap(); };

  // ---------- Sac unifié : équipement | inventaire | fabrication ----------
  function tierDot(it) { var c = it.kind === 'armor' ? D.TIER_COLOR[it.tier] : it.kind === 'tool' ? D.TOOL_COLOR[it.tier] : null; return c === null ? '' : '<span class="tier" style="background:' + hex(c) + '"></span>'; }
  function durBar(g) { var r = g.dur / g.max; return '<div class="dur"><i style="width:' + Math.round(100 * r) + '%;background:' + (r < 0.25 ? '#ff5a4a' : r < 0.6 ? '#f6c453' : '#63d683') + '"></i></div>'; }
  function costHtml(cost) { var h = ''; for (var k in cost) { var have = Inv.count(me, k); h += '<span class="' + (have >= cost[k] ? 'y' : 'n') + '" data-tip="' + esc(itemTip(k) + '\nTu en as ' + have + ', il en faut ' + cost[k] + '.') + '">' + ico(k) + ' ' + Math.min(have, 99) + '/' + cost[k] + '</span>'; } return h; }
  function recipeVisible(r) {
    if (r.role) return r.role === me.role;     // potions : réservées à l'Herboriste
    if (r.place || r.fire) return true;
    var it = D.ITEMS[r.out];
    if (it.tier <= 0) return true;
    for (var k in r.cost) if (k !== 'bois' && Inv.count(me, k) > 0) return true;
    return false;
  }
  function renderBag() {
    var st = P.station(), i, h;
    el.forgeTag.innerHTML = (st.forge ? '<span class="tagS">⚒️ Forge à portée</span> ' : '') + (st.fire && !st.forge ? '<span class="tagS">🔥 Feu à portée</span>' : '');
    // --- équipement + stats
    var stt = R.statsOf(me);
    h = '<div class="sect">Équipement</div><div class="slots">';
    for (i = 0; i < 4; i++) {
      var q = me.equip[i];
      h += q ? '<div class="slot" data-u="' + i + '">' + D.ITEMS[q.id].icon + tierDot(D.ITEMS[q.id]) + durBar(q) + '</div>' : '<div class="slot empty"><span class="ph">' + D.SLOT_ICON[i] + '</span></div>';
    }
    var tt = function (t) { return ' data-tip="' + esc(t) + '"'; };
    h += '</div><div class="scroll"><div class="stats"><div' + tt('Tes points de vie maximum (armure et effets compris).') + '>❤️ PV <b>' + Math.round(stt.hp) + '</b></div><div' + tt('Part des dégâts que ton armure absorbe.') + '>🛡️ Défense <b>' + Math.round(stt.def * 100) + '%</b></div><div' + tt('Bonus ou malus de vitesse de course.') + '>👟 Vitesse <b>' + (stt.spd >= 0 ? '+' : '') + Math.round(stt.spd * 100) + '%</b></div>' +
      '<div' + tt('Bonus de dégâts de tes coups.') + '>💪 Force <b>+' + Math.round(stt.force * 100) + '%</b></div><div' + tt('Plus de butin dans les coffres et en minant.') + '>🍀 Chance <b>+' + Math.round(stt.luck * 100) + '%</b></div><div' + tt('Protection contre la chaleur et le feu.') + '>🔥 Feu <b>' + Math.round(stt.fire * 100) + '%</b></div>' +
      '<div' + tt('Jusqu\'où tu vois la nuit.') + '>👁️ Nuit <b>' + Math.round(26 + stt.vis * 1.4) + ' m</b></div><div' + tt('Dégâts d\'un coup, avec ton arme actuelle.') + '>⚔️ Dégâts <b>' + (Math.round(R.baseDmg(me) * R.dmgMult(G, me) * (1 + stt.force) * 10) / 10) + '</b></div>' +
      '<div' + tt('Ta meilleure hache : plus elle est bonne, plus tu coupes vite.') + '>🪓 Hache <b>' + toolName('hache') + '</b></div><div' + tt('Ta meilleure pioche : il en faut une assez bonne pour miner le fer, puis le diamant.') + '>⛏️ Pioche <b>' + toolName('pioche') + '</b></div><div' + tt('Ta meilleure épée : elle fixe tes dégâts.') + '>🗡️ Épée <b>' + toolName('epee') + '</b></div></div></div>';
    el.colEq.innerHTML = h;
    // --- inventaire
    h = '<div class="sect">Sac <span style="opacity:.7">' + me.inv.length + '/24</span></div><div class="scroll"><div class="inv">';
    for (i = 0; i < 24; i++) {
      var s = me.inv[i];
      if (!s) { h += '<div class="slot empty"></div>'; continue; }
      var it = D.ITEMS[s.id];
      h += '<div class="slot' + (bagSel === i ? ' sel' : '') + '" data-i="' + i + '" title="' + esc(it.name) + '">' + ico(s.id) + tierDot(it) + (it.stack === 1 ? durBar(s) : '<span class="n">' + s.n + '</span>') + '</div>';
    }
    h += '</div></div><div id="invDetail">';
    var g = me.inv[bagSel];
    if (g) {
      var it2 = D.ITEMS[g.id], acts = '';
      if (it2.stack === 1) {
        h += '<b>' + it2.icon + ' ' + esc(it2.name) + '</b><small>' + esc(it2.desc || '') + '<br>' + (it2.kind === 'armor' ? gearDesc(it2) : toolDesc(it2)) + ' · durabilité ' + g.dur + '/' + g.max + '</small>';
        if (it2.kind === 'armor') acts += '<button class="btn pri" data-a="equip">Équiper</button>';
        var rc = Inv.repairCost(g);
        if (rc) acts += '<button class="btn" data-a="repair"' + (D.needsForge(g.id) && !st.forge ? ' disabled title="Forge requise"' : '') + '>🔧 Réparer <span class="cost" style="display:inline-flex">' + costHtml(rc) + '</span></button>';
        var up = Inv.upgradeInfo(g);
        if (up) acts += '<button class="btn" data-a="upgrade"' + (!st.forge ? ' disabled title="Forge requise"' : '') + '>⬆️ ' + D.TIER_LABEL[D.ITEMS[up.to].tier] + ' <span class="cost" style="display:inline-flex">' + costHtml(up.cost) + '</span></button>';
        acts += '<button class="btn" data-a="drop">🗑️</button>';
      } else {
        h += '<b>' + ico(g.id) + ' ' + esc(it2.name) + ' ×' + (g.n || 1) + '</b><small>' + esc(it2.desc || '') + '</small>';
        if (it2.kind === 'food') acts += '<button class="btn pri" data-a="eat">Manger</button>';
        else if (it2.kind === 'potion') acts += '<button class="btn pri" data-a="eat">🧪 Boire</button>';
        acts += '<button class="btn" data-a="dropres">🗑️ Jeter 1</button>';
      }
      h += '<div class="acts">' + acts + '</div>';
    } else h += '<small style="margin:0">Touche un objet pour l\'utiliser, l\'équiper, le réparer ou l\'améliorer. Double-touche : action rapide.</small>';
    h += '</div>';
    el.colInv.innerHTML = h;
    // --- fabrication
    var cats = [['all', 'Tout'], ['ok', '✅ Faisable'], ['outils', '🛠️ Outils'], ['armure', '🛡️ Armure'], ['divers', '✨ Divers']].concat(me.role === 'herboriste' ? [['potions', '🧪 Potions']] : []);
    h = '<div class="sect">Fabrication</div><div class="chips">' + cats.map(function (c) { return '<button class="chip' + (craftCat === c[0] ? ' on' : '') + '" data-c="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div><div class="scroll" id="craftScroll">';
    var shown = 0, list = [];
    D.RECIPES.forEach(function (r) {
      if (!recipeVisible(r)) return;
      var needForge = r.forge && !st.forge, needFire = r.fire && !(st.fire || st.forge), pay = Inv.canPay(me, r.cost), ok = pay && !needForge && !needFire;
      if (craftCat === 'ok' ? !ok : (craftCat !== 'all' && r.cat !== craftCat)) return;
      list.push({ r: r, ok: ok, needForge: needForge, needFire: needFire });
    });
    if (craftCat === 'all') list.sort(function (a, b) { return (b.ok ? 1 : 0) - (a.ok ? 1 : 0); });
    list.forEach(function (o) {
      var r = o.r, out = r.out ? D.ITEMS[r.out] : null, name = r.label || out.name, icon = r.icon || out.icon, tip = out && out.desc ? out.desc : r.place === 'forge' ? 'Permet de forger et réparer loin du village.' : r.place === 'campfire' ? 'Cuit la viande et éclaire, pendant 4 minutes.' : '';
      h += '<div class="rec' + (o.ok ? ' ok' : '') + '"><div class="ic">' + icon + (out ? tierDot(out).replace('span', 'i').replace('/span', '/i').replace('class="tier" ', '') : '') + '</div><div class="t"><div>' + esc(name) + '</div>' + (tip ? '<div class="tipl">' + esc(tip) + '</div>' : '') + '<div class="cost">' + costHtml(r.cost) +
        (r.forge ? '<span class="' + (o.needForge ? 'n' : 'st') + '">⚒️ forge</span>' : r.fire ? '<span class="' + (o.needFire ? 'n' : 'st') + '">🔥 feu</span>' : '') + '</div></div>' +
        '<button class="btn' + (o.ok ? ' pri' : '') + '" data-r="' + r.id + '"' + (o.ok ? '' : ' disabled') + '>Créer</button></div>';
      shown++;
    });
    if (!shown) h += '<div style="color:var(--dim);font-size:12px;font-weight:600;padding:8px">Rien pour l\'instant. Ramasse des branches et des cailloux pour tes premiers outils.</div>';
    h += '<div style="color:var(--dim);font-size:11px;font-weight:600;padding:4px 2px">De nouvelles recettes apparaissent quand tu trouves de nouveaux matériaux.</div></div>';
    var sc = $('craftScroll'), keep = sc ? sc.scrollTop : 0;
    el.colCraft.innerHTML = h; $('craftScroll').scrollTop = keep;
    // --- interactions
    each(el.colInv, '[data-i]', function (c) {
      c.onclick = function () { var ix = +c.getAttribute('data-i'), now = performance.now(); if (bagSel === ix && now - lastTap < 380) quickUse(ix); else { bagSel = ix; lastTap = now; Sfx.play('click'); renderBag(); } };
    });
    each(el.colInv, '[data-a]', function (b) { b.onclick = function () { bagAct(b.getAttribute('data-a')); }; });
    each(el.colCraft, '[data-r]', function (b) { b.onclick = function () { craftAct(b.getAttribute('data-r')); }; });
    each(el.colCraft, '[data-c]', function (b) { b.onclick = function () { craftCat = b.getAttribute('data-c'); Sfx.play('click'); renderBag(); }; });
    // 1er toucher : ce que c'est ; 2e toucher (dans les 3 s) : on retire la pièce
    each(el.colEq, '[data-u]', function (b) {
      b.onclick = function () {
        var u = +b.getAttribute('data-u'), q = me.equip[u], now = performance.now(); if (!q) return;
        if (eqTap.u === u && now - eqTap.t < 3000) { eqTap.u = -1; LR.Tips.hide(); P.send({ t: 'unequip', slot: u }); return; }
        eqTap.u = u; eqTap.t = now; Sfx.play('click');
        var it = D.ITEMS[q.id];
        LR.Tips.show(b, it.icon + ' ' + it.name + ' : ' + gearDesc(it) + ', durabilité ' + q.dur + '/' + q.max + '.\nTouche encore pour la retirer.');
      };
    });
  }
  // texte de l'info-bulle d'un effet : nom, niveau, valeur réelle, durée et origine
  var FX_SRC = { 'loup-nuit': 'ta forme de loup, la nuit', 'loup-jour': 'ta forme de loup, le jour', traqueur: 'Loup traqueur', alpha: 'Loup alpha proche', masque: 'Loup masqué', doyen: 'Doyen', herboriste: 'Herboriste', mineur: 'Mineur', potion: 'potion', hurlement: 'hurlement de la meute', 'doyen-malediction': 'malédiction du Doyen', 'alpha-mort': 'mort du Loup alpha' };
  function fxTip(f) {
    var E = LR.Effects, d = E.DEFS[f.id], pct = Math.round(Math.abs(d.step) * f.lvl * 100);
    var desc = d.desc.replace(/\d+ %/, pct + ' %').replace(/ (et )?par niveau/, '');
    var src = String(f.src || ''), who = FX_SRC[src] || (src.indexOf('soin') === 0 ? 'soin de la Guérisseuse' : D.ROLES[src] ? D.ROLES[src].name : D.ITEMS[src] ? D.ITEMS[src].name : '');
    var when = f.t < 0 ? (who ? 'Tant que dure : ' + who + '.' : 'Effet permanent.') : f.t > 9000 ? 'Jusqu\'à la fin de la partie' + (who ? ' (' + who + ')' : '') + '.' : 'Encore ' + Math.ceil(f.t) + ' s' + (who ? ' (' + who + ')' : '') + '.';
    return d.icon + ' ' + d.name + ' ' + E.ROMAN[f.lvl] + ' : ' + desc + '.\n' + when;
  }
  function itemTip(id) { var it = D.ITEMS[id]; return it ? it.icon + ' ' + it.name + (it.desc ? ' : ' + it.desc : '') : id; }
  function each(root, sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  function quickUse(ix) {
    var g = me.inv[ix]; if (!g) return; var it = D.ITEMS[g.id]; bagSel = ix;
    if (it.kind === 'armor') bagAct('equip'); else if (it.kind === 'food') bagAct('eat'); else renderBag();
  }
  function toolName(type) { var g = Inv.bestTool(me, type); return g ? D.TOOL_LABEL[D.ITEMS[g.id].tier] : '—'; }
  function gearDesc(it) { var a = D.ARMOR_STATS[it.tier]; return 'Palier ' + D.TIER_LABEL[it.tier].toLowerCase() + ' (ensemble : +' + a.hp + ' PV, ' + Math.round(a.def * 100) + '% déf.)'; }
  function toolDesc(it) { return it.type === 'epee' ? 'Dégâts ' + D.SWORD_DMG[it.tier] : it.type === 'hache' ? 'Coupe ×' + D.TOOL_SPEED[it.tier] : 'Mine ×' + D.TOOL_SPEED[it.tier]; }
  // toutes les actions du sac partent vers l'hôte ; le sac se redessine quand l'inventaire revient (UI.onInv)
  function bagAct(a) {
    var g = me.inv[bagSel]; if (!g) return;
    P.send({ t: 'item', a: a === 'dropres' ? 'drop' : a, i: bagSel, id: g.id });
    if (a === 'equip' || a === 'drop') bagSel = null;
  }
  function craftAct(id) {
    var r = D.recipeById(id), res = Inv.canPay(me, r.cost);
    if (r.place) closePanels();
    P.send({ t: 'craft', id: id });
    if (!res) Sfx.play('error');
  }
  UI.onInv = function () { if (!me) return; if (bagSel !== null && !me.inv[bagSel]) bagSel = null; if (UI.mode === 'bag') renderBag(); };
  UI.onZone = function () { };

  // ---------- Carte du monde ----------
  function mapLayout() {
    var cv = el.mapc, w = cv.clientWidth, h = cv.clientHeight, zs = G.world.zones, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    zs.forEach(function (z) { minx = Math.min(minx, z.mx - z.mr); maxx = Math.max(maxx, z.mx + z.mr); miny = Math.min(miny, z.my - z.mr); maxy = Math.max(maxy, z.my + z.mr); });
    var pad = 28, sc = Math.min((w - pad * 2) / (maxx - minx), (h - pad * 2) / (maxy - miny));
    var ox = (w - (maxx - minx) * sc) / 2 - minx * sc, oy = (h - (maxy - miny) * sc) / 2 - miny * sc;
    return { w: w, h: h, sc: sc, ox: ox, oy: oy };
  }
  function drawMap() {
    if (!G || UI.mode !== 'map') return;
    var cv = el.mapc, dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight;
    if (!cw || !ch) { requestAnimationFrame(drawMap); return; }
    cv.width = cw * dpr; cv.height = ch * dpr;
    var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cw, ch);
    var L = mapLayout(), zs = G.world.zones, cur = G.viewZone, curZ = zs[cur], t = performance.now() / 1000;
    function X(z) { return z.mx * L.sc + L.ox; } function Y(z) { return z.my * L.sc + L.oy; }
    mapHit = [];
    // routes
    G.world.edges.forEach(function (e) {
      var a = zs[e[0]], b = zs[e[1]];
      if (!(a.known && b.known) || !(a.visited || b.visited)) return;
      var adj = (a.id === cur || b.id === cur);
      c.strokeStyle = adj ? 'rgba(245,196,81,.75)' : 'rgba(255,255,255,.22)'; c.lineWidth = adj ? 3 : 2;
      c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke();
    });
    zs.forEach(function (z) {
      if (!z.known) return;
      var x = X(z), y = Y(z), r = Math.max(15, z.mr * L.sc * 0.78), b1 = D.BIOMES[z.biome], adj = curZ.neighbors.indexOf(z.id) >= 0;
      var grad = c.createLinearGradient(x - r, y - r, x + r, y + r);
      if (z.biome2 && z.visited) { grad.addColorStop(0, b1.map); grad.addColorStop(0.5, b1.map); grad.addColorStop(0.5, D.BIOMES[z.biome2].map); grad.addColorStop(1, D.BIOMES[z.biome2].map); }
      else { grad.addColorStop(0, b1.map); grad.addColorStop(1, b1.map); }
      c.fillStyle = z.visited ? grad : 'rgba(120,130,150,.55)';
      c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
      c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,.45)'; c.stroke();
      if (z.brume) { c.fillStyle = 'rgba(70,95,70,.82)'; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill(); }
      else if (G.brumeNext.indexOf(z.id) >= 0) { c.setLineDash([5, 4]); c.strokeStyle = '#9fe08a'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r + 4, 0, 6.2832); c.stroke(); c.setLineDash([]); }
      if (adj && mapKind === 'border' && (!z.brume || curZ.brume)) { c.strokeStyle = 'rgba(245,196,81,' + (0.6 + 0.4 * Math.sin(t * 5)) + ')'; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r + 5, 0, 6.2832); c.stroke(); mapHit.push({ id: z.id, x: x, y: y, r: r + 10 }); }
      else if (adj) { c.strokeStyle = 'rgba(245,196,81,.55)'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r + 4, 0, 6.2832); c.stroke(); }
      if (z.id === cur) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r + 5 + Math.sin(t * 4) * 1.5, 0, 6.2832); c.stroke(); }
      c.font = Math.round(r * 0.95) + 'px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      c.fillText(z.brume ? '☠️' : z.visited ? b1.icon : '❓', x, y + 1);
      c.font = '600 11px system-ui'; c.fillStyle = '#f2f5fa'; c.shadowColor = '#000'; c.shadowBlur = 4;
      c.fillText(z.visited || z.id === 0 ? z.name : '???', x, y + r + 13); c.shadowBlur = 0;
      if (z.id === cur) { c.font = '700 11px system-ui'; c.fillStyle = '#ffe9a0'; c.fillText('Tu es ici', x, y - r - 9); }
      var nCh = G.chestSeen && G.chestSeen[z.id] ? Object.keys(G.chestSeen[z.id]).length : 0;     // coffres fermés déjà aperçus dans cette zone
      if (nCh) { c.font = '700 13px system-ui'; c.fillStyle = '#ffe07a'; c.shadowColor = '#000'; c.shadowBlur = 4; c.fillText('🎁' + (nCh > 1 ? '×' + nCh : ''), x + r * 0.78, y - r * 0.78); c.shadowBlur = 0; }
    });
  }
  function mapPick(e) {
    if (mapKind !== 'border' || UI.mode !== 'map') return null;
    var rc = el.mapc.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top, best = null;
    mapHit.forEach(function (h) { if (Math.hypot(h.x - x, h.y - y) < h.r && (!best || Math.hypot(h.x - x, h.y - y) < Math.hypot(best.x - x, best.y - y))) best = h; });
    return best ? best.id : null;
  }
  function travel(zid) {
    var z = G.world.zones[zid];
    mapKind = 'leaving';      // un second toucher pendant le fondu ne lance pas un deuxième voyage
    el.fade.style.opacity = 1; Sfx.play('travel');
    setTimeout(function () {
      closeAllPanels(); UI.mode = 'play';
      P.travelTo(zid);
      UI.toast('📍 ' + z.name, '');
      setTimeout(function () { el.fade.style.opacity = 0; }, 150);
    }, 320);
  }

  // ---------- Discussion : tchat de zone, assemblée et Conseil (même fenêtre) ----------
  function visible(l) {
    if (l.kind === 'meute') return me.camp === 'loups';
    if (l.zone < 0) return true;
    return l.zone === (me.alive ? me.zone : G.viewZone);
  }
  function renderCouncil(force) {
    var c = G.council, glob = R.globalChat(G), voting = !!c && G.phase === 'council';
    var key = (c ? Object.keys(c.votes).length + ':' + (c.votes[me.id] === undefined ? 'n' : 'v') + ':' + c.resolved : 'x') + ':' + G.seq + ':' + G.phase + ':' + me.zone + ':' + me.alive + ':' + packMode;
    var tm = voting ? (c.resolved ? 'Verdict…' : mmss(G.phaseT)) : G.phase === 'assembly' ? mmss(G.phaseT) : '';
    if (!force && key === lastCouncilKey) { el.cTimer.textContent = tm; return; }
    lastCouncilKey = key;
    var Z = G.world.zones[me.zone];
    el.cTitle.textContent = voting ? '⚖️ Conseil du village' : G.phase === 'assembly' ? '🏡 Assemblée du village' : '💬 Discussion';
    el.cScope.innerHTML = packMode ? '🐺 <b>Canal de la meute</b> — seuls les loups te lisent' : glob ? '🌍 <b>Tchat global</b> — tout le village t\'entend' : '📍 <b>Tchat de zone</b> — seuls les joueurs présents à ' + esc(Z.name) + ' t\'entendent';
    show(el.cClose, !voting); show(el.cAbst, voting);
    var counts = {}, k, maxV = 0, mine = c ? c.votes[me.id] : undefined, html = '';
    var mute = !!(c && c.nv && c.nv.indexOf(me.id) >= 0);     // le Simplet épargné ne vote plus
    if (voting) { for (k in c.votes) { var t = c.votes[k]; if (t >= 0) counts[t] = (counts[t] || 0) + 1; } if (c.bonus) for (k in c.bonus) counts[k] = (counts[k] || 0) + c.bonus[k]; for (k in counts) maxV = Math.max(maxV, counts[k]); }
    G.players.forEach(function (p) {
      if (!p.alive) return;
      var kn = me.knows && me.knows[p.id], seen = me.sawWolf && me.sawWolf[p.id];
      var info = p.id === me.id ? 'Toi' : (kn === 'loup' && me.camp === 'loups') ? '🐺 ta meute' : (kn === 'loup' || seen) ? '🐺 loup (vu)' : kn === 'village' ? '🏡 innocent (vu)' : '';
      var here = glob || p.id === me.id || (p.zone === me.zone && p.transit <= 0);
      var can = voting && p.id !== me.id && me.alive && mine === undefined && !c.resolved && !mute;
      html += '<div class="pl' + (voting && counts[p.id] && counts[p.id] === maxV ? ' top' : '') + (here ? '' : ' far') + '"><span class="sw" style="background:' + hex(D.LOOK_COLORS[p.color]) + '"></span><div class="nm">' + esc(p.name) + '<small>' + D.LOOK_NAMES[p.color] + ' · ' + D.HAT_NAMES[p.hat] + (info ? ' · ' + info : '') + (here ? '' : ' · hors de portée') + '</small></div>' +
        (voting ? '<span class="vc">' + (counts[p.id] || '') + '</span>' : '') +
        (p.id !== me.id && me.alive ? '<button class="btn" data-acc="' + p.id + '" title="Accuser" style="padding:5px 8px">📣</button><button class="btn" data-vch="' + p.id + '" title="Se porter garant" style="padding:5px 8px">🤝</button>' : '') +
        (can ? '<button class="btn pri" data-vote="' + p.id + '" style="padding:5px 10px">Voter</button>' : (voting && mine === p.id ? '<span style="color:var(--gold)">✔</span>' : '')) + '</div>';
    });
    if (voting && c.bonus) for (k in c.bonus) if (G.players[k]) html = '<div style="font-size:12.5px;margin-bottom:6px">📯 Le Crieur a désigné <b>' + esc(G.players[k].name) + '</b> : ' + c.bonus[k] + ' voix d\'office.</div>' + html;
    if (voting && mute) html = '<div style="font-size:12.5px;margin-bottom:6px">🤪 Tu as été épargné : tu ne votes plus.</div>' + html;
    if (voting && mine !== undefined) html = '<div style="font-size:12.5px;margin-bottom:6px;color:var(--gold);font-weight:800">Ton vote : ' + (mine >= 0 ? esc(G.players[mine].name) : 'personne') + '</div>' + html;
    el.cList.innerHTML = html;
    el.cAbst.disabled = !me.alive || mine !== undefined || (c && c.resolved) || mute;
    each(el.cList, '[data-vote]', function (b) { b.onclick = function () { P.send({ t: 'vote', id: +b.getAttribute('data-vote') }); }; });
    each(el.cList, '[data-acc]', function (b) { b.onclick = function () { sayAbout('J\'accuse ', +b.getAttribute('data-acc'), ' !'); }; });
    each(el.cList, '[data-vch]', function (b) { b.onclick = function () { sayAbout('Je me porte garant de ', +b.getAttribute('data-vch'), '.'); }; });
    var log = '', n = 0, i;
    for (i = G.log.length - 1; i >= 0 && n < 60; i--) {
      var l = G.log[i]; if (!visible(l)) continue; n++;
      var who = l.from >= 0 ? '<b style="color:' + hex(D.LOOK_COLORS[G.players[l.from].color]) + '">' + esc(G.players[l.from].name) + (l.from === me.id ? ' (toi)' : '') + '</b> ' : '';
      log = '<div class="m ' + l.kind + '">' + (l.zone >= 0 && l.kind !== 'sys' ? '<i>📍</i>' : '') + who + esc(l.text) + '</div>' + log;
    }
    var stick = el.cLog.scrollHeight - el.cLog.scrollTop - el.cLog.clientHeight < 40;
    el.cLog.innerHTML = log || '<div style="opacity:.6">Rien à signaler pour l\'instant.</div>'; if (stick || force) el.cLog.scrollTop = el.cLog.scrollHeight;
    el.cTimer.textContent = tm;
    el.cInput.disabled = el.cSend.disabled = !me.alive; el.cInput.placeholder = me.alive ? (packMode ? 'Message à la meute…' : glob ? 'Parle au village…' : 'Parle aux joueurs de la zone…') : 'Les morts ne parlent pas.';
    show(el.cPack, me.camp === 'loups' && me.alive && G.phase === 'night'); el.cPack.classList.toggle('on', packMode);
    if (G.phase !== 'night') packMode = false;
  }
  function sayAbout(a, id, b) { var t = G.players[id]; if (t && t.alive) { P.send({ t: 'say', text: a + t.name + b }); Sfx.play('pick', 0.6); } }
  function said(r) { if (r === 'alone') UI.toast('Personne ne t\'entend dans cette zone.', 'warn'); else if (r === false) Sfx.play('error'); else Sfx.play('pick', 0.6); renderCouncil(true); }
  function sendChat(txt) {
    txt = (txt === undefined ? el.cInput.value : txt).trim(); if (!txt || !G || !me.alive) return;
    P.send({ t: packMode && G.phase === 'night' ? 'pack' : 'say', text: txt.slice(0, 140) }); Sfx.play('pick', 0.6);
    el.cInput.value = '';
  }
  UI.openChat = function () {
    if (!G || !me || (UI.mode !== 'play' && UI.mode !== 'chat')) return;
    if (UI.mode === 'chat') return;
    closeAllPanels(); UI.mode = 'chat'; lastCouncilKey = ''; el.council.classList.add('on'); renderCouncil(true); Sfx.play('open');
    if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) setTimeout(function () { try { el.cInput.focus(); } catch (e) { } }, 60);
  };
  function openCouncil() {
    if (!me.alive) return;
    if (UI.mode === 'map' && mapKind === 'border') P.returnFromBorder();
    closeAllPanels(); UI.mode = 'council'; lastCouncilKey = ''; packMode = false;
    el.council.classList.add('on'); renderCouncil(true);
  }

  // ---------- Pouvoirs : voyante / chasseur / accusation ----------
  function openPower(kind) {
    if (!G || !me) return;
    if (kind === 'role' && (UI.mode !== 'play' || !G.pw || !G.pw.can || !me.alive)) return;
    closeAllPanels(); UI.mode = 'power'; powerKind = kind;
    el.powerTitle.textContent = kind === 'role' ? G.pw.i + ' ' + G.pw.n : kind === 'hunter' ? '🏹 Dernier tir du chasseur' : '📣 Accuser un joueur';
    el.powerHint.textContent = kind === 'role' ? (POWER_HINT[me.role] || '') : kind === 'hunter' ? 'Tu es mort. Choisis ta cible : 60 % de chances de la tuer, 30 % de la blesser gravement, 10 % de la rater.' : 'Les autres villageois risquent de te suivre… ou de te soupçonner.';
    show(el.powerChat, kind === 'hunter'); lastPowerLog = '';
    renderPower(); renderPowerLog(); el.power.classList.add('on'); Sfx.play('open');
  }
  // Chasseur mort : le tchat reste lisible sous la liste des cibles, avec le temps restant pour tirer
  var lastPowerLog = '';
  function renderPowerLog() {
    if (powerKind !== 'hunter') return;
    var left = G.hunter && G.hunter.t !== undefined ? Math.max(0, Math.ceil(G.hunter.t)) : -1;
    el.powerHint.textContent = 'Tu es mort. Choisis ta cible : 60 % de chances de la tuer, 30 % de la blesser gravement, 10 % de la rater.' + (left >= 0 ? ' Il te reste ' + left + ' s, sinon le tir part au hasard.' : '');
    var log = '', n = 0, i;
    for (i = G.log.length - 1; i >= 0 && n < 30; i--) {
      var l = G.log[i]; if (!visible(l) || l.kind === 'vote') continue; n++;
      var who = l.from >= 0 ? '<b style="color:' + hex(D.LOOK_COLORS[G.players[l.from].color]) + '">' + esc(G.players[l.from].name) + (l.from === me.id ? ' (toi)' : '') + '</b> ' : '';
      log = '<div class="m ' + l.kind + '">' + (l.zone >= 0 && l.kind !== 'sys' ? '<i>📍</i>' : '') + who + esc(l.text) + '</div>' + log;
    }
    if (log === lastPowerLog) return;
    lastPowerLog = log;
    el.powerLog.innerHTML = log || '<div style="opacity:.6">Rien à signaler pour l\'instant.</div>'; el.powerLog.scrollTop = el.powerLog.scrollHeight;
  }
  function renderPower() {
    var h = '';
    G.players.forEach(function (p) {
      if (!p.alive || p.id === me.id) return;
      if (powerKind === 'role' && (!G.pw || !G.pw.tg || G.pw.tg.indexOf(p.id) < 0)) return;     // seulement les cibles permises (rencontrées, assez proches…)
      var kn = me.knows && me.knows[p.id], info = kn === 'loup' ? ' · 🐺 loup' : kn === 'village' ? ' · 🏡 innocent' : '';
      h += '<div class="pl"><span class="sw" style="background:' + hex(D.LOOK_COLORS[p.color]) + '"></span><div class="nm">' + esc(p.name) + '<small>' + D.LOOK_NAMES[p.color] + ' · ' + D.HAT_NAMES[p.hat] + info + '</small></div><button class="btn pri" data-p="' + p.id + '">Choisir</button></div>';
    });
    el.powerList.innerHTML = h || '<div style="opacity:.7">' + (powerKind === 'role' ? 'Personne pour l\'instant : ' + (POWER_EMPTY[me.role] || 'aucune cible possible.') : 'Personne.') + '</div>';
    Array.prototype.forEach.call(el.powerList.querySelectorAll('[data-p]'), function (b) {
      b.onclick = function () {
        var id = +b.getAttribute('data-p');
        if (powerKind === 'role') { P.power(id); Sfx.play('vision'); }
        else if (powerKind === 'hunter') { Sfx.play('shot'); P.send({ t: 'shoot', id: id }); }
        else sayAbout('J\'accuse ', id, ' !');
        closeAllPanels(); UI.mode = 'play';
      };
    });
  }

  // ---------- Événements du jeu ----------
  UI.onPhase = function (ph) {
    if (!G) return;
    if (ph === 'council') { Sfx.play('bell'); UI.banner('⚖️ Conseil du village', G.dayNum === 1 ? 'Premier soir : tu peux voter « Personne »' : 'Désigne un suspect avant la fin du temps'); openCouncil(); }
    else {
      if (UI.mode === 'council') { el.council.classList.remove('on'); UI.mode = 'play'; }
      if (ph === 'night') Sfx.play('night'); else Sfx.play('day');
      if (ph === 'night') UI.banner('🌙 La nuit tombe', me && me.camp === 'loups' ? 'Appuie sur 🐺 pour te transformer' : 'Reste groupé… ou cache-toi');
      else if (G.dayNum === 1) UI.banner('☀️ Les portes sont ouvertes', 'Équipe-toi avant la première nuit');
      else UI.banner('☀️ Jour ' + G.dayNum, me && me.form === 'wolf' ? 'Tu es affaibli : fuis et redeviens humain (🧑)' : 'Le soleil se lève');
    }
  };
  UI.onCouncilResult = function (id) { Sfx.play('verdict'); if (UI.mode === 'council') renderCouncil(true); };
  UI.onBrume = function (zones) {
    Sfx.play('brume'); UI.banner('🌫️ La Brume avance', zones.length + ' zone(s) englouties');
    if (me && me.alive && zones.indexOf(G.viewZone) >= 0) UI.toast('☠️ La Brume engloutit cette zone ! Fuis vers le centre !', 'alert');
  };
  UI.onDeath = function (cause) {
    if (!me) return;
    closeAllPanels(); if (UI.mode !== 'end') UI.mode = 'play';
    var t = { night: 'Dévoré(e) par un loup-garou', vote: 'Condamné(e) par le village', hunter: 'Abattu(e) par le chasseur', other: 'Tu as succombé' }[cause] || 'Tu es mort(e)';
    UI.banner('💀 ' + t, 'Tu observes maintenant la partie');
  };
  UI.onOver = function () {
    clearTimeout(endTimer);
    endTimer = setTimeout(showEnd, 2600);
  };
  // ---------- Écran de fin : résumé, frise jour par jour, votes, rôles ----------
  var endTab = 'sum';
  function showEnd() {
    if (!G || !G.over) return;
    closeAllPanels(); UI.mode = 'end'; endTab = 'sum';
    var win = (G.over.winner === 'village') === (me.camp === 'village'); Sfx.play(win ? 'win' : 'lose');
    renderEnd(win);
    el.end.classList.add('on'); show(el.hud, false);
  }
  function pName(id) { var p = G.players[id]; return p ? '<b style="color:' + hex(D.LOOK_COLORS[p.color]) + '">' + esc(p.name) + '</b>' + (id === me.id ? ' (toi)' : '') : '?'; }
  function pRole(id) { var r = D.ROLES[G.players[id].role]; return r.icon + ' ' + r.name; }
  function pWho(id) { return pName(id) + ' <span class="dim">' + pRole(id) + '</span>'; }
  function isWolf(id) { return G.players[id] && G.players[id].camp === 'loups'; }
  function deathTxt(d) {
    if (d.cause === 'vote') return 'condamné par le village';
    if (d.cause === 'hunter') return 'abattu par le Chasseur' + (d.by >= 0 ? ' ' + pName(d.by) : '');
    if (d.by >= 0) return (isWolf(d.by) && !isWolf(d.id) ? 'dévoré par ' : 'tué par ') + pName(d.by);
    return d.ph === 'night' ? 'mort dans la nuit' : 'emporté par la Brume ou la lave';
  }
  function tally(c) {
    var n = {}, none = 0;
    c.votes.forEach(function (v) { if (v[1] >= 0) n[v[1]] = (n[v[1]] || 0) + 1; else none++; });
    if (c.bonus) for (var k in c.bonus) n[k] = (n[k] || 0) + c.bonus[k];
    return { n: n, none: none };
  }
  // titres de fin de partie : un par catégorie, seulement s'il y a de quoi
  function awards(S) {
    var out = [], ids = G.players.map(function (p) { return p.id; });
    var onW = {}, onV = {}, got = {}, kills = {}, wkills = {};
    S.councils.forEach(function (c) { c.votes.forEach(function (v) { if (v[1] < 0) return; if (isWolf(v[1])) onW[v[0]] = (onW[v[0]] || 0) + 1; else onV[v[0]] = (onV[v[0]] || 0) + 1; got[v[1]] = (got[v[1]] || 0) + 1; }); });
    S.deaths.forEach(function (d) { if (d.by < 0 || d.cause === 'vote') return; kills[d.by] = (kills[d.by] || 0) + 1; if (isWolf(d.id) && !isWolf(d.by)) wkills[d.by] = (wkills[d.by] || 0) + 1; });
    function best(score, filter, min) { var b = -1, bv = min - 1; ids.forEach(function (i) { if (filter && !filter(i)) return; var v = score(i); if (v > bv) { bv = v; b = i; } }); return b; }
    var a = best(function (i) { return (onW[i] || 0) * 10 - (onV[i] || 0); }, function (i) { return !isWolf(i) && onW[i]; }, 1);
    if (a >= 0) out.push(['🔍', 'Fin limier', pName(a) + ' a voté ' + onW[a] + ' fois contre un loup.']);
    a = best(function (i) { return kills[i] || 0; }, isWolf, 1);
    if (a >= 0) out.push(['🩸', 'Prédateur', pName(a) + ' a fait ' + kills[a] + ' victime' + (kills[a] > 1 ? 's' : '') + '.']);
    a = best(function (i) { return wkills[i] || 0; }, null, 1);
    if (a >= 0) out.push(['🗡️', 'Tueur de loups', pName(a) + ' a abattu ' + wkills[a] + ' loup' + (wkills[a] > 1 ? 's' : '') + '.']);
    var dayOf = {}; S.deaths.forEach(function (d) { dayOf[d.id] = d.day; });
    a = best(function (i) { return (dayOf[i] || 99) * 10 - (got[i] || 0); }, function (i) { return isWolf(i) && S.councils.length >= 2 && (got[i] || 0) <= 1; }, -1e9);
    if (a >= 0) out.push(['🎭', 'Maître du bluff', pName(a) + ' n\'a reçu ' + ((got[a] || 0) ? 'qu\'une voix' : 'aucune voix') + ' de toute la partie.']);
    a = best(function (i) { return onV[i] || 0; }, function (i) { return !isWolf(i); }, 2);
    if (a >= 0) out.push(['🐑', 'Mauvaise pioche', pName(a) + ' a voté ' + onV[a] + ' fois contre un innocent.']);
    return out;
  }
  function renderEnd(win) {
    var S = G.story, tabs = [['sum', 'Résumé'], ['line', 'Jour par jour'], ['votes', 'Votes'], ['roles', 'Rôles']];
    if (!S) tabs = [['roles', 'Rôles']];
    if (!S) endTab = 'roles';
    var h = '<div style="font-size:46px;line-height:1">' + (win ? '🏆' : '😔') + '</div><h2 style="margin:2px 0">' + (win ? 'Victoire !' : 'Défaite') + '</h2>' +
      '<p style="margin:0 0 8px"><span class="tag ' + (G.over.winner === 'village' ? 'v' : 'w') + '">' + (G.over.winner === 'village' ? 'Le village gagne' : 'Les loups-garous gagnent') + '</span><br>' + esc(G.over.reason) + '</p>' +
      '<div class="seg" id="endTabs" style="justify-content:center;margin-bottom:8px">' + tabs.map(function (t) { return '<button class="chip' + (endTab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="endBody">' + endBody(S) + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn pri" id="bAgain" style="flex:1;padding:12px">Rejouer</button><button class="btn" id="bMenu" style="flex:1;padding:12px">Menu</button></div>';
    el.endCard.innerHTML = h;
    each(el.endCard, '#endTabs .chip', function (c) { c.onclick = function () { endTab = c.getAttribute('data-t'); Sfx.play('click'); renderEnd(win); }; });
    $('bAgain').onclick = function () { hooks.again && hooks.again(); };
    $('bMenu').onclick = function () { UI.showMenu(); };
  }
  function endBody(S) {
    var h = '';
    if (endTab === 'roles' || !S) {
      return G.players.map(function (p) {
        var r = D.ROLES[p.role], d = S ? S.deaths.filter(function (x) { return x.id === p.id; })[0] : null;
        return '<div class="pl' + (p.alive ? '' : ' dead') + '"><span class="sw" style="background:' + hex(D.LOOK_COLORS[p.color]) + '"></span><div class="nm">' + esc(p.name) + (p.id === me.id ? ' (toi)' : '') +
          (d ? '<small>' + (d.ph === 'night' ? 'nuit ' : 'jour ') + d.day + ' : ' + deathTxt(d).replace(/<[^>]+>/g, '') + '</small>' : '') + '</div><span>' + r.icon + ' ' + r.name + '</span><span>' + (p.alive ? '❤️' : '💀') + '</span></div>';
      }).join('');
    }
    if (endTab === 'sum') {
      var myD = S.deaths.filter(function (x) { return x.id === me.id; })[0], role = D.ROLES[me.role];
      h += '<p>Tu étais ' + role.icon + ' <b>' + role.name + '</b> (' + (me.camp === 'loups' ? 'camp des loups' : 'camp du village') + '). ' +
        (myD ? 'Tu es mort' + (myD.ph === 'night' ? ' la nuit ' : ' le jour ') + myD.day + ', ' + deathTxt(myD) + '.' : 'Tu as survécu jusqu\'au bout.') + '</p>';
      h += '<p class="dim">' + G.dayNum + ' jour' + (G.dayNum > 1 ? 's' : '') + ' · ' + G.stats.kills + ' victime(s) des loups · ' + G.stats.executed + ' exécution(s)</p>';
      var wolves = G.players.filter(function (p) { return p.camp === 'loups'; });
      h += '<p>Les loups : ' + wolves.map(function (p) { return pWho(p.id) + (p.alive ? '' : ' 💀'); }).join(', ') + '.</p>';
      var aw = awards(S);
      if (aw.length) h += '<div class="sect" style="margin-top:6px">Titres</div>' + aw.map(function (x) { return '<div class="pl"><span style="font-size:20px">' + x[0] + '</span><div class="nm">' + x[1] + '<small>' + x[2] + '</small></div></div>'; }).join('');
      return h;
    }
    if (endTab === 'line') {
      for (var d = 1; d <= G.dayNum; d++) {
        var dd = S.deaths.filter(function (x) { return x.day === d; }), c = S.councils.filter(function (x) { return x.day === d; })[0];
        var dayD = dd.filter(function (x) { return x.ph === 'day' || x.ph === 'assembly'; }), coD = dd.filter(function (x) { return x.ph === 'council' && x.cause !== 'vote'; }), niD = dd.filter(function (x) { return x.ph === 'night'; });
        h += '<div class="sect">☀️ Jour ' + d + '</div>' + (dayD.length ? dayD.map(function (x) { return '<div>💀 ' + pWho(x.id) + ' : ' + deathTxt(x) + '.</div>'; }).join('') : '<div class="dim">Pas de mort dans la journée.</div>');
        if (c) {
          var t = tally(c);
          h += '<div>⚖️ ' + (c.result >= 0 ? 'Le Conseil condamne ' + pWho(c.result) + ' (' + (t.n[c.result] || 0) + ' voix).' : 'Le Conseil ne condamne personne.') + '</div>';
          h += coD.map(function (x) { return '<div>💀 ' + pWho(x.id) + ' : ' + deathTxt(x) + '.</div>'; }).join('');
        }
        if (niD.length || d < G.dayNum || G.phase === 'night') h += '<div class="sect">🌙 Nuit ' + d + '</div>' + (niD.length ? niD.map(function (x) { return '<div>💀 ' + pWho(x.id) + ' : ' + deathTxt(x) + '.</div>'; }).join('') : '<div class="dim">Personne n\'est mort cette nuit.</div>');
      }
      return '<div class="endLine">' + h + '</div>';
    }
    // votes : pour chaque Conseil, qui a voté contre qui
    if (!S.councils.length) return '<p class="dim">Aucun Conseil n\'a eu lieu.</p>';
    S.councils.forEach(function (c) {
      var by = {}, t = tally(c);
      c.votes.forEach(function (v) { (by[v[1]] = by[v[1]] || []).push(v[0]); });
      var keys = Object.keys(by).map(Number).sort(function (x, y) { return (by[y].length + (c.bonus && c.bonus[y] || 0)) - (by[x].length + (c.bonus && c.bonus[x] || 0)); });
      h += '<div class="sect">⚖️ Conseil du jour ' + c.day + (c.result >= 0 ? ' : ' + pName(c.result) + ' condamné' : ' : personne') + '</div>';
      keys.forEach(function (k) {
        h += '<div class="vrow">' + (k >= 0 ? pWho(k) + (isWolf(k) ? ' 🐺' : '') : '<b>Personne</b>') + ' <span class="vc">' + (k >= 0 ? t.n[k] : t.none) + '</span> ← ' + by[k].map(pName).join(', ') + (k >= 0 && c.bonus && c.bonus[k] ? ' + 📯 ' + c.bonus[k] + ' voix du Crieur' : '') + '</div>';
      });
    });
    return '<div class="endLine">' + h + '<p class="dim" style="margin-top:6px">🐺 : la personne visée était un loup.</p></div>';
  }

  // ---------- HUD ----------
  function updateFeed(dt) {
    var i, l;
    for (i = 0; i < G.log.length; i++) {
      l = G.log[i];
      if (l.id <= lastLogId) continue;
      lastLogId = l.id;
      if (!visible(l)) continue;
      if (l.kind === 'vote') { if (UI.mode === 'council') Sfx.play('vote', 0.7, 0.05); if (G.phase !== 'council') continue; }
      else if (l.kind === 'chat' && l.from !== me.id) Sfx.play('pick', 0.25, 0.3);
      var d = document.createElement('div'); d.className = 'l ' + (l.kind || 'chat');
      d.innerHTML = (l.from >= 0 ? '<b style="color:' + hex(D.LOOK_COLORS[G.players[l.from].color]) + '">' + esc(G.players[l.from].name) + '</b> ' : '') + esc(l.text);
      el.feed.appendChild(d); feedItems.push({ e: d, t: 16 });
      while (feedItems.length > 7) { var o = feedItems.shift(); if (o.e.parentNode) o.e.parentNode.removeChild(o.e); }
    }
    feedItems = feedItems.filter(function (f) {
      f.t -= dt; if (f.t < 1.2) f.e.style.opacity = Math.max(0, f.t / 1.2);
      if (f.t <= 0) { if (f.e.parentNode) f.e.parentNode.removeChild(f.e); return false; } return true;
    });
  }
  // Mini-guide : un conseil à la fois sous la barre de vie ; le toucher le masque jusqu'au lendemain.
  var guideEl = null, guideId = '', guideHid = {};
  function updateGuide() {
    if (!guideEl) {
      guideEl = document.getElementById('guide'); if (!guideEl) return;
      guideEl.addEventListener('click', function (ev) { ev.stopPropagation(); if (guideId) { guideHid[guideId] = G.dayNum; Sfx.play('close'); guideId = ''; guideEl.classList.add('hidden'); } });
    }
    var hid = {}; for (var id in guideHid) if (guideHid[id] === G.dayNum) hid[id] = true;
    var arm = R.tiersOf(me).reduce(function (a, b) { return Math.max(a, b); }, -1);
    var tip = UI.mode === 'play' ? pickTip({ phase: G.phase, phaseT: G.phaseT, nightLen: G.cfg.nightLen, dayNum: G.dayNum, camp: me.camp, wolf: me.form === 'wolf', alive: me.alive,
      hp: me.hp, maxHp: me.maxHp, armorTier: arm, hasWeapon: !!Inv.bestTool(me, 'epee'), hasFood: !!Inv.bestFood(me) }, hid) : null;
    var nid = tip ? tip.id : '';
    if (nid === guideId) return;
    guideId = nid; guideEl.textContent = tip ? '💡 ' + tip.text : '';
    guideEl.classList.toggle('hidden', !tip); guideEl.classList.remove('new'); if (tip) { void guideEl.offsetWidth; guideEl.classList.add('new'); }
  }

  function updateHud(dt, force) {
    if (!G || !me) return;
    var H = P.hud, st = R.statsOf(me), ph = G.phase;
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) el.banner.classList.remove('on'); }
    updateFeed(dt);
    hudAcc += dt; if (hudAcc < 0.08 && !force) return; hudAcc = 0;
    var role = D.ROLES[me.role];
    el.roleChip.textContent = role.icon + ' ' + role.name + (me.form === 'wolf' ? ' · 🐺 loup' : '') + (me.alive ? '' : ' · 💀');
    if (UI._tipRole !== me.role) { UI._tipRole = me.role; el.roleChip.setAttribute('data-tip', role.icon + ' ' + role.name + ' (camp ' + (me.camp === 'loups' ? 'des loups' : 'du village') + ') : ' + role.desc + (ROLE_TIP[me.role] ? '\nAstuce : ' + ROLE_TIP[me.role] : '')); }
    var hpr = Math.max(0, me.hp / me.maxHp); el.hpFill.style.width = 100 * hpr + '%'; el.hpLag.style.width = 100 * hpr + '%'; el.hpBar.classList.toggle('low', me.alive && hpr < 0.3);
    el.hpTxt.textContent = '❤ ' + Math.ceil(me.hp) + ' / ' + Math.round(me.maxHp);
    el.stFill.style.width = Math.max(0, Math.min(100, 100 * (me.stamina || 0) / (H.maxStam || st.endu))) + '%'; el.stBar.classList.toggle('winded', !!H.winded && me.alive);
    var wp = Inv.bestTool(me, 'epee');
    updateGuide();
    el.statTxt.textContent = '🛡 ' + Math.round(st.def * 100) + '%  ·  ' + (me.form === 'wolf' ? '🐾 ' + (ph === 'night' ? '+20 %' : '−30 %') : wp ? D.ITEMS[wp.id].icon + ' ' + D.TOOL_LABEL[D.ITEMS[wp.id].tier] : '✊ poings');
    var nm = ph === 'assembly' ? '🏡 Assemblée' : ph === 'day' ? '☀️ Jour ' + G.dayNum : ph === 'council' ? '⚖️ Conseil' : '🌙 Nuit ' + G.dayNum;
    el.phaseTxt.textContent = nm + ' · ' + mmss(G.phaseT);
    if (UI._tipPh !== ph) { UI._tipPh = ph; el.phaseTxt.setAttribute('data-tip', PHASE_TIP[ph] || ''); }
    var soon = G.phaseT < 15 && ph !== 'council' && ph !== 'assembly'; el.phaseTxt.classList.toggle('soon', soon); if (soon && !lastPhaseSoon && ph === 'day') Sfx.play('vote'); lastPhaseSoon = soon;
    var Z = G.world.zones[G.viewZone];
    el.zoneTxt.textContent = D.BIOMES[Z.biome].icon + ' ' + Z.name + ' · ' + Z.sizeLabel + (Z.brume ? ' · ☠️ BRUME' : '') + ' · ' + G.players.filter(function (p) { return p.alive; }).length + '/' + G.n + ' en vie';
    // alertes
    var w = '';
    if (Z.brume) w = '☠️ La Brume te ronge : quitte la zone !';
    else if (H.heat) w = '🔥 Chaleur extrême !';
    else if (H.swimming) w = '🌊 Tu nages';
    else if (H.border && me.alive) w = '🧭 Frontière proche';
    else if (G.brumeNext && G.brumeNext.indexOf(G.viewZone) >= 0) w = '⚠️ Cette zone sera engloutie à l\'aube !';
    el.warn.textContent = w;
    el.vig.className = me.hurtFlash > 0 ? 'hurt' : Z.brume ? 'brume' : H.heat ? 'heat' : (me.alive && hpr < 0.3) ? 'low' : (ph === 'night' && me.form !== 'wolf') ? 'night' : '';
    // contexte / progression
    var ctxOn = me.alive && UI.mode === 'play' && H.label;
    el.ctx.style.display = ctxOn ? 'block' : 'none';
    if (ctxOn) { el.ctx.textContent = H.label; el.ctx.className = H.labelOk ? '' : 'bad'; }
    var lb = ctxOn ? H.label : '', ic = !lb ? '✋' : lb.indexOf('Couper') === 0 || lb.indexOf('Arbre') === 0 ? '🪓' : lb.indexOf('Miner') === 0 || lb.indexOf('pioche') > 0 ? '⛏️' : lb.indexOf('Cueillir') === 0 ? '🫐' : lb.indexOf('Ouvrir') === 0 ? '🎁' : lb.indexOf('Fouiller') === 0 ? '🪦' : lb.indexOf('forge') > 0 ? '⚒️' : lb.indexOf('feu') > 0 ? '🔥' : '✋';
    if (el.bAct.textContent !== ic) el.bAct.textContent = ic;
    el.bAct.classList.toggle('ready', !!ctxOn && H.labelOk && !(H.gather > 0.01));
    var fc = Inv.count(me, 'viande_cuite') + Inv.count(me, 'baie') + Inv.count(me, 'viande_crue'); el.eatN.textContent = fc; el.bEat.style.opacity = fc ? 1 : 0.4;
    el.bDodge.style.opacity = (me.stamina || 0) < 22 ? 0.4 : 1;
    // effets actifs (bonus et malus)
    var fxs = me.alive ? R.effects(G, me) : [], fk = fxs.map(function (f) { return f.id + f.lvl + (f.t < 0 ? '' : Math.ceil(f.t)); }).join(',') + '|' + (H.revertWait || '');
    if (fk !== UI._fxKey) {
      UI._fxKey = fk; var E = LR.Effects;
      el.fxBar.innerHTML = fxs.map(function (f) { var d = E.DEFS[f.id]; return '<span class="fx ' + (d.good ? 'good' : 'bad') + '" data-tip="' + esc(fxTip(f)) + '">' + d.icon + '<b>' + E.ROMAN[f.lvl] + '</b>' + (f.t >= 0 ? '<i>' + Math.ceil(f.t) + 's</i>' : '') + '</span>'; }).join('') +
        (H.revertWait ? '<span class="fx wait">⏳ ' + (H.revertWait === 'hurt' ? 'retour humain : à l\'abri' : 'retour humain : arrête-toi') + '</span>' : '');
    }
    var prg = H.revert > 0 ? H.revert : H.gather; el.progress.style.display = prg > 0.01 ? 'block' : 'none'; el.progFill.style.width = Math.min(100, prg * 100) + '%';
    // boutons de rôle
    var rb = false;
    if (me.alive && me.camp === 'loups' && (ph === 'night' || me.form === 'wolf')) { rb = true; el.bRole.textContent = me.form === 'wolf' ? '🧑' : '🐺'; }
    show(el.bRole, rb);
    var pw = me.alive && G.pw && G.pw.can;
    if (pw && el.bPow.textContent !== G.pw.i) el.bPow.textContent = G.pw.i;
    show(el.bPow, !!pw);
    el.bAtk.textContent = me.form === 'wolf' ? '🐾' : '⚔️';
    el.bAct.style.opacity = me.form === 'wolf' ? 0.35 : 1;
    show(el.bAcc, true);
    // spectateur
    var spec = !me.alive && !G.over;
    el.specbar.style.display = spec ? 'flex' : 'none';
    if (spec) el.specName.textContent = '👁️ ' + (P.spectateName() || '…');
    ['bAct', 'bAtk', 'bDodge', 'bEat'].forEach(function (id) { show(el[id], me.alive); });
    show(el.bBag, me.alive);
    // Chasseur : dernier tir
    if (G.hunter && G.hunter.id === me.id && UI.mode !== 'power' && UI.mode !== 'end') { closeAllPanels(); openPower('hunter'); }
    else if (powerKind === 'hunter' && !G.hunter && UI.mode === 'power') { closeAllPanels(); UI.mode = 'play'; }
    else if (powerKind === 'hunter' && UI.mode === 'power') renderPowerLog();
    if (UI.mode === 'council') { if (G.phase !== 'council') { el.council.classList.remove('on'); UI.mode = 'play'; } else renderCouncil(false); }
    else if (UI.mode === 'chat') renderCouncil(false);

  }
  var bagRefreshT = 0;

  UI.update = function (dt) {
    pollMove();
    if (UI.mode === 'map') { mapAcc += dt; if (mapAcc > 0.06) { mapAcc = 0; drawMap(); } }
    updateHud(dt, false);
  };
  UI.paused = function () { return UI.mode === 'menu' || UI.mode === 'reveal' || UI.mode === 'end' && false; };
