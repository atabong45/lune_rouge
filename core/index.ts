// Point d'entrée du noyau : charge les modules hérités dans l'ordre et expose une façade typée.
import { LR } from './lr';
import './data';
import './effects';
import './world';
import './rules';
import './inv';
import './roles';
import './powers';
import type { ActiveEffect, Cfg, CfgInput, EffectDef, EffectMods, Game, NewGameOpts, PassiveDef, Phase, Player, Terrain, World, Zone } from './types';

export * from './types';
export { LR };

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Données du jeu (objets, recettes, biomes, faune, rôles). */
export const D: any = LR.D;
/** Inventaire et fabrication (fonctions pures sur un joueur). */
export const Inv: any = LR.Inv;
/** Moteur de règles hérité ; les signatures utiles sont décrites ci-dessous. */
export const Rules: {
  newGame(opts: NewGameOpts): Game; step(G: Game, dt: number): void;
  damage(G: Game, attacker: Player | null, victim: Player, raw: number, src?: 'env'): void;
  statsOf(p: Player): { hp: number; def: number; spd: number; force: number; luck: number; vis: number; endu: number; fire: number };
  tiersOf(p: Player): number[]; refresh(p: Player, G?: Game): void; mods(G: Game, p: Player): EffectMods; effects(G: Game, p: Player): ActiveEffect[];
  addEffect(G: Game, p: Player, id: string, level: number, dur: number, src?: string): ActiveEffect | null;
  baseDmg(p: Player): number; dmgMult(G: Game, p: Player): number; speedMult(G: Game, p: Player): number; enduMult(G: Game, p: Player): number;
  hitInterval(p: Player): number; gearScore(p: Player): number; globalChat(G: Game): boolean;
  transform(G: Game, p: Player): boolean; revert(G: Game, p: Player): boolean;
  humanVote(G: Game, targetId: number, voter?: Player): boolean; humanSay(G: Game, text: string, speaker?: Player): boolean | 'alone';
  packSay(G: Game, text: string, speaker?: Player): boolean; inspect(G: Game, targetId: number, seer?: Player): 'loup' | 'village' | 'trouble' | null;
  hunterShoot(G: Game, targetId: number): void; takeOver(G: Game, p: Player): void; giveBack(G: Game, p: Player): void;
  kill(G: Game, victim: Player, killer: Player | null, cause: string): void; alive(G: Game): Player[];
  [k: string]: any;
} = LR.Rules;
export const Effects: {
  DEFS: Record<string, EffectDef>; CAPS: Record<string, [number, number]>; PASSIVES: PassiveDef[]; MAX_LEVEL: number; ROMAN: string[];
  add(p: Player, id: string, level: number, dur: number, src?: string): ActiveEffect | null; remove(p: Player, id: string, src?: string): number;
  clear(p: Player, src?: string): void; tick(p: Player, dt: number): boolean; active(p: Partial<Player>, phase?: Phase | null): ActiveEffect[];
  mods(p: Partial<Player>, phase?: Phase | null): EffectMods; serialize(p: Partial<Player>, phase?: Phase | null): [string, number, number][];
  addPassive(p: PassiveDef): PassiveDef;
} = LR.Effects;
export const makeCfg: (over?: CfgInput | null) => Cfg = LR.makeCfg;
export const generateWorld: (seed: number, nPlayers: number, cfg?: Cfg) => World = LR.generateWorld;
export const terrainOf: (world: World, zone: Zone) => Terrain = LR.terrainOf;
export const ensureContent: (world: World, zone: Zone) => any = LR.ensureContent;
export const nextHop: (world: World, from: number, to: number, avoidBrume?: boolean) => number = LR.nextHop;
export const rollLoot: (rng: () => number, danger: number, luck: number) => { items: Record<string, number>; gear: string[] } = LR.rollLoot;
export const makeRng: (seed: number) => any = LR.rng;
export { registerRole, roleQuota, specialRoles, rolesPresent } from './roles';
/** Pouvoirs des rôles (core/powers.ts). */
export const Pow: {
  info(G: Game, p: Player): { n: string; i: string; can: number; tg: number[] | null } | null;
  use(G: Game, p: Player, targetId: number): string;
  canBrew(G: Game, p: Player): boolean; brewed(G: Game, p: Player): void; drink(G: Game, p: Player, item: any): void;
  metToday(G: Game, a: Player, id: number): boolean; metEver(a: Player, id: number): boolean; packTarget(G: Game): number;
  [k: string]: any;
} = LR.Pow;
