// Survie des bots, étape 3 (docs/AI_DESIGN.md §8 à §11) :
// - Utility choisit l'objectif (s'équiper, rentrer avant la nuit, flâner) ;
// - le planificateur HTN léger (econ.ts) décompose « s'équiper » en trajets, récoltes et crafts réels ;
// - l'exécuteur joue ces tâches avec une progression, garde le travail en cours quand un combat l'interrompt,
//   et ne lâche pas un objectif presque fini : on compare ce qui reste à faire, avec hystérésis (§9) ;
// - la nuit, les villageois choisissent un groupe sûr (§10.5) ; les combats sont pesés (§11, combat.ts).
// Un seul exécuteur à temps calculé sert les zones vues et non vues (A7) : la progression ne dépend donc pas
// de la présence d'un humain, et ZoneSim se contente de montrer le bot au bon endroit (zoneTask).
import { Rules as R, D } from '../../index';
import type { Game, Player } from '../../types';
import aiCfg from '../config/ai.json';
import type { AIController } from '../index';
import { stream } from '../streams';
import { SALT, type Rng } from '../rng';
import { canPay, candidates, firstHop, hopDist, hops, newKit, planFor, secPerUnit, Stocks, type Item, type Kit, type Plan, type Task } from './econ';
import { Combat } from './combat';

const S = aiCfg.survive;
export type Goal = 'idle' | 'equip' | 'return' | 'roam';

interface Act { ti: number; acc: number; done: number; t: number; /** secondes passées à attendre que les filons repoussent */ starved: number }
interface Suspended { goal: Goal; plan: Plan; ti: number; act: Act | null; at: number }
interface Agent {
  kit: Kit;
  goal: Goal; goalSince: number;
  plan: Plan | null; ti: number; act: Act | null;
  /** pile des plans suspendus (§9.6), profondeur 2 */
  suspended: Suspended[];
  pausedAt: number;
  nextDelib: number; urgent: boolean;
  /** objectif abandonné → fin du malus (§9.2) */
  cool: Map<Goal, number>;
  /** pièces mises de côté après un échec (minerai introuvable) : pièce → fin de la mise à l'écart */
  bad: Map<string, number>;
  /** abandons récents d'un objectif inachevé, pour repérer A → B → A (§9.2) */
  abandons: { t: number; from: Goal; to: Goal }[]; hBoostUntil: number;
  roamAt: number; regroupAt: number;
  home: number; homeDay: number;
  lastPhase: string; lowHp: boolean; doomed: boolean;
}

export interface SurviveStats {
  crafts: number; crafted: Record<string, number>; gathered: number; forges: number;
  switches: number; oscillations: number; resumed: number; dropped: number; failed: number;
  /** à la tombée de la nuit : villageois arrivés dans leur zone de regroupement / encore ailleurs */
  home: number; away: number;
  /** combats : engagés, fuites, renforts */
  engaged: number; fled: number; stood: number; joined: number;
}

const isPhaseDay = (G: Game): boolean => G.phase === 'day';

export class Survival {
  private agents = new Map<number, Agent>();
  readonly combat: Combat;
  readonly stats: SurviveStats = { crafts: 0, crafted: {}, gathered: 0, forges: 0, switches: 0, oscillations: 0, resumed: 0, dropped: 0, failed: 0, home: 0, away: 0, engaged: 0, fled: 0, stood: 0, joined: 0 };
  private phaseSeen = '';
  readonly stocks: Stocks;

  constructor(readonly ctl: AIController) { this.combat = new Combat(this); this.stocks = new Stocks(ctl.G); }
  get G(): Game { return this.ctl.G; }
  rng(id: number): Rng { return stream(this.G, id, SALT.survive); }
  boldness(id: number): number { return this.ctl.brainOf(id).mind.traits.boldness; }

  agent(id: number): Agent {
    let a = this.agents.get(id);
    if (!a) {
      const p = this.G.players[id];
      a = { kit: newKit(p), goal: 'idle', goalSince: this.G.time, plan: null, ti: 0, act: null, suspended: [], pausedAt: -1,
        nextDelib: this.G.time + ((id * 0.618) % 1) * S.period, urgent: true, cool: new Map(), bad: new Map(), abandons: [], hBoostUntil: -1,
        roamAt: this.G.time + this.rng(id).range(S.roamPeriod[0], S.roamPeriod[1]), regroupAt: 0, home: 0, homeDay: -1,
        lastPhase: this.G.phase, lowHp: false, doomed: false };
      this.agents.set(id, a);
    }
    return a;
  }
  kitOf(id: number): Kit { return this.agent(id).kit; }
  goalOf(id: number): Goal { return this.agent(id).goal; }
  planOf(id: number): Plan | null { return this.agent(id).plan; }

