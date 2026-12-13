// Décisions prises à partir des croyances (docs/AI_DESIGN.md §7, étape 1) :
// vote du Conseil (villageois), vision de la Voyante, tir du Chasseur, proie et zone de chasse des loups,
// accusations au Conseil, réaction nocturne à un cri. Chaque fonction ne lit que la façade, la mémoire,
// les croyances et l'Oracle ; le hasard vient du flux du bot.
import aiCfg from './config/ai.json';
import type { Brain } from './brain';
import type { Oracle } from './oracle';
import type { Senses } from './senses';
import type { Rng } from './rng';
import type { Pack } from './pack';

/** valeur de « personne » : attendre coûte de plus en plus cher quand les jours restants fondent */
export function waitValue(dayNum: number, cycleLimit: number, wolvesAlive: number, villagersAlive: number): number {
  const v = aiCfg.vote, daysLeft = Math.max(0, cycleLimit - dayNum);
  let w = -v.waitBase - v.waitLate / (1 + daysLeft);
  // proche de l'égalité numérique, chaque nuit peut faire perdre la partie
  if (villagersAlive - wolvesAlive <= 2) w -= 0.25;
  return w;
}

/** vote d'un villageois : espérance de gain (loup exécuté) contre perte (innocent exécuté), plus l'effet de groupe */
export function chooseVote(brain: Brain, s: Senses, rng: Rng, cycleLimit: number): number {
  const b = brain.sync(s), pub = s.publicInfo, v = aiCfg.vote, me = brain.id, noise = brain.mind.L.noise;
  const band = v.bandwagon * (0.4 + 1.2 * brain.mind.traits.follower);
  const today = brain.mem.votes.get(s.dayNum), count = new Map<number, number>();
  if (today) for (const [, tg] of today) count.set(tg, (count.get(tg) || 0) + 1);
  let wolvesAlive = 0;
  for (const j of pub.alive) wolvesAlive += b.p[j];
  // personne
  let best = -1, bestV = waitValue(s.dayNum, cycleLimit, wolvesAlive, pub.alive.length - wolvesAlive) + rng.range(-noise, noise);
  for (const j of pub.alive) {
    if (j === me || b.cert[j] === -1) continue;
    const P = b.p[j];
    if (P >= 0.999) return j;     // loup certain : pas d'hésitation
    let ev = P - (1 - P) * v.loss;
    const c = Math.min(3, count.get(j) || 0);
    ev = ev >= 0 ? ev * (1 + band * c) : ev / (1 + band * c * 0.5);
    ev += rng.range(-noise, noise);
    if (ev > bestV) { bestV = ev; best = j; }
  }
  return best;
}

/** vision de la Voyante : celui dont le rôle nous apprendrait le plus (p(1−p)), un peu plus si on en parle */
export function chooseVision(brain: Brain, s: Senses, rng: Rng): number {
  const b = brain.sync(s);
  let best = -1, bestV = -1;
  for (const j of s.publicInfo.alive) {
    if (j === brain.id || b.cert[j] !== 0 || brain.mem.facts.has('E02:' + j)) continue;     // jamais deux visions sur la même personne
    const val = b.p[j] * (1 - b.p[j]) * (1 + 0.15 * Math.min(4, Math.max(0, b.pub[j]))) + rng.range(0, 0.02);
    if (val > bestV) { bestV = val; best = j; }
  }
  return best;
}

/** dernier tir du Chasseur : le plus probable des loups, jamais un innocent certain */
export function chooseShot(brain: Brain, s: Senses, rng: Rng): number {
  const b = brain.sync(s);
  let best = -1, bestV = -1;
  for (const j of s.publicInfo.alive) {
    if (j === brain.id || b.cert[j] === -1) continue;
    const val = b.p[j] + rng.range(0, 0.03);
    if (val > bestV) { bestV = val; best = j; }
  }
  return best;
}

/** accusation au Conseil : seulement quand on est assez sûr, en disant ce qu'on a vu */
export function chooseAccusation(brain: Brain, s: Senses): { target: number; basis: 'saw' | 'attack' | 'vague' } | null {
  const b = brain.sync(s), pub = s.publicInfo, a = aiCfg.accuse;
  const prior = pub.wolvesTotal / Math.max(1, pub.playersTotal);
  const top = b.top(1, pub.alive, brain.id)[0];
  if (!top || top.p < Math.max(a.minP, brain.mind.L.accuseMinP) || top.p < a.minRatio * prior) return null;
  let basis: 'saw' | 'attack' | 'vague' = 'vague';
  for (const f of brain.mem.facts.values()) {
    if (f.subj !== top.id || f.src >= 0) continue;
    if (f.code === 'E01') { basis = 'saw'; break; }
    if (f.code === 'E30' || f.code === 'E31') basis = 'attack';
  }
  return { target: top.id, basis };
}

