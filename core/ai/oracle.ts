// L'Oracle : la seule porte entre le cerveau d'un bot et l'information qu'il ne pourrait pas voir lui-même.
// Chaque méthode est un avantage accordé volontairement (docs/AI_DESIGN.md §4 bis), qu'on peut couper
// un par un. Le test de fuite (tests/ai.test.ts) vérifie qu'aucun autre chemin n'existe.
//
// A1 à A6 sont branchés (A5 vérifie les alibis du tchat depuis l'étape 2).
// A7 arrive à l'étape 3. Le hasard de l'Oracle vient du flux du bot (SALT.oracle), jamais de G.rng.
import type { Game } from '../types';
import aiCfg from './config/ai.json';
import { gameLevel } from './mind';
import { stream } from './streams';
import { SALT } from './rng';

export type AdvantageCode = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7';
export type Advantages = Record<AdvantageCode, boolean>;
export const ADVANTAGE_CODES: readonly AdvantageCode[] = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];

export interface ZoneKnowledge { zone: number; biome: string; neighbors: readonly number[] }
export interface ScentReading { zone: number; villagers: number }
/** alibi à vérifier : « j'étais en zone Z » pendant la période (jour, nuit ou non) */
export interface LocationClaim { zone: number; day: number; night: boolean }
export interface DeathCry { zone: number; t: number }

export class Oracle {
  /** nombre d'usages de chaque avantage (affiché par la simulation et la trace) */
  /** A5 : vérifications faites par bot et par jour */
  private checks = new Map<string, number>();
  readonly uses: Record<AdvantageCode, number> = { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0 };

  constructor(private G: Game, readonly adv: Advantages, private a5Of: (botId: number) => number = () => gameLevel(G).a5) {}

  enabled(code: AdvantageCode): boolean { return !!this.adv[code]; }
  /** flux de hasard propre aux décisions d'un bot (pas un avantage : juste son « humeur ») */
  rngOf(botId: number) { return stream(this.G, botId, SALT.brain); }
  /** flux de l'attention (ce qu'un bot remarque ou laisse passer), séparé pour ne pas décaler les décisions */
  attentionOf(botId: number) { return stream(this.G, botId, SALT.attention); }

  /** A1 : carte connue (biomes et voisins de toutes les zones) ; sans A1, seulement la zone où l'on est */
  zoneMap(botId: number): ZoneKnowledge[] {
    const zs = this.G.world.zones, here = this.G.players[botId].zone;
    const list = this.enabled('A1') ? zs : zs.filter((z) => z.id === here);
    if (this.enabled('A1')) this.uses.A1++;
    return list.map((z) => ({ zone: z.id, biome: z.biome, neighbors: z.neighbors }));
  }

  /** A2 : qui est dans ma zone, sans test de distance ; sans A2, liste vide (la vue de la façade prendra le relais) */
  zoneRoster(botId: number, zone: number): number[] {
    if (!this.enabled('A2')) return [];
    const me = this.G.players[botId];
    if (!me.alive || me.transit > 0 || me.zone !== zone) return [];
    this.uses.A2++;
    return this.G.players.filter((p) => p.alive && p.id !== botId && p.zone === zone && p.transit <= 0).map((p) => p.id);
  }

  /** A3 : flair du loup. Nombre de villageois par zone, dans sa zone et jusqu'à `range` liaisons, un peu flou */
  wolfScent(wolfId: number, range: number = aiCfg.scent.range): ScentReading[] {
    const G = this.G, me = G.players[wolfId];
    if (!this.enabled('A3') || !me.alive || me.camp !== 'loups') return [];
    this.uses.A3++;
    const rng = stream(G, wolfId, SALT.oracle), dist = new Map<number, number>([[me.zone, 0]]), queue = [me.zone];
    while (queue.length) {
      const z = queue.shift() as number, d = dist.get(z) as number;
      if (d >= range) continue;
      for (const nb of G.world.zones[z].neighbors) if (!dist.has(nb)) { dist.set(nb, d + 1); queue.push(nb); }
    }
    const out: ScentReading[] = [];
    for (const [zone] of dist) {
      if (G.world.zones[zone].brume) continue;
      let n = 0;
      for (const p of G.players) if (p.alive && p.zone === zone && p.transit <= 0 && p.camp !== 'loups') n++;
      if (rng.chance(aiCfg.scent.blur)) n = Math.max(0, n + (rng.chance(0.5) ? 1 : -1));
      out.push({ zone, villagers: n });
    }
    return out;
  }
  /** A4 : intuition sur un joueur croisé. Rapport de vraisemblance faible (1,1 à 1,25), faux une fois sur trois environ */
  hunch(botId: number, target: number): number {
    const t = this.G.players[target];
    if (!this.enabled('A4') || !t) return 1;
    this.uses.A4++;
    const h = aiCfg.hunch, rng = stream(this.G, botId, SALT.oracle);
    const lr = rng.range(h.lrMin, h.lrMax), right = !rng.chance(h.wrong), wolf = t.camp === 'loups';
    return wolf === right ? lr : 1 / lr;
  }
  /** relevé des positions réelles par période (côté moteur), pour A5 ; appelé environ une fois par seconde */
  private truth = new Map<string, Map<number, Map<number, number>>>();
  private lastRecord = -1;
  record(): void {
    const G = this.G;
    if (G.time - this.lastRecord < 1) return;
    this.lastRecord = G.time;
    const key = G.dayNum + (G.phase === 'night' ? 'n' : 'd');
    let m = this.truth.get(key);
    if (!m) { m = new Map(); this.truth.set(key, m); if (this.truth.size > 6) this.truth.delete(this.truth.keys().next().value as string); }
    for (const p of G.players) {
      if (!p.alive || p.transit > 0) continue;
      let z = m.get(p.id);
      if (!z) { z = new Map(); m.set(p.id, z); }
      z.set(p.zone, (z.get(p.zone) || 0) + 1);
    }
  }
  /** A5 : vérification partielle d'un alibi (« j'étais en zone Z cette nuit ») : une fois sur deux, le bot « sait »
   *  si c'est vrai (le joueur a passé au moins un quart de la période dans cette zone). Rapport de vraisemblance
   *  0,7 si vrai, 4,0 si faux (E21 / E20), 1 quand l'avantage ne répond pas. */
  claimCheck(botId: number, speaker: number, claim: LocationClaim): number {
    const G = this.G, sp = G.players[speaker];
    if (!this.enabled('A5') || !sp) return 1;
    const z = this.truth.get(claim.day + (claim.night ? 'n' : 'd'))?.get(speaker);
    if (!z) return 1;
    const cc = aiCfg.claimCheck, dk = botId + ':' + G.dayNum;
    if ((this.checks.get(dk) || 0) >= cc.perDay) return 1;
    if (!stream(G, botId, SALT.oracle).chance(this.a5Of(botId))) return 1;
    this.checks.set(dk, (this.checks.get(dk) || 0) + 1);
    this.uses.A5++;
    let tot = 0; for (const [, c] of z) tot += c;
    return (z.get(claim.zone) || 0) >= 0.25 * tot ? 0.7 : cc.lrWrong;
  }
  /** A6 : un bot d'une zone voisine entend le cri d'une victime de la nuit */
  deathCry(botId: number, zone: number): DeathCry | null {
    const G = this.G, me = G.players[botId];
    if (!this.enabled('A6') || !me.alive || me.transit > 0 || me.zone === zone) return null;
    if (G.world.zones[me.zone].neighbors.indexOf(zone) < 0) return null;
    this.uses.A6++;
    return { zone, t: G.time };
  }
}