  /** confiance de `viewer` envers `other` : 1 − P(loup) d'après ses croyances ; la meute se fait confiance */
  trust(viewer: number, other: number): number {
    const s = this.ctl.sensesOf(viewer);
    if (s.myRole === 'loup') return s.packMates.includes(other) ? 1 : 0.5;
    const b = this.ctl.brainOf(viewer).sync(s);
    return 1 - (b.p[other] ?? 0.5);
  }

  private trace(id: number, kind: string, txt: string): void { this.ctl.brainOf(id).trace.push(this.G.time, kind, txt); }

  // ---------- Regroupement (§10.5) ----------
  /** valeur d'une zone pour y passer la nuit : confiance cumulée des gens qu'on y sait, village, distance */
  zoneSafety(id: number, zone: number, d: number): number {
    const G = this.G, me = G.players[id], mem = this.ctl.brainOf(id).mem;
    let trust = 0;
    if (zone === me.zone && me.transit <= 0) {
      for (const v of this.ctl.sensesOf(id).visiblePlayers()) trust += this.trust(id, v.id);
    } else {
      for (const [other, l] of mem.seen) {
        const last = l[l.length - 1];
        if (other === id || !last || last.zone !== zone || G.time - last.t > S.seenWindow || !G.players[other].alive) continue;
        trust += this.trust(id, other);
      }
    }
    return trust + (zone === 0 ? S.villageBonus : 0) - d * S.hopPenalty;
  }
  /** zone de regroupement pour la nuit qui vient : la plus sûre à portée (village compris) */
  homeOf(id: number): number {
    const a = this.agent(id), G = this.G, me = G.players[id];
    const key = G.dayNum * 1000 + Math.floor(G.time / 10);     // recalculée au plus toutes les 10 s
    if (a.homeDay === key) return a.home;
    let best = 0, bv = -Infinity;
    const reach = hops(G, me.zone, 3);
    if (!reach.has(0)) { const d0 = hopDist(G, me.zone, 0); if (isFinite(d0)) reach.set(0, d0); }
    for (const [z, d] of reach) {
      const v = this.zoneSafety(id, z, d);
      if (v > bv || (v === bv && z < best)) { bv = v; best = z; }
    }
    a.home = best; a.homeDay = key;
    return best;
  }

  /** temps avant la nuit (le Conseil ne déplace personne : il faut être rentré avant qu'il commence la nuit) */
  timeToNight(): number { const G = this.G; return isPhaseDay(G) ? Math.max(0, G.phaseT) + G.cfg.councilLen : 0; }
  private margin(id: number): number { return S.marginPrudent - (S.marginPrudent - S.marginBold) * this.boldness(id); }
  private travel(id: number, from: number, to: number): number { const d = hopDist(this.G, from, to); return isFinite(d) ? d * S.hopTime : 1e6; }