export interface WolfTarget { id: number; zone: number }

/** proie d'un loup : quelqu'un de sa zone (peu de témoins, peu équipé, voyante annoncée), sinon la meilleure zone flairée (A3) */
export function chooseWolfTarget(brain: Brain, s: Senses, oracle: Oracle, rng: Rng, meute?: Pack): WolfTarget {
  const me = s.self(), pack = new Set(s.packMates);
  const th = threats(brain, new Set([...pack, brain.id]), meute);
  const here = s.visiblePlayers().filter((p) => !pack.has(p.id) && p.id !== brain.id);
  if (here.length) {
    let best = -1, bestV = -1;
    for (const p of here) {
      if (meute && (meute.spared(p.id) || (p.id === meute.scapegoat() && here.length > 1))) continue;
      const wit = here.length - 1;
      let w = 1 + (th.get(p.id) || 0) * 1.5;
      w /= (1 + wit * 1.3); w /= (1 + p.gearScore * 0.35);
      w *= rng.range(0.7, 1.3);
      if (w > bestV) { bestV = w; best = p.id; }
    }
    // un témoin survivant pourrait dire qu'il m'a vu ici : on préfère une proie seule, quitte à aller la flairer ailleurs
    if (best < 0) { const alt = scentZone(s, oracle, rng, me.zone, true, brain); return { id: -1, zone: alt >= 0 ? alt : me.zone }; }
    if (here.length === 1) return { id: best, zone: me.zone };
    const alt = scentZone(s, oracle, rng, me.zone, true, brain);
    return alt >= 0 ? { id: -1, zone: alt } : { id: best, zone: me.zone };
  }
  // une menace (voyante annoncée, accusateur de la meute) vue récemment pas trop loin : on va la chercher
  let hunt = -1, huntV = 2.5;
  for (const [id, v] of th) {
    const ls = brain.mem.lastSeen(id);
    if (!ls || s.now - ls.t > 90 || !s.publicInfo.alive.includes(id) || v < huntV) continue;
    if (ls.zone === me.zone || s.neighbors(me.zone).includes(ls.zone)) { hunt = ls.zone; huntV = v; }
  }
  if (hunt >= 0 && hunt !== me.zone) return { id: -1, zone: hunt };
  const z = scentZone(s, oracle, rng, me.zone, false, brain);
  if (z >= 0) return { id: -1, zone: z };
  // sans flair : on rôde au hasard vers une zone voisine
  const nb = s.neighbors(me.zone);
  return { id: -1, zone: nb.length ? rng.pick(nb as number[]) : me.zone };
}

/** zone voisine où le flair sent des villageois isolés (1 ou 2 de préférence) ; -1 si rien */
function scentZone(s: Senses, oracle: Oracle, rng: Rng, here: number, aloneOnly = false, brain?: Brain): number {
  const all = oracle.wolfScent(s.selfId);
  if (brain && s.phase === 'night') brain.noteScent(s.dayNum, all);
  const sc = all.filter((r) => r.zone !== here && r.villagers > 0 && (!aloneOnly || r.villagers === 1));
  if (!sc.length) return -1;
  let best = -1, bestV = -1;
  for (const r of sc) {
    const v = (r.villagers <= 2 ? 2 : 1 / (r.villagers - 1)) * rng.range(0.8, 1.2);
    if (v > bestV) { bestV = v; best = r.zone; }
  }
  return best;
}

/** réaction nocturne d'un villageois qui vient d'entendre un cri (A6) : rejoindre le village s'il est seul */
export function nightReaction(brain: Brain, s: Senses, rng: Rng): number | undefined {
  const c = brain.pendingCry;
  if (!c) return undefined;
  brain.pendingCry = null;
  if (s.now - c.t > aiCfg.cry.memory) return undefined;
  const me = s.self();
  if (me.inTransit || me.zone === 0) return undefined;
  if (s.visiblePlayers().length >= 2) return undefined;     // déjà en groupe : on reste
  return rng.chance(aiCfg.cry.react) ? 0 : undefined;
}

/** menace qu'un villageois représente pour la meute : il a accusé un loup, ou se dit voyante (information publique) */
function threats(brain: Brain, pack: Set<number>, meute?: Pack): Map<number, number> {
  const th = new Map<number, number>();
  if (meute) { const t0 = threats(brain, pack); for (const [id, v] of t0) if (!meute.spared(id)) th.set(id, v); return th; }
  for (const id of brain.exposedTo) th.set(id, 4);
  for (const x of brain.mem.said) {
    if (pack.has(x.speaker)) continue;
    if (x.kind === 'seer') th.set(x.speaker, (th.get(x.speaker) || 0) + 3);
    else if (x.kind === 'accuse' && pack.has(x.target)) th.set(x.speaker, (th.get(x.speaker) || 0) + 1.5);
  }
  return th;
}

