// Points d'entrée de l'IA des bots, appelés par core/rules.ts (crochet G.hooks.ai), core/room.ts et tools/sim.ts.
// Voir docs/AI_DESIGN.md. Étape 1 : les cerveaux perçoivent, se souviennent, croient, et décident
// des votes des villageois, de la vision de la Voyante, du tir du Chasseur et de la proie des loups.
import type { Game } from '../types';
import aiCfg from './config/ai.json';
import { AIScheduler } from './scheduler';
import { Brain } from './brain';
import { ADVANTAGE_CODES, Oracle, type Advantages } from './oracle';
import { guardedPlayers, makeSenses, rawPlayers, type PublicSetup, type Senses } from './senses';
import { formatTrace, type TraceLine } from './debug/trace';
import type { Percept, Verdict } from './percepts';
import { Social } from './social/dialogue';
import { Pack } from './pack';
import { botLevel, humanCamp, levelOf, makeMind, type Level } from './mind';
import { Survival } from './survive/agent';
import { chooseAccusation, chooseShot, chooseVision, chooseVote, chooseWolfAccusation, chooseWolfTarget, chooseWolfVote, nightReaction, seerShouldReveal } from './decide';

export { Brain } from './brain';
export { Oracle, ADVANTAGE_CODES, type Advantages, type AdvantageCode } from './oracle';
export { LeakError, HIDDEN_KEYS, type Senses, type PlayerView } from './senses';
export { stream } from './streams';
export { makeRng, SALT } from './rng';
export { Beliefs } from './beliefs';
export { Memory } from './memory';
export type { Percept } from './percepts';
export { parse, normalize } from './social/parser';
export type { SpeechAct } from './social/acts';

/** avantages réglables au salon (clés advA2… de la configuration de partie) */
export const LOBBY_ADVANTAGES = ['A2', 'A3', 'A4', 'A5', 'A6'] as const;

export interface AIOptions {
  /** en test : chaque façade refuse de lire les champs cachés des autres joueurs (LeakError) */
  guard?: boolean;
  /** avantages accordés (par défaut ceux de config/ai.json) */
  advantages?: Partial<Advantages>;
  period?: number;
  maxPerStep?: number;
  /** étape 3 : récolte, craft, retour avant la nuit, regroupement, combats pesés (par défaut oui) */
  survive?: boolean;
  /** en simulation : ce bot tient la place du joueur (niveaux par camp, voir mind.ts botLevel) ; il joue en Difficile */
  focus?: number;
}

/** coût de l'IA mesuré par pas (temps réel, pour information seulement : il n'influe sur aucune décision) */
export interface CostStats { steps: number; p50: number; p99: number; max: number; deferred: number }

const COST_SAMPLES = 4096;
/** observations qu'un bot distrait peut manquer ; un meurtre, une mort, un loup vu ou une vision ne se manquent pas */
const WEAK: Partial<Record<Percept['kind'], true>> = { left: true, accuse: true, vouch: true, vote: true, locClaim: true, seenReport: true };

export class AIController {
  readonly scheduler: AIScheduler;
  readonly oracle: Oracle;
  readonly brains = new Map<number, Brain>();
  /** dialogue : intentions de parole, rythme, réactions (étape 2) */
  readonly social: Social;
  readonly pack: Pack;
  /** survie : économie réelle, objectifs avec engagement, regroupement, combat (étape 3) */
  readonly survive: Survival;
  /** niveau des bots de la partie (Facile, Normal, Difficile) */
  readonly level: Level;
  /** camp du joueur (ou du bot qui le remplace en simulation), pour les niveaux par camp */
  readonly focusCamp: string | null;
  private reveal = new Map<string, boolean>();
  private senses = new Map<number, Senses>();
  private setup: PublicSetup;
  private costs = new Float64Array(COST_SAMPLES);
  private nCost = 0;
  private maxCost = 0;

  constructor(readonly G: Game, readonly opts: AIOptions = {}) {
    const sc = aiCfg.scheduler;
    this.scheduler = new AIScheduler(opts.period ?? sc.deliberatePeriod, opts.maxPerStep ?? sc.maxDeliberationsPerStep);
    const fromCfg: Partial<Advantages> = {};
    const cfg = (G.cfg || {}) as unknown as Record<string, unknown>;
    for (const k of LOBBY_ADVANTAGES) if (cfg['adv' + k] !== undefined) fromCfg[k] = !!Number(cfg['adv' + k]);
    const adv = { ...(aiCfg.advantages as Advantages), ...fromCfg, ...(opts.advantages || {}) };
    for (const k of ADVANTAGE_CODES) adv[k] = !!adv[k];
    this.oracle = new Oracle(G, adv, (id: number) => this.brainOf(id).mind.L.a5);
    this.level = levelOf(G.cfg);
    const fp = opts.focus !== undefined ? G.players[opts.focus] : null;
    this.focusCamp = fp ? fp.camp : humanCamp(G);
    // le nombre de loups est public (affiché au salon) : on le relève une fois, ici, côté moteur
    this.setup = { wolvesTotal: G.players.filter((p) => p.camp === 'loups').length };
    this.pack = new Pack(this);
    this.social = new Social(this);
    this.survive = new Survival(this);
  }