  // ---------- Délibération (§8.2, §9) ----------
  private value(gain: number, t: number): number { return Math.min(1, gain * S.gainScale / (1 + t / S.timeScale)); }
  private remainingOf(id: number, a: Agent): number { return a.plan ? this.remaining(id, a.plan, a.ti, a.act, a.kit) : 0; }
  /** temps restant estimé d'un plan à partir de l'étape `ti`, pénalité de pénurie comprise (la même mesure pour choisir et pour continuer) */
  private remaining(id: number, plan: Plan, ti: number, act: Agent['act'], kit: Kit): number {
    const G = this.G;
    let r = 0, zone = G.players[id].zone;
    for (let i = ti; i < plan.tasks.length; i++) {
      const t = plan.tasks[i];
      if (t.kind === 'go') { r += this.travel(id, zone, t.zone); zone = t.zone; }
      else if (t.kind === 'gather') {
        const spu = secPerUnit(t.mat, kit, G.world.zones[zone]), done = i === ti && act ? act.done + act.acc : 0, left = Math.max(0, t.n - done);
        r += left * (isFinite(spu) ? spu : 60) + Math.max(0, left - this.stocks.avail(zone, t.mat)) * S.shortPenalty;
      } else r += t.kind === 'craft' ? 1 : 1.5;
    }
    return r;
  }
  private bestPlan(id: number): { plan: Plan; v: number } | null {
    const G = this.G, me = G.players[id], a = this.agent(id), ttn = this.timeToNight(), m = this.margin(id);
    const opts: { plan: Plan; v: number }[] = [];
    for (const c of candidates(me)) {
      if ((a.bad.get(itemName(c.item)) ?? -1) > G.time) continue;
      const pl = planFor(G, a.kit, me.zone, c.item, c.gain, this.stocks);
      if (!pl) continue;
      const home = this.homeOf(id);
      const eta = this.remaining(id, pl, 0, null, a.kit);
      if (eta + this.travel(id, pl.endZone, home) + m > ttn) continue;     // contrainte dure : finir avant la nuit
      opts.push({ plan: pl, v: this.value(c.gain, eta) });
    }
    if (!opts.length) return null;
    opts.sort((x, y) => y.v - x.v);
    // Facile : un tirage parmi les trois meilleurs, moins optimal sans être absurde (§8.2)
    if (this.ctl.brainOf(id).mind.level === 0 && opts.length > 1) return this.rng(id).pick(opts.slice(0, 3));
    return opts[0];
  }

  private cooldown(a: Agent, g: Goal): number {
    const until = a.cool.get(g);
    if (until === undefined || until <= this.G.time) return 0;
    return S.abandonPenalty * (until - this.G.time) / S.abandonCool;
  }

  private deliberate(id: number, a: Agent): void {
    const G = this.G, me = G.players[id], ttn = this.timeToNight(), m = this.margin(id), home = this.homeOf(id);
    // objectif « rentrer » : courbe de deadline (§10.5)
    const slack = ttn - this.travel(id, me.zone, home) - m;
    const ret = me.zone === home ? 0 : Math.max(0, Math.min(1, 1 - slack / S.returnRamp)) - this.cooldown(a, 'return');
    // continuer le plan en cours : on compare ce qui reste (§9.1)
    let cont = -1;
    if (a.goal === 'equip' && a.plan) {
      const rem = this.remainingOf(id, a), fits = rem + this.travel(id, a.plan.endZone, home) + m * 0.5 <= ttn;
      cont = fits ? this.value(a.plan.gain, rem) : 0;
    } else if (a.goal === 'return') cont = me.zone === home ? 0 : ret;
    else if (a.goal === 'roam') cont = S.roam;
    const np = a.goal === 'equip' ? null : this.bestPlan(id);
    const eq = np ? np.v - S.switchCost - this.cooldown(a, 'equip') : -1;
    const roam = S.roam - this.cooldown(a, 'roam');
    // meilleure alternative
    let best: Goal = 'idle', bv = 0;
    if (a.goal !== 'equip' && eq > bv) { best = 'equip'; bv = eq; }
    if (a.goal !== 'return' && ret > bv) { best = 'return'; bv = ret; }
    if (a.goal !== 'roam' && roam > bv && me.zone === home && slack > S.returnRamp) { best = 'roam'; bv = roam; }
    if (best === 'idle' && a.goal !== 'idle' && cont <= 0) { this.switchTo(id, a, 'idle', null); return; }
    if (best === 'idle') return;
    // hystérésis, durée minimale, invalidation
    const h = S.h * (G.time < a.hBoostUntil ? 2 : 1);
    const invalid = cont <= 0 && a.goal !== 'idle';
    if (!invalid && a.goal !== 'idle') {
      if (!a.urgent && G.time - a.goalSince < S.minCommit) return;
      if (bv <= cont * (1 + h) + S.delta) return;
    }
    this.switchTo(id, a, best, best === 'equip' && np ? np.plan : null, invalid);
  }

