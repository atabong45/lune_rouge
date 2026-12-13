// L'Oracle : la seule porte entre le cerveau d'un bot et l'information qu'il ne pourrait pas voir lui-même.
// Chaque méthode est un avantage accordé volontairement (docs/AI_DESIGN.md §4 bis), qu'on peut couper
// un par un. Le test de fuite (tests/ai.test.ts) vérifie qu'aucun autre chemin n'existe.
//
// Étape 0 : l'interface et les interrupteurs existent ; seul A2 (présences de sa zone) et A1 (carte) sont branchés.
// A3 à A6 arrivent à l'étape 1, A7 à l'étape 3. Tant qu'ils ne sont pas codés, ils renvoient une réponse neutre.
import type { Game } from '../types';

export type AdvantageCode = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7';
export type Advantages = Record<AdvantageCode, boolean>;
export const ADVANTAGE_CODES: readonly AdvantageCode[] = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'];

export interface ZoneKnowledge { zone: number; biome: string; neighbors: readonly number[] }
export interface ScentReading { zone: number; villagers: number }
export interface LocationClaim { zone: number; t: number }
export interface DeathCry { zone: number; t: number }

export class Oracle {
  /** nombre d'usages de chaque avantage (affiché par la simulation et la trace) */
  readonly uses: Record<AdvantageCode, number> = { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0 };

  constructor(private G: Game, readonly adv: Advantages) {}

  enabled(code: AdvantageCode): boolean { return !!this.adv[code]; }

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

  /** A3 : flair du loup (étape 1) */
  wolfScent(_wolfId: number): ScentReading[] { return []; }
  /** A4 : intuition, rapport de vraisemblance borné et bruité ; 1 = aucun indice (étape 1) */
  hunch(_botId: number, _target: number): number { return 1; }
  /** A5 : vérification partielle d'un alibi ; 1 = aucun indice (étape 1) */
  claimCheck(_botId: number, _speaker: number, _claim: LocationClaim): number { return 1; }
  /** A6 : cris de mort entendus dans les zones voisines (étape 1) */
  deathCry(_botId: number): DeathCry[] { return []; }
}
