// Types publics du noyau. Les modules hérités (data, world, rules, inv, effects) sont en JavaScript porté ;
// ces interfaces décrivent ce que le reste du code a le droit d'utiliser.

export type Phase = 'assembly' | 'day' | 'council' | 'night';
export type Camp = 'village' | 'loups';
export type Form = 'human' | 'wolf';

export interface Cfg {
  maxPlayers: number; wolfRatio: number; zonesPerPlayer: number; density: number; maxNeighbors: number;
  oreCuivre: number; oreFer: number; oreDiamant: number; oreNetherite: number;
  dayLen: number; day1Len: number; nightLen: number; councilLen: number; assemblyLen: number;
  cycleLimit: number; foodHeal: number; botFood: number; fillBots: number; botTarget: number;
  /** IA des bots : avantages (0/1) et niveau (0 Facile, 1 Normal, 2 Difficile) */
  advA2?: number; advA3?: number; advA4?: number; advA5?: number; advA6?: number; botLevel?: number; botLevelAlly?: number; botLevelFoe?: number;
  /** rôles : 0 composition auto, 1 libre (cases role_<id>) ; ce qui est révélé à la mort : 0 rien, 1 camp, 2 rôle */
  roleMode?: number; revealOnDeath?: number;
  [k: `role_${string}`]: number;
}
export type CfgInput = Partial<Record<keyof Cfg, number | boolean>>;

export interface ActiveEffect { id: string; lvl: number; t: number; src: string }
export interface EffectMods { dmg: number; speed: number; endu: number; stamRegen: number; hp: number; taken: number; regen: number; natRegen: number; vis: number; luck: number }
export interface EffectDef { stat: keyof EffectMods; step: number; mode: 'mult' | 'add'; name: string; icon: string; good: boolean; desc: string }
export interface PassiveDef { src: string; when: { role?: string; roles?: string[]; camp?: Camp; form?: Form; phase?: Phase[] }; effects: [string, number][] }

export interface Gear { id: string; dur: number; max: number }
export interface Stack { id: string; n: number }
export type InvItem = Gear | Stack;

export interface Player {
  id: number; name: string; color: number; hat: number; human: boolean; role: string; camp: Camp; alive: boolean;
  zone: number; x: number; z: number; form: Form; hp: number; maxHp: number;
  gear: number[]; weapon: number; equip: (Gear | null)[] | null; inv?: InvItem[];
  transit: number; dest: number; hurtT: number; iframes: number; safeT: number; fx: ActiveEffect[];
  knows: Record<number, 'loup' | 'village'>; sawWolf: Record<number, boolean>; sawAtk: Record<number, boolean>; sus: Record<number, number>;
  assist: number; inspected: boolean; regenT?: number; healMult?: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ai: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}
export interface Zone {
  id: number; sizeIdx: number; size: string; sizeLabel: string; R: number; mr: number; mx: number; my: number;
  neighbors: number[]; parent: number; dist: number; biome: string; biome2: string | null; phi: number; name: string;
  visited: boolean; known: boolean; brume: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  content: any; terrain: any;
}
export interface World { seed: number; cfg: Cfg; zones: Zone[]; edges: [number, number][]; maxDist: number }
export interface LogEntry { id: number; t: number; from: number; text: string; kind: string; zone: number; to?: number }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface GameEvent { t: string; zone?: number; to?: number; id?: number; [k: string]: any }
export interface Fight { wolf: number; target: number; manual: boolean; any?: boolean; inRange: boolean; noDef?: boolean; ttl?: number; idle?: number }
export interface Council { votes: Record<number, number>; resolved: boolean; result: number | null; counts?: Record<number, number>; none?: number; endT: number; /** voix d'office (Crieur) */ bonus?: Record<number, number> | null }
export interface Game {
  seed: number; cfg: Cfg; world: World; players: Player[]; human: Player; n: number; time: number;
  phase: Phase; phaseT: number; dayNum: number; fights: Fight[]; council: Council | null;
  over: { winner: Camp; reason: string } | null; log: LogEntry[]; seq: number; events: GameEvent[];
  hunter: { id: number; t: number } | null; brumeNext: number[]; claims: Record<number, boolean>;
  stats: { kills: number; executed: number }; viewZone: number;
  isViewed(zid: number): boolean; say(from: number, text: string, kind?: string, zone?: number): void; tell(to: number, text: string, kind?: string): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  hooks: any; rng: any; collect: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}
export interface Terrain {
  height(x: number, z: number): number; radiusAt(a: number): number; inLava(x: number, z: number): boolean; heat(x: number, z: number): boolean;
  land(x: number, z: number): boolean; slope(x: number, z: number): number; biomeAt(x: number, z: number): string;
  lava: { x: number; z: number; y: number; rimR: number } | null;
  /** chemins vers les zones voisines (angle depuis le centre de la zone) */
  exits: { to: number; a: number }[]; EXIT_HALF: number;
  exitAt(x: number, z: number, margin: number, half?: number): number; exitTo(to: number): { to: number; a: number } | null;
}
export interface NewGameOpts { seed?: number; n?: number; cfg?: CfgInput; humans?: { name: string }[]; name?: string; role?: string; autoplay?: boolean; headless?: boolean }