  /** `invalid` : l'objectif courant est devenu impossible (§9.3), ce n'est pas un abandon par hésitation */
  private switchTo(id: number, a: Agent, g: Goal, plan: Plan | null, invalid = false): void {
    const G = this.G;
    if (a.goal === g && g !== 'equip') return;
    // on suspend un plan reprenable plutôt que de le jeter (§9.6)
    if (a.goal === 'equip' && a.plan && g !== 'equip') {
      a.suspended.push({ goal: a.goal, plan: a.plan, ti: a.ti, act: a.act, at: G.time });
      if (a.suspended.length > 2) a.suspended.shift();
    }
    if (a.goal !== 'idle' && a.goal !== g && !invalid) {
      // abandon d'un objectif inachevé : malus temporaire, et détecteur d'oscillation A → B puis B → A en moins de 30 s
      a.cool.set(a.goal, G.time + S.abandonCool);
      const prev = a.abandons[a.abandons.length - 1];
      if (prev && g !== 'idle' && prev.from === g && prev.to === a.goal && G.time - prev.t < S.oscWindow) {
        a.hBoostUntil = G.time + S.oscBoost; this.stats.oscillations++;
        this.trace(id, 'oscillation', g + ' → ' + a.goal + ' → ' + g);
      }
      a.abandons.push({ t: G.time, from: a.goal, to: g });
      if (a.abandons.length > 3) a.abandons.shift();
    }
    this.stats.switches++;
    a.goal = g; a.goalSince = G.time; a.urgent = false;
    a.plan = plan; a.ti = 0; a.act = null;
    if (g === 'equip' && plan) {
      // reprise d'un plan suspendu pour la même pièce : on repart de l'étape où il en était (§9.6)
      const s = a.suspended[a.suspended.length - 1];
      if (s && G.time - s.at <= S.suspendMax && itemName(s.plan.item) === itemName(plan.item)) {
        a.suspended.pop(); a.plan = s.plan; a.ti = s.ti; a.act = G.time - s.at <= S.keepProgress ? s.act : null; this.stats.resumed++;
      }
    }
    // retour au repos après une pièce finie : déjà noté par « craft », on ne remplit pas la trace
    if (g !== 'idle') this.trace(id, 'but', g + (a.plan ? ' : ' + itemName(a.plan.item) + ' (' + Math.round(a.plan.eta) + ' s)' : ''));
  }

  // ---------- Exécution (§8.4) ----------
  private fail(id: number, a: Agent, why: string): void {
    this.stats.failed++;
    this.trace(id, 'échec', why);
    // réparer avant de replanifier (§9.3) : on refait un plan pour la même pièce depuis ici
    const me = this.G.players[id];
    if (a.plan) {
      const old = this.remainingOf(id, a), np = planFor(this.G, a.kit, me.zone, a.plan.item, a.plan.gain, this.stocks);
      // la réparation ne vaut que si elle ne coûte pas beaucoup plus cher que ce qui restait ; sinon on met la pièce de côté
      if (np && np.eta <= old * S.repairSlack + 30) { a.plan = np; a.ti = 0; a.act = null; return; }
      a.bad.set(itemName(a.plan.item), this.G.time + S.badItemCool);
    }
    a.plan = null; a.goal = 'idle'; a.urgent = true;
  }