  /** niveau d'un bot : celui de la partie, ou celui de son camp quand la partie règle les deux camps à part */
  levelFor(id: number): Level {
    if (id === this.opts.focus) return 2;
    const p = this.G.players[id];
    return p ? botLevel(this.G.cfg, this.focusCamp, p.camp) : this.level;
  }
  sensesOf(id: number): Senses {
    let s = this.senses.get(id);
    if (!s) { s = makeSenses(this.G, id, this.setup, this.opts.guard ? guardedPlayers(id) : rawPlayers); this.senses.set(id, s); }
    return s;
  }
  brainOf(id: number): Brain {
    let b = this.brains.get(id);
    if (!b) { b = new Brain(id, aiCfg.trace.perBot); b.mind = makeMind(this.G, id, this.levelFor(id)); this.brains.set(id, b); }
    return b;
  }

  /** une observation envoyée par les règles (core/rules.ts, perceive) */
  percept(id: number, pc: Percept): Verdict | void {
    const p = this.G.players[id];
    if (!p || !p.alive || p.human) return;
    const B = this.brainOf(id);
    // attention : les observations faibles (paroles, votes, départs) peuvent passer inaperçues
    if (WEAK[pc.kind] && B.mind.L.attention < 1 && this.oracle.attentionOf(id)() >= B.mind.L.attention) return;
    return B.observe(pc, { t: this.G.time, day: this.G.dayNum, night: this.G.phase === 'night', selfIsWolf: p.camp === 'loups', oracle: this.oracle });
  }
  /** un villageois meurt la nuit : les bots des zones voisines entendent son cri (A6) */
  cry(zone: number): void {
    if (!this.oracle.enabled('A6')) return;
    for (const p of this.G.players) {
      if (!p.alive || p.human) continue;
      const c = this.oracle.deathCry(p.id, zone);
      if (c) this.percept(p.id, { kind: 'cry', zone });
    }
  }
  private ctx(id: number): { b: Brain; s: Senses } { return { b: this.brainOf(id), s: this.sensesOf(id) }; }
  vote(id: number): number {
    const { b, s } = this.ctx(id), rng = this.oracle.rngOf(id);
    return s.myRole === 'loup' ? chooseWolfVote(b, s, rng, this.pack) : chooseVote(b, s, rng, this.G.cfg.cycleLimit);
  }
  vision(id: number): number | undefined { const { b, s } = this.ctx(id), t = chooseVision(b, s, this.oracle.rngOf(id)); return t >= 0 ? t : undefined; }
  shot(id: number): number | undefined { const { b, s } = this.ctx(id), t = chooseShot(b, s, this.oracle.rngOf(id)); return t >= 0 ? t : undefined; }
  accuse(id: number): { target: number; basis: 'saw' | 'attack' | 'vague' } | null {
    const { b, s } = this.ctx(id);
    return s.myRole === 'loup' ? chooseWolfAccusation(b, s, this.oracle.rngOf(id), this.pack) : chooseAccusation(b, s);
  }
  wolfTarget(id: number): { id: number; zone: number } { const { b, s } = this.ctx(id); return chooseWolfTarget(b, s, this.oracle, this.oracle.rngOf(id), this.pack); }
  /** quand voter au Conseil (0 : tout de suite, 1 : à la fin) : les bots sûrs d'eux votent tôt et entraînent la table,
   *  les indécis attendent ; la meute vote tôt sur son bouc émissaire (§12.6) */
  voteAt(id: number): number {
    const { b, s } = this.ctx(id), r = this.oracle.rngOf(id);
    if (s.myRole === 'loup') return s.dayNum >= 2 && this.pack.scapegoat() >= 0 && r.chance(0.7) ? r.range(0, 0.3) : r.range(0.3, 1);
    const top = b.sync(s).top(1, s.publicInfo.alive, id)[0];
    return top && top.p >= 0.8 ? r.range(0, 0.35) : r.range(0.35, 1);
  }
  /** un loup se transforme-t-il devant `wit` témoins ? Sans témoin oui ; avec, seulement quand la nuit s'achève
   *  et que la meute n'a encore tué personne (un témoin vivant le dénoncera au Conseil) */
  mayTransform(id: number, wit: number, stalk: number): boolean {
    if (wit === 0) return true;
    const G = this.G, late = G.phaseT < aiCfg.pack.lateNight;
    return late && G.nightKills === 0 && wit <= 1 && stalk > 6;
  }
  /** la Voyante se révèle-t-elle aujourd'hui ? décidé une fois par jour */
  seerReveal(id: number, wolf: number): boolean {
    const k = id + ':' + this.G.dayNum + ':' + wolf;
    let v = this.reveal.get(k);
    if (v === undefined) { const { b, s } = this.ctx(id); v = seerShouldReveal(b, s, this.oracle.rngOf(id), this.G.cfg.cycleLimit, wolf); this.reveal.set(k, v); }
    return v;
  }
  nightMove(id: number): number | undefined { const b = this.brains.get(id); if (!b || !b.pendingCry) return undefined; return nightReaction(b, this.sensesOf(id), this.oracle.rngOf(id)); }