/** vote d'un loup : suivre la foule sur un villageois, pousser le bouc émissaire, détourner les voix d'un loup menacé,
 *  ou sacrifier un coéquipier perdu d'avance pour gagner la confiance du village (§13.1) */
export function chooseWolfVote(brain: Brain, s: Senses, rng: Rng, meute?: Pack): number {
  const pack = new Set(s.packMates); pack.add(brain.id);
  const today = brain.mem.votes.get(s.dayNum), count = new Map<number, number>();
  if (today) for (const [, tg] of today) count.set(tg, (count.get(tg) || 0) + 1);
  const th = threats(brain, pack, meute), pubAcc = new Map<number, number>();
  for (const x of brain.mem.said) if (x.kind === 'accuse' && x.day === s.dayNum) pubAcc.set(x.target, (pubAcc.get(x.target) || 0) + 1);
  let packLead = 0, villLead = 0;
  for (const [tg, c] of count) { if (pack.has(tg)) packLead = Math.max(packLead, c); else villLead = Math.max(villLead, c); }
  // un coéquipier sera exécuté quoi qu'il arrive : on vote avec le village
  if (meute) for (const m of s.packMates) if (s.publicInfo.alive.includes(m) && meute.doomed(m, count, s.publicInfo.alive.length) && rng.chance(0.75)) return m;
  const sg = meute ? meute.scapegoat() : -1;
  let best = -1, bestV = 0;
  for (const j of s.publicInfo.alive) {
    if (pack.has(j)) continue;
    const v = (count.get(j) || 0) * 1.2 + (pubAcc.get(j) || 0) * 0.6 + (th.get(j) || 0) + (j === sg ? 1.5 : 0) + rng.range(0, 0.8);
    if (v > bestV) { bestV = v; best = j; }
  }
  // premier jour sans piste : comme les autres, on attend
  if (s.dayNum === 1 && villLead === 0 && packLead === 0 && rng.chance(0.85)) return -1;
  // un loup est en tête : il faut des voix ailleurs ; sinon rien d'intéressant, on ne se fait pas remarquer
  if (packLead > 0 || bestV >= 1.2 || rng.chance(0.35)) return best;
  return -1;
}

/** accusation d'un loup : le bouc émissaire de la meute, un villageois déjà visé, ou celui qui accuse la meute */
export function chooseWolfAccusation(brain: Brain, s: Senses, rng: Rng, meute?: Pack): { target: number; basis: 'saw' | 'attack' | 'vague' } | null {
  if (s.dayNum <= 1) return null;
  const pack = new Set(s.packMates); pack.add(brain.id);
  const th = threats(brain, pack, meute), pubAcc = new Map<number, number>();
  for (const x of brain.mem.said) if (x.kind === 'accuse' && !pack.has(x.target)) pubAcc.set(x.target, (pubAcc.get(x.target) || 0) + 1);
  const sg = meute ? meute.scapegoat() : -1;
  let best = -1, bestV = 0;
  for (const j of s.publicInfo.alive) {
    if (pack.has(j)) continue;
    const v = (th.get(j) || 0) + (pubAcc.get(j) || 0) * 0.5 + (j === sg ? 2 : 0) + rng.range(0, 1);
    if (v > bestV) { bestV = v; best = j; }
  }
  return best >= 0 ? { target: best, basis: 'vague' } : null;
}

/** la Voyante qui a trouvé un loup se révèle-t-elle (§13.2) ? Se révéler pèse lourd au vote mais fait d'elle la proie
 *  de la nuit : elle le fait quand le vote peut aboutir, quand on la soupçonne, ou quand le temps presse ;
 *  sinon elle oriente le village sans se dévoiler. */
export function seerShouldReveal(brain: Brain, s: Senses, rng: Rng, cycleLimit: number, wolf: number): boolean {
  const b = brain.sync(s), cf = aiCfg.seer;
  const daysLeft = cycleLimit - s.dayNum;
  if (daysLeft <= cf.lateDays) return true;
  if (b.pub[brain.id] >= 1) return true;                       // on m'accuse : je sors ma vision
  if (b.pub[wolf] >= 1) return rng.chance(cf.supportChance);   // d'autres le soupçonnent déjà : ma voix fait basculer
  if (s.publicInfo.alive.length <= 5) return true;
  return rng.chance(s.dayNum >= 3 ? cf.lateChance : cf.earlyChance);
}