  private execute(id: number, a: Agent, dt: number): void {
    const G = this.G, me = G.players[id];
    if (a.goal === 'return') {
      const home = this.homeOf(id);
      if (me.zone === home) { a.goal = 'idle'; a.urgent = true; return; }
      const nh = firstHop(G, me.zone, home);
      if (nh >= 0 && nh !== me.zone) R.travel(G, me, nh, this.rng(id).range(6, 14));
      return;
    }
    if (a.goal === 'roam') {
      if (G.time < a.roamAt) return;
      a.roamAt = G.time + this.rng(id).range(S.roamPeriod[0], S.roamPeriod[1]);
      const opts = G.world.zones[me.zone].neighbors.filter((nb) => !G.world.zones[nb].brume && !(G.brumeNext || []).includes(nb) && hopDist(G, nb, this.homeOf(id)) <= 2);
      if (opts.length) R.travel(G, me, this.rng(id).pick(opts), this.rng(id).range(6, 14));
      a.goal = 'idle'; a.urgent = true;
      return;
    }
    if (a.goal !== 'equip' || !a.plan) return;
    const task: Task | undefined = a.plan.tasks[a.ti];
    if (!task) { a.plan = null; a.goal = 'idle'; a.urgent = true; return; }
    if (!a.act || a.act.ti !== a.ti) a.act = { ti: a.ti, acc: 0, done: 0, t: 0, starved: 0 };
    const act = a.act, kit = a.kit;
    const next = (): void => { a.ti++; a.act = null; };
    switch (task.kind) {
      case 'go': {
        if (me.zone === task.zone) { next(); return; }
        const nh = firstHop(G, me.zone, task.zone);
        if (nh < 0 || nh === me.zone) { this.fail(id, a, 'chemin coupé vers ' + task.zone); return; }
        R.travel(G, me, nh, this.rng(id).range(6, 14));
        return;
      }
      case 'gather': {
        const spu = secPerUnit(task.mat, kit, G.world.zones[me.zone]);
        if (!isFinite(spu)) { this.fail(id, a, 'rien à récolter : ' + task.mat); return; }
        act.acc += dt / spu;
        while (act.acc >= 1 && act.done < task.n) {
          if (!this.stocks.take(me.zone, task.mat)) {
            // filons vides : on attend un peu qu'ils repoussent, puis on cherche ailleurs (réparation du plan)
            act.acc = Math.min(act.acc, 1); act.starved += dt;
            if (act.starved > S.starveWait) this.fail(id, a, 'filons épuisés : ' + task.mat);
            return;
          }
          act.starved = 0;
          act.acc -= 1; act.done++; kit.mats[task.mat] = (kit.mats[task.mat] || 0) + 1; this.stats.gathered++;
        }
        if (act.done >= task.n) next();
        return;
      }
      case 'placeForge': {
        act.t += dt;
        if (act.t < 1.5) return;     // étape atomique
        const cost = D.recipeById('place_forge').cost as Record<string, number>;
        if (!canPay(kit, cost)) { this.fail(id, a, 'forge : matériaux manquants'); return; }
        for (const m of Object.keys(cost)) kit.mats[m] -= cost[m];
        kit.forgeZone = me.zone; this.stats.forges++;
        this.trace(id, 'forge', 'pose une forge de camp en zone ' + me.zone);
        next(); return;
      }
      case 'craft': {
        act.t += dt;
        if (act.t < 1) return;     // étape atomique (§9.5)
        const it = task.item;
        if (!canPay(kit, it.cost)) { this.fail(id, a, 'craft : matériaux manquants'); return; }
        if (it.forge && me.zone !== 0 && kit.forgeZone !== me.zone) { this.fail(id, a, 'pas de forge ici'); return; }
        if (!this.apply(me, kit, it)) { next(); return; }     // déjà mieux équipé (amélioration obtenue autrement) : on passe
        for (const m of Object.keys(it.cost)) kit.mats[m] -= it.cost[m];
        this.stats.crafts++; const nm = itemName(it); this.stats.crafted[nm] = (this.stats.crafted[nm] || 0) + 1;
        this.trace(id, 'craft', nm);
        next(); return;
      }
    }
  }
  /** équipe le bot ; false si la pièce n'est plus une amélioration */
  private apply(me: Player, kit: Kit, it: Item): boolean {
    if (it.kind === 'armor') { if (me.gear[it.slot] >= it.tier) return false; me.gear[it.slot] = it.tier; R.refresh(me, this.G); return true; }
    if (it.kind === 'sword') { if (me.weapon >= it.tier) return false; me.weapon = it.tier; return true; }
    if (it.kind === 'pick') { if (kit.pick >= it.tier) return false; kit.pick = it.tier; return true; }
    if (kit.axe >= it.tier) return false; kit.axe = it.tier; return true;
  }

  // ---------- Points d'entrée (crochets de core/rules.ts) ----------
  /** un pas de jour pour un bot hors transit ; `busy` : il est dans un combat */
  dayBot(id: number, dt: number, busy: boolean): boolean {
    const G = this.G, me = G.players[id], a = this.agent(id);
    if (me.form === 'wolf') return false;
    // interruptions prioritaires (§9.4) : combat, fuite → le plan est suspendu sur place, sa progression gardée
    if (busy || me.ai.fleeT > 0) { if (a.pausedAt < 0) a.pausedAt = G.time; return true; }
    if (a.pausedAt >= 0) {
      const paused = G.time - a.pausedAt; a.pausedAt = -1;
      if (paused > S.suspendMax && a.plan) { a.plan = null; a.goal = 'idle'; this.stats.dropped++; }
      else if (a.act && paused > S.keepProgress) a.act.acc = 0;
      else if (a.plan) this.stats.resumed++;
      a.urgent = true;
    }
    // événements P1 : changement de phase, vie basse, Brume annoncée sur ma zone
    const low = me.hp < 0.3 * me.maxHp, doomed = (G.brumeNext || []).includes(me.zone) || G.world.zones[me.zone].brume;
    if (G.phase !== a.lastPhase || low !== a.lowHp || doomed !== a.doomed) { a.urgent = true; a.lastPhase = G.phase; a.lowHp = low; a.doomed = doomed; }
    if (a.urgent || G.time >= a.nextDelib) {
      a.nextDelib = G.time + S.period;
      this.deliberate(id, a);
      a.urgent = false;
    }
    if (me.transit <= 0) this.execute(id, a, dt);
    return true;
  }

