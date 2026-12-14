// @ts-nocheck — module hérité de la V1 (JavaScript), porté tel quel en module ES. Les types publics sont dans core/types.ts.
import { LR } from './lr';
import balance from './config/balance.json';
import oresCfg from './config/ores.json';
import recipesCfg from './config/recipes.json';
import rolesCfg from './config/roles.json';
import effectsCfg from './config/effects.json';
/* Lune Rouge — données du jeu (objets, recettes, biomes, faune, rôles). Aucune dépendance. */
  var D = LR.D = {};

  // ---------- Paliers ----------
  D.TIER_LABEL = ['Cuivre', 'Fer', 'Diamant', 'Netherite'];
  D.TIER_MAT = ['cuivre', 'fer', 'diamant', 'netherite'];
  D.TIER_COLOR = [0xd2784a, 0xcfd4da, 0x46e0dc, 0x4a3a52];
  D.NT = 4;   // paliers d'armure
  D.TOOL_LABEL = ['pierre', 'fer', 'diamant'];
  D.TOOL_COLOR = [0x9a9a9a, 0xcfd4da, 0x46e0dc];
  D.NTOOL = 3;
  D.SLOTS = ['casque', 'plastron', 'jambieres', 'bottes'];
  D.SLOT_LABEL = ['Casque', 'Plastron', 'Jambières', 'Bottes'];
  D.SLOT_ICON = ['⛑️', '🦺', '👖', '🥾'];
  D.ORES = ['cuivre', 'fer', 'diamant', 'netherite'];
  D.ORE_COLOR = { cuivre: 0xe0803c, fer: 0xd8dde2, diamant: 0x3ff0ea, netherite: 0x7a4a92 };

  // ---------- Objets ----------
  D.ITEMS = {};
  function res(id, name, icon, desc) { D.ITEMS[id] = { id: id, name: name, icon: icon, kind: 'res', stack: 40, desc: desc }; }
  res('bois', 'Bois', '🪵', 'Coupé sur les arbres avec une hache. Sert aux outils en fer et en diamant, au feu de camp et à la forge.');
  res('branche', 'Branches', '🌿', 'Se ramassent au sol, surtout en forêt. Avec des cailloux, elles donnent les premiers outils en pierre.');
  res('caillou', 'Cailloux', '🪨', 'Se ramassent au sol. Servent aux outils en pierre, au feu de camp, à la forge, et à réparer les outils en pierre.');
  res('cuivre', 'Cuivre', '🟧', 'Minerai orangé des plaines, forêts et lacs (pioche en pierre). Première armure, sans forge. Sert aussi à bâtir une forge de camp.');
  res('fer', 'Fer', '⬜', 'Minerai gris des forêts, montagnes, neiges et déserts (pioche en pierre). Outils et armure en fer, à la forge.');
  res('diamant', 'Diamant', '💎', 'Cristal turquoise des montagnes, neiges, déserts et volcans (pioche en fer). Outils et armure en diamant, à la forge.');
  res('netherite', 'Netherite', '⬛', 'Minerai violet sombre, uniquement près des volcans (pioche en diamant). La meilleure armure du jeu, à la forge.');
  D.ITEMS.baie = { id: 'baie', name: 'Baies', icon: '🫐', kind: 'food', stack: 40, heal: balance.food.baie.heal, regen: balance.food.baie.regen, desc: 'Cueillies sur les buissons. Un petit en-cas : rend 2 PV.' };
  D.ITEMS.viande_crue = { id: 'viande_crue', name: 'Viande crue', icon: '🥩', kind: 'food', stack: 40, heal: balance.food.viande_crue.heal, regen: balance.food.viande_crue.regen, desc: 'Obtenue sur les animaux. Presque inutile crue : cuis-la près d\'un feu ou d\'une forge.' };
  D.ITEMS.viande_cuite = { id: 'viande_cuite', name: 'Viande cuite', icon: '🍖', kind: 'food', stack: 40, heal: balance.food.viande_cuite.heal, regen: balance.food.viande_cuite.regen, desc: 'Le meilleur soin : rend 8 PV tout de suite, puis régénère pendant 14 secondes.' };

  // potions de l'Herboriste (core/config/roles.json) : objets consommables, effets temporaires
  var ROM = ['', 'I', 'II', 'III', 'IV', 'V'];
  rolesCfg.potions.forEach(function (pt) {
    var txt = pt.fx.map(function (f) { var d = effectsCfg.defs[f[0]]; return (d ? d.name : f[0]) + ' ' + ROM[f[1]] + ' (' + f[2] + ' s)'; }).join(' + ');
    D.ITEMS[pt.id] = { id: pt.id, name: pt.name, icon: pt.icon, kind: 'potion', stack: 5, fx: pt.fx, desc: 'Potion : ' + txt + '. Se boit à tout moment.' };
  });

  D.TOOL_TYPES = ['hache', 'pioche', 'epee'];
  D.TOOL_NAME = { hache: 'Hache', pioche: 'Pioche', epee: 'Épée' };
  D.TOOL_ICON = { hache: '🪓', pioche: '⛏️', epee: '🗡️' };
  D.TOOL_MAXDUR = balance.toolMaxDur;
  D.TOOL_SPEED = balance.toolSpeed;
  D.SWORD_DMG = balance.swordDmg;
  D.FIST_DMG = balance.fistDmg;
  D.HIT_INTERVAL = balance.hitInterval;   // secondes entre deux coups
  D.BOT_FOOD_HEAL = balance.botFoodHeal;
  D.TOOL_TYPES.forEach(function (type) {
    for (var t = 0; t < D.NTOOL; t++) {
      var id = type + '_' + t;
      D.ITEMS[id] = {
        id: id, kind: 'tool', type: type, tier: t, stack: 1, max: D.TOOL_MAXDUR[t],
        name: D.TOOL_NAME[type] + ' en ' + D.TOOL_LABEL[t], icon: D.TOOL_ICON[type]
      };
    }
  });
  D.ARMOR_MAXDUR = balance.armorMaxDur;
  D.SLOTS.forEach(function (slot, s) {
    for (var t = 0; t < D.NT; t++) {
      var id = slot + '_' + t;
      D.ITEMS[id] = {
        id: id, kind: 'armor', slot: s, tier: t, stack: 1, max: D.ARMOR_MAXDUR[t],
        name: D.SLOT_LABEL[s] + ' en ' + D.TIER_LABEL[t].toLowerCase(), icon: D.SLOT_ICON[s]
      };
    }
  });
  var TOOL_DESC = { hache: 'Coupe les arbres pour obtenir du bois.', pioche: ['Mine le cuivre et le fer.', 'Mine jusqu\'au diamant.', 'Mine tous les minerais, netherite comprise.'], epee: 'Arme : frappe joueurs et animaux. Un loup-garou transformé frappe avec la force de sa meilleure épée.' };
  var SLOT_DESC = ['Protège la tête et améliore la vision de nuit.', 'La pièce la plus protectrice : 40 % des PV et de la défense de l\'ensemble.', 'Protègent les jambes et augmentent l\'endurance.', 'Protègent les pieds ; ce sont elles qui portent le bonus de vitesse.'];
  for (var iid in D.ITEMS) {
    var it0 = D.ITEMS[iid];
    if (it0.kind === 'tool') it0.desc = it0.type === 'pioche' ? TOOL_DESC.pioche[it0.tier] : TOOL_DESC[it0.type];
    else if (it0.kind === 'armor') it0.desc = SLOT_DESC[it0.slot];
  }
  D.item = function (id) { return D.ITEMS[id]; };
  D.isGear = function (id) { var k = D.ITEMS[id].kind; return k === 'tool' || k === 'armor'; };
  D.newGear = function (id) { var it = D.ITEMS[id]; return { id: id, dur: it.max, max: it.max }; };

  // ---------- Statistiques d'armure (équipement complet d'un palier) ----------
  D.ARMOR_STATS = balance.armorStats;
  D.SLOT_W = {
    hp: [0.2, 0.4, 0.25, 0.15], def: [0.2, 0.4, 0.25, 0.15],
    spd: [0, 0, 0.4, 0.6], force: [0.25, 0.25, 0.25, 0.25], luck: [0.5, 0, 0, 0.5]
  };
  // Correspondance palier d'armure -> palier d'arme (pour les bots)
  D.WEAPON_FOR_TIER = [0, 1, 2, 2];

  // ---------- Recettes ----------
  var BASE_UNITS = recipesCfg.armorBaseUnits;
  var TIER_MULT = recipesCfg.armorTierMult;
  D.armorUnits = function (slot, tier) { return Math.max(1, Math.ceil(BASE_UNITS[slot] * TIER_MULT[tier])); };
  D.upgradeUnits = function (slot, toTier) { return Math.max(1, Math.ceil(D.armorUnits(slot, toTier) * 0.5)); };

  D.RECIPES = [];
  function rec(r) { D.RECIPES.push(r); return r; }
  D.TOOL_TYPES.forEach(function (type) {
    var costs = recipesCfg.toolCosts[type] || recipesCfg.toolCosts.default;
    for (var t = 0; t < D.NTOOL; t++) {
      rec({ id: 'craft_' + type + '_' + t, cat: 'outils', out: type + '_' + t, n: 1, cost: costs[t], forge: t >= 1 });
    }
  });
  D.SLOTS.forEach(function (slot, s) {
    for (var t = 0; t < D.NT; t++) {
      var c = {}; c[D.TIER_MAT[t]] = D.armorUnits(s, t);
      rec({ id: 'craft_' + slot + '_' + t, cat: 'armure', out: slot + '_' + t, n: 1, cost: c, forge: t >= 1 });
    }
  });
  recipesCfg.misc.forEach(function (r) { rec(Object.assign({}, r)); });
  // recettes réservées à l'Herboriste (près d'un feu ou d'une forge)
  rolesCfg.potions.forEach(function (pt) { rec({ id: 'brew_' + pt.id, cat: 'potions', out: pt.id, n: 1, cost: pt.cost, fire: true, role: 'herboriste', label: pt.name, icon: pt.icon }); });
  D.recipeById = function (id) { for (var i = 0; i < D.RECIPES.length; i++) if (D.RECIPES[i].id === id) return D.RECIPES[i]; return null; };

  // Réparation : 1 unité de matériau = 30 % de durabilité
  D.repairMat = function (id) {
    var it = D.ITEMS[id];
    if (it.kind === 'armor') return D.TIER_MAT[it.tier];
    return ['caillou', 'fer', 'diamant'][it.tier];
  };
  D.needsForge = function (id) {
    var it = D.ITEMS[id];
    return it.tier >= 1;
  };

  // ---------- Minerais ----------
  D.ORE = oresCfg.ore; D.ORE_TABLE = oresCfg.oreTable; D.VEIN_SIZE = oresCfg.veinSize; D.VEIN_MULT = oresCfg.veinMult;

  // ---------- Récolte ----------
  D.TREE = oresCfg.tree; D.BUSH = oresCfg.bush; D.PICK = oresCfg.pick;

  // ---------- Biomes ----------
  D.BIOMES = {
    plaine: { label: 'Plaine', icon: '🌾', map: '#8fcf63', sky: 0x9fd3ee, danger: 0, cap: 0 },
    foret: { label: 'Forêt', icon: '🌲', map: '#3f8a4a', sky: 0x93c7a8, danger: 1, cap: 1 },
    desert: { label: 'Désert', icon: '🏜️', map: '#e3c878', sky: 0xf1d9a8, danger: 2, cap: 1 },
    montagne: { label: 'Montagne', icon: '⛰️', map: '#8d8a84', sky: 0xb7cbd6, danger: 2, cap: 2 },
    neige: { label: 'Neige', icon: '❄️', map: '#e8f2fa', sky: 0xcfe3f1, danger: 2, cap: 2 },
    volcan: { label: 'Volcan', icon: '🌋', map: '#b5472d', sky: 0xb98a75, danger: 3, cap: 2 },
    lac: { label: 'Lac', icon: '🌊', map: '#4f9bd6', sky: 0xa9d7ee, danger: 0, cap: 0 }
  };
  D.BIOME_IDS = ['plaine', 'foret', 'desert', 'montagne', 'neige', 'volcan', 'lac'];
  D.COMPAT = {
    plaine: ['foret', 'desert', 'lac'], foret: ['plaine', 'montagne', 'lac'],
    desert: ['plaine', 'volcan', 'montagne'], montagne: ['foret', 'neige', 'volcan', 'desert'],
    neige: ['montagne', 'lac'], volcan: ['montagne', 'desert'], lac: ['plaine', 'foret', 'neige']
  };
  D.SIZES = [
    { id: 'petite', label: 'Petite', R: 30, w: 0.35, veins: 2, chests: 2 },
    { id: 'moyenne', label: 'Moyenne', R: 52, w: 0.35, veins: 2, chests: 2.5 },
    { id: 'vaste', label: 'Vaste', R: 85, w: 0.2, veins: 4, chests: 2.5 },
    { id: 'immense', label: 'Immense', R: 130, w: 0.1, veins: 6, chests: 4 }
  ];
  // densités pour 1000 m²
  D.TREE_DENS = { foret: 8, plaine: 1.4, montagne: 0.9, neige: 1.4, lac: 1.6, desert: 0, volcan: 0 };
  D.CAILLOU_DENS = { plaine: 1.2, foret: 0.9, desert: 1.6, montagne: 2.6, neige: 1.4, volcan: 1.8, lac: 1.2 };
  D.BRANCHE_DENS = { plaine: 0.9, foret: 2.6, desert: 0.25, montagne: 0.4, neige: 0.5, volcan: 0, lac: 0.8 };
  D.BUSH_DENS = { plaine: 1.1, foret: 1.0, desert: 0, montagne: 0.15, neige: 0.2, volcan: 0, lac: 0.5 };
  D.NAME_WORDS = {
    plaine: ['Plaine', 'Savane', 'Prairie'], foret: ['Forêt', 'Bois', 'Sylve'],
    desert: ['Désert', 'Dunes', 'Erg'], montagne: ['Monts', 'Pics', 'Roches'],
    neige: ['Toundra', 'Glacier', 'Neiges'], volcan: ['Volcan', 'Cratère', 'Brasier'],
    lac: ['Lac', 'Marais', 'Étang']
  };
  D.NAME_SUFFIX = ['de Mbalam', "d'Ekang", 'de Ndé', 'du Corbeau', 'de la Lune', 'des Brumes', 'de Sombre-Eau',
    'du Vieux Chêne', 'des Échos', "d'Argile", 'du Silence', 'des Ancêtres', 'de Kribi', 'du Griot', 'des Cendres',
    "d'Obala", 'du Hibou', 'de Minkoa', 'des Sept Pierres', 'du Chasseur', 'de la Louve', 'de Nkolo', 'du Crépuscule',
    'des Mille Pas', 'de Bafia'];

  // ---------- Faune ----------
  D.ANIMALS = {
    poule: { label: 'Poule', hp: 4, hostile: 0, speed: 2.4, size: 0.5, drops: { viande_crue: [1, 1] } },
    mouton: { label: 'Mouton', hp: 8, hostile: 0, speed: 2.2, size: 0.9, drops: { viande_crue: [1, 2] } },
    vache: { label: 'Vache', hp: 14, hostile: 0, speed: 2.0, size: 1.2, drops: { viande_crue: [2, 3] } },
    lion: { label: 'Lion', hp: 40, hostile: 2, dmg: 6, speed: 6.0, aggro: 13, size: 1.3, drops: { viande_crue: [1, 2] } },
    tigre: { label: 'Tigre', hp: 45, hostile: 2, dmg: 7, speed: 6.3, aggro: 13, size: 1.3, drops: { viande_crue: [1, 2] } },
    elephant: { label: 'Éléphant', hp: 130, hostile: 1, dmg: 14, speed: 4.2, aggro: 8, size: 2.2, drops: { viande_crue: [5, 7] } },
    ours: { label: 'Ours polaire', hp: 75, hostile: 2, dmg: 9, speed: 4.6, aggro: 10, size: 1.6, drops: { viande_crue: [3, 4] } },
    croco: { label: 'Crocodile', hp: 55, hostile: 2, dmg: 8, speed: 5.0, aggro: 9, size: 1.5, drops: { viande_crue: [2, 3] } },
    salamandre: { label: 'Salamandre', hp: 50, hostile: 2, dmg: 7, speed: 4.8, aggro: 11, size: 1.2, drops: { viande_crue: [1, 2] } }
  };
  // [type, densité pour 10 000 m²]
  D.FAUNA = {
    plaine: [['poule', 2.4], ['mouton', 2.0], ['vache', 1.8], ['elephant', 0.3], ['lion', 0.35]],
    foret: [['poule', 1.4], ['mouton', 1.0], ['tigre', 0.9]],
    desert: [['lion', 0.8], ['poule', 0.4]],
    montagne: [['mouton', 0.8], ['lion', 0.2]],
    neige: [['ours', 0.9]],
    volcan: [['salamandre', 1.2]],
    lac: [['poule', 1.4], ['croco', 1.1]]
  };

  // ---------- Rôles ----------
  D.ROLES = rolesCfg.roles;
  D.ROLE_CFG = rolesCfg;
  D.roleList = function (n, rng, cfg) {
    var wolves = Math.max(1, Math.min(Math.floor((n - 1) / 2), Math.round(n * (cfg ? cfg.wolfRatio : 0.25))));
    var list = [];
    for (var i = 0; i < wolves; i++) list.push('loup');
    list.push('voyante');
    if (n >= 6) list.push('chasseur');
    while (list.length < n) list.push('villageois');
    for (var j = list.length - 1; j > 0; j--) { var k = Math.floor(rng() * (j + 1)); var t = list[j]; list[j] = list[k]; list[k] = t; }
    return list;
  };

  // ---------- Apparences / noms ----------
  D.LOOK_COLORS = [0xe03a3a, 0x3a7be0, 0xf0c030, 0x38b04a, 0x9b4ad8, 0xf07a22, 0xf070b0, 0x2cc7c0,
    0x8a5a2b, 0xffffff, 0x6b8e23, 0xb0302f, 0x1e4fa8, 0xd4a017, 0x7a2fb0, 0x20b2aa];
  D.LOOK_NAMES = ['rouge', 'bleu', 'jaune', 'vert', 'violet', 'orange', 'rose', 'cyan',
    'brun', 'blanc', 'olive', 'carmin', 'marine', 'ocre', 'pourpre', 'turquoise'];
  D.HATS = ['casquette', 'hautdeforme', 'cone', 'bonnet', 'bandeau'];
  D.HAT_NAMES = ['casquette', 'haut-de-forme', 'chapeau pointu', 'bonnet', 'bandeau'];
  D.BOT_NAMES = ['Kévin', 'Aïcha', 'Brice', 'Nadège', 'Yannick', 'Carine', 'Junior', 'Mireille', 'Arnaud',
    'Sandra', 'Landry', 'Fabrice', 'Estelle', 'Hervé', 'Chantal', 'Patrick', 'Ruth', 'Cédric', 'Flore', 'Joël',
    'Inès', 'Boris', 'Solange', 'Thierry', 'Diane', 'Achille', 'Paule', 'Rodrigue', 'Linda', 'Serge', 'Nina', 'Gaël'];

  // ---------- Cycle ----------
  D.DAY_LEN = balance.cycle.dayLen; D.DAY1_LEN = balance.cycle.day1Len; D.NIGHT_LEN = balance.cycle.nightLen; D.COUNCIL_LEN = balance.cycle.councilLen; D.ASSEMBLY_LEN = balance.cycle.assemblyLen; D.CYCLE_LIMIT = balance.cycle.cycleLimit; D.AUTO_DAYS = balance.cycle.autoDays;

  // ---------- Règles du monde (paramétrables par partie) ----------
  // [valeur par défaut, minimum, maximum]
  D.CFG_SPEC = balance.cfgSpec;
  LR.makeCfg = function (over) {
    var c = {}, k;
    for (k in D.CFG_SPEC) {
      var sp = D.CFG_SPEC[k], v = over && typeof over[k] === 'number' && isFinite(over[k]) ? over[k] : over && typeof over[k] === 'boolean' ? (over[k] ? 1 : 0) : sp[0];
      c[k] = Math.max(sp[1], Math.min(sp[2], v));
    }
    c.maxPlayers = Math.round(c.maxPlayers); c.botTarget = Math.round(c.botTarget); c.maxNeighbors = Math.round(c.maxNeighbors); c.cycleLimit = Math.round(c.cycleLimit);
    if (c.day1Len < c.assemblyLen + c.councilLen + 20) c.day1Len = c.assemblyLen + c.councilLen + 20;
    if (c.dayLen < c.councilLen + 20) c.dayLen = c.councilLen + 20;
    return c;
  };
  D.BASE_HP = balance.baseHp; D.SPRINT_MIN = balance.sprintMin; D.SPRINT_DRAIN = balance.sprintDrain;     // endurance perdue par seconde de course