  /** un pas d'IA, appelé à la fin de chaque R.step */
  step(): void {
    const t0 = performance.now(), G = this.G;
    const ids: number[] = [];
    for (const p of G.players) {
      if (p.alive && !p.human) ids.push(p.id);
      else this.scheduler.forget(p.id);
    }
    this.oracle.record();
    for (const id of this.scheduler.pick(G.time, ids)) this.brainOf(id).deliberate(this.sensesOf(id), this.oracle);
    this.social.tick();
    if (this.opts.survive !== false) this.survive.step();
    const dt = performance.now() - t0;
    this.costs[this.nCost % COST_SAMPLES] = dt; this.nCost++;
    if (dt > this.maxCost) this.maxCost = dt;
  }

  cost(): CostStats {
    const n = Math.min(this.nCost, COST_SAMPLES), a = Array.from(this.costs.subarray(0, n)).sort((x, y) => x - y);
    const q = (f: number): number => (n ? a[Math.min(n - 1, Math.floor(f * n))] : 0);
    return { steps: this.nCost, p50: q(0.5), p99: q(0.99), max: this.maxCost, deferred: this.scheduler.deferred };
  }

  traceOf(id: number): TraceLine[] { return this.brains.get(id)?.trace.all() ?? []; }
  traceText(id: number): string { return formatTrace(id, this.traceOf(id)); }
}

/** branche l'IA sur une partie : R.step appellera G.hooks.ai à la fin de chaque pas */
export function installAI(G: Game, opts: AIOptions = {}): AIController {
  const ctl = new AIController(G, opts);
  G.aiCtl = ctl;
  G.hooks.ai = (): void => ctl.step();
  G.hooks.aiPercept = (id: number, pc: Percept): void => { ctl.percept(id, pc); };
  G.hooks.aiCry = (zone: number): void => ctl.cry(zone);
  G.hooks.aiVote = (id: number): number => ctl.vote(id);
  G.hooks.aiSeerPick = (id: number): number | undefined => ctl.vision(id);
  G.hooks.aiHunterPick = (id: number): number | undefined => ctl.shot(id);
  G.hooks.aiAccuse = (id: number) => ctl.accuse(id);
  G.hooks.aiWolfTarget = (id: number) => ctl.wolfTarget(id);
  G.hooks.aiNightMove = (id: number): number | undefined => ctl.nightMove(id);
  G.hooks.aiSpeak = (id: number): boolean => ctl.social.speak(id);
  G.hooks.aiHear = (id: number, text: string) => ctl.social.hear(id, text);
  G.hooks.aiVoteAt = (id: number): number => ctl.voteAt(id);
  G.hooks.aiMayTransform = (id: number, wit: number, stalk: number): boolean => ctl.mayTransform(id, wit, stalk);
  G.hooks.aiSeerReveal = (id: number, wolf: number): boolean => ctl.seerReveal(id, wolf);
  G.hooks.aiSeerClaimed = (seer: number, wolf: number): void => ctl.social.onSeerClaim(seer, wolf);
  if (opts.survive !== false) {
    const sv = ctl.survive;
    G.hooks.aiDayBot = (id: number, dt: number, busy: boolean): boolean => sv.dayBot(id, dt, busy);
    G.hooks.aiNightBot = (id: number): boolean => sv.nightBot(id);
    G.hooks.aiBrawl = (id: number): boolean => sv.combat.brawl(id);
    G.hooks.aiReply = (t: number, a: number): number => sv.combat.reply(t, a);
    G.hooks.aiJoin = (d: number, w: number, t: number): boolean => sv.combat.join(d, w, t);
    G.hooks.aiZoneTask = (id: number) => sv.zoneTask(id);
  }
  return ctl;
}
export function aiOf(G: Game): AIController | undefined { return G.aiCtl; }