  /** un pas de nuit pour un villageois : cri entendu (A6), puis regroupement */
  nightBot(id: number): boolean {
    if (!S.regroup) return false;     // regroupement coupé dans ai.json : déplacements de nuit d'avant
    const G = this.G, me = G.players[id], a = this.agent(id), r = this.rng(id);
    const mv = this.ctl.nightMove(id);
    if (mv !== undefined && mv >= 0 && mv !== me.zone) {
      const nh = firstHop(G, me.zone, mv);
      if (nh >= 0 && nh !== me.zone) { R.travel(G, me, nh, r.range(6, 12)); a.regroupAt = G.time + r.range(20, 45); return true; }
    }
    if (G.time < a.regroupAt) return true;
    a.regroupAt = G.time + r.range(S.regroupPeriod[0], S.regroupPeriod[1]);
    const here = this.zoneSafety(id, me.zone, 0);
    let best = me.zone, bv = here;
    for (const nb of G.world.zones[me.zone].neighbors) {
      if (G.world.zones[nb].brume) continue;
      // une zone voisine vaut ce qu'on y sait, plus l'attrait du village s'il est par là
      const d0 = hopDist(G, nb, 0), v = Math.max(this.zoneSafety(id, nb, 1), isFinite(d0) && d0 < hopDist(G, me.zone, 0) ? S.villageBonus - (d0 + 1) * S.hopPenalty : -Infinity);
      if (v > bv) { bv = v; best = nb; }
    }
    if (best !== me.zone && bv > here * (1 + S.regroupH) + S.regroupDelta) {
      this.trace(id, 'regroupe', 'vers la zone ' + best);
      R.travel(G, me, best, r.range(6, 12));
    }
    return true;
  }

  /** ce que montre ZoneSim quand un humain regarde : le bot va au filon, à l'arbre ou à la forge */
  zoneTask(id: number): { k: 'ore' | 'tree' | 'low' | 'forge'; mat?: string } | null {
    const a = this.agents.get(id);
    if (!a || a.goal !== 'equip' || !a.plan || this.G.phase !== 'day') return null;
    const t = a.plan.tasks[a.ti];
    if (!t) return null;
    if (t.kind === 'gather') return t.mat === 'bois' ? { k: 'tree' } : t.mat === 'branche' || t.mat === 'caillou' ? { k: 'low' } : { k: 'ore', mat: t.mat };
    if (t.kind === 'craft' || t.kind === 'placeForge') return { k: 'forge' };
    return null;
  }

  /** à chaque pas : bilan à la tombée de la nuit (qui est rentré à temps) */
  step(): void {
    const G = this.G;
    if (G.phase === this.phaseSeen) return;
    const was = this.phaseSeen; this.phaseSeen = G.phase;
    if (G.phase !== 'night' || was !== 'council') return;
    for (const [id, a] of this.agents) {
      const p = G.players[id];
      if (!p.alive || p.human || p.camp === 'loups') continue;
      if (p.zone === a.home || (p.transit > 0 && p.dest === a.home)) this.stats.home++; else this.stats.away++;
      // la nuit tombe : un plan d'équipement non fini est suspendu, il sera repris demain s'il tient encore
      if (a.goal === 'equip' && a.plan) this.switchTo(id, a, 'idle', null);
    }
  }
}

export function itemName(it: Item): string {
  if (it.kind === 'armor') return D.SLOTS[it.slot] + '_' + it.tier;
  return (it.kind === 'pick' ? 'pioche' : it.kind === 'axe' ? 'hache' : 'epee') + '_' + it.tier;
}
