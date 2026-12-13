// Façade Senses : tout ce qu'un bot a le droit de savoir, et rien d'autre (docs/AI_DESIGN.md §4.1).
// Le cerveau ne reçoit jamais G ni un Player complet. Les informations cachées (rôles, camps,
// soupçons des autres) ne passent que par l'Oracle (oracle.ts), qui est la seule porte prévue.
import { Rules as R } from '../index';
import type { Game, Phase, Player } from '../types';

/** ce que l'on voit d'un autre joueur à l'œil nu : jamais de rôle ni de camp */
export interface PlayerView {
  readonly id: number; readonly name: string; readonly zone: number;
  /** position, seulement quand la zone est simulée en détail (un humain la regarde) */
  readonly x?: number; readonly z?: number;
  readonly form: 'human' | 'wolf'; readonly hpRatio: number; readonly gearScore: number; readonly inTransit: boolean;
}
/** ce que tout le monde sait : nombre de loups annoncé au salon, morts, phase */
export interface PublicInfo {
  readonly wolvesTotal: number; readonly playersTotal: number;
  readonly alive: readonly number[]; readonly dead: readonly number[];
  readonly names: readonly string[];
}
/** ce que le bot sait de lui-même */
export interface SelfView {
  readonly id: number; readonly zone: number; readonly x: number; readonly z: number;
  readonly hp: number; readonly maxHp: number; readonly form: 'human' | 'wolf'; readonly food: number;
  readonly inTransit: boolean; readonly dest: number; readonly gear: readonly number[]; readonly alive: boolean;
}
export interface Senses {
  readonly selfId: number;
  readonly now: number; readonly phase: Phase; readonly dayNum: number; readonly phaseLeft: number;
  readonly myRole: string;
  /** coéquipiers connus légitimement (la meute pour un loup), vide sinon */
  readonly packMates: readonly number[];
  readonly publicInfo: PublicInfo;
  self(): SelfView;
  /** joueurs de sa zone (avantage A2 : la liste complète, sans test de distance) */
  visiblePlayers(): readonly PlayerView[];
  /** voisins dans le graphe des zones (public) */
  neighbors(zone: number): readonly number[];
}

/** champs d'un autre joueur que la façade n'a jamais le droit de lire */
export const HIDDEN_KEYS: readonly string[] = ['role', 'camp', 'knows', 'sus', 'sawWolf', 'sawAtk', 'ai', 'claimed', 'inspected'];

/** source des joueurs vue par la façade : en test, chaque autre joueur est enveloppé dans un Proxy qui refuse les champs cachés */
export type PlayerSource = (G: Game) => readonly Player[];
export const rawPlayers: PlayerSource = (G) => G.players;

export class LeakError extends Error {}
/** enveloppe de test : toute lecture d'un champ caché d'un autre joueur lève une LeakError */
export function guardedPlayers(selfId: number): PlayerSource {
  const cache = new WeakMap<Player, Player>();
  const wrap = (p: Player): Player => {
    if (p.id === selfId) return p;
    let w = cache.get(p);
    if (!w) {
      w = new Proxy(p, {
        get(t, k, r) { if (typeof k === 'string' && HIDDEN_KEYS.includes(k)) throw new LeakError('fuite : lecture de ' + k + ' du joueur ' + t.id + ' par le bot ' + selfId); return Reflect.get(t, k, r); },
        ownKeys() { throw new LeakError('fuite : énumération du joueur ' + p.id + ' par le bot ' + selfId); }
      });
      cache.set(p, w);
    }
    return w;
  };
  return (G) => G.players.map(wrap);
}

/** informations publiques fixées au début de la partie (le nombre de loups est affiché au salon) */
export interface PublicSetup { wolvesTotal: number }

export function makeSenses(G: Game, selfId: number, setup: PublicSetup, src: PlayerSource = rawPlayers): Senses {
  const players = (): readonly Player[] => src(G);
  const me = (): Player => G.players[selfId];
  const view = (p: Player): PlayerView => {
    const shown = G.isViewed(p.zone) && p.transit <= 0;
    return { id: p.id, name: p.name, zone: p.zone, x: shown ? p.x : undefined, z: shown ? p.z : undefined, form: p.form,
      hpRatio: p.maxHp > 0 ? p.hp / p.maxHp : 0, gearScore: R.gearScore(p), inTransit: p.transit > 0 };
  };
  return {
    selfId,
    get now() { return G.time; }, get phase() { return G.phase; }, get dayNum() { return G.dayNum; }, get phaseLeft() { return Math.max(0, G.phaseT); },
    get myRole() { const q = me(); return q.camp === 'loups' ? 'loup' : q.role; },     // tous les rôles de loups jouent comme le loup de base
    get packMates() { const k = me().knows; return Object.keys(k).map(Number).filter((id) => k[id] === 'loup' && me().camp === 'loups'); },
    get publicInfo() {
      const ps = players(), alive: number[] = [], dead: number[] = [];
      for (const p of ps) (p.alive ? alive : dead).push(p.id);
      return { wolvesTotal: setup.wolvesTotal, playersTotal: ps.length, alive, dead, names: ps.map((p) => p.name) };
    },
    self() {
      const p = me();
      return { id: p.id, zone: p.zone, x: p.x, z: p.z, hp: p.hp, maxHp: p.maxHp, form: p.form, food: p.food ?? 0,
        inTransit: p.transit > 0, dest: p.dest, gear: R.tiersOf(p).slice(), alive: p.alive };
    },
    visiblePlayers() {
      const s = me(); if (!s.alive || s.transit > 0) return [];
      const out: PlayerView[] = [];
      for (const p of players()) if (p.id !== selfId && p.alive && p.zone === s.zone && p.transit <= 0) out.push(view(p));
      return out;
    },
    neighbors(zone) { return G.world.zones[zone]?.neighbors ?? []; }
  };
}
