// Points d'entrée de l'IA des bots, appelés par core/rules.ts (crochet G.hooks.ai), core/room.ts et tools/sim.ts.
// Voir docs/AI_DESIGN.md. Étape 0 : les cerveaux observent sans changer aucune décision du jeu.
import type { Game } from '../types';
import aiCfg from './config/ai.json';
import { AIScheduler } from './scheduler';
import { Brain } from './brain';
import { ADVANTAGE_CODES, Oracle, type Advantages } from './oracle';
import { guardedPlayers, makeSenses, rawPlayers, type PublicSetup, type Senses } from './senses';
import { formatTrace, type TraceLine } from './debug/trace';

export { Brain } from './brain';
export { Oracle, ADVANTAGE_CODES, type Advantages, type AdvantageCode } from './oracle';
export { LeakError, HIDDEN_KEYS, type Senses, type PlayerView } from './senses';
export { stream } from './streams';
export { makeRng, SALT } from './rng';

export interface AIOptions {
  /** en test : chaque façade refuse de lire les champs cachés des autres joueurs (LeakError) */
  guard?: boolean;
  /** avantages accordés (par défaut ceux de config/ai.json) */
  advantages?: Partial<Advantages>;
  period?: number;
  maxPerStep?: number;
}

/** coût de l'IA mesuré par pas (temps réel, pour information seulement : il n'influe sur aucune décision) */
export interface CostStats { steps: number; p50: number; p99: number; max: number; deferred: number }

const COST_SAMPLES = 4096;

export class AIController {
  readonly scheduler: AIScheduler;
  readonly oracle: Oracle;
  readonly brains = new Map<number, Brain>();
  private senses = new Map<number, Senses>();
  private setup: PublicSetup;
  private costs = new Float64Array(COST_SAMPLES);
  private nCost = 0;
  private maxCost = 0;

  constructor(readonly G: Game, readonly opts: AIOptions = {}) {
    const sc = aiCfg.scheduler;
    this.scheduler = new AIScheduler(opts.period ?? sc.deliberatePeriod, opts.maxPerStep ?? sc.maxDeliberationsPerStep);
    const adv = { ...(aiCfg.advantages as Advantages), ...(opts.advantages || {}) };
    for (const k of ADVANTAGE_CODES) adv[k] = !!adv[k];
    this.oracle = new Oracle(G, adv);
    // le nombre de loups est public (affiché au salon) : on le relève une fois, ici, côté moteur
    this.setup = { wolvesTotal: G.players.filter((p) => p.role === 'loup').length };
  }

  private sensesOf(id: number): Senses {
    let s = this.senses.get(id);
    if (!s) { s = makeSenses(this.G, id, this.setup, this.opts.guard ? guardedPlayers(id) : rawPlayers); this.senses.set(id, s); }
    return s;
  }
  brainOf(id: number): Brain {
    let b = this.brains.get(id);
    if (!b) { b = new Brain(id, aiCfg.trace.perBot); this.brains.set(id, b); }
    return b;
  }

  /** un pas d'IA, appelé à la fin de chaque R.step */
  step(): void {
    const t0 = performance.now(), G = this.G;
    const ids: number[] = [];
    for (const p of G.players) {
      if (p.alive && !p.human) ids.push(p.id);
      else this.scheduler.forget(p.id);
    }
    for (const id of this.scheduler.pick(G.time, ids)) this.brainOf(id).deliberate(this.sensesOf(id), this.oracle);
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
  return ctl;
}
export function aiOf(G: Game): AIController | undefined { return G.aiCtl; }
