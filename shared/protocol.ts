// Protocole client <-> serveur (JSON sur WebSocket). Le même protocole sert en solo (Room exécutée dans le navigateur).
// Règle d'or : le client envoie des INTENTIONS, le serveur décide. Tout message entrant passe par validateClientMsg.
import type { Cfg, CfgInput } from '../core/types';

export const PROTOCOL_VERSION = 1;
export const MAX_MSG_BYTES = 2048;        // taille maximale d'un message client
export const MAX_CHAT = 140;
export const MAX_NAME = 14;

// ---------- Client -> serveur : salon ----------
export type LobbyMsg =
  | { t: 'hello'; v: number; name: string; token?: string }
  | { t: 'create'; rules?: CfgInput }
  | { t: 'join'; code: string }
  | { t: 'rules'; rules: CfgInput }
  | { t: 'start' }
  | { t: 'leave' }
  | { t: 'report'; id: number; why?: string }
  | { t: 'ping'; n?: number };

// ---------- Client -> serveur : en jeu ----------
export type GameMsg =
  | { t: 'mv'; x: number; z: number; yaw: number; f: number }           // f : bits 1 sprint, 2 nage, 4 roulade
  | { t: 'atk'; yaw: number }
  | { t: 'dodge' }
  | { t: 'gather'; k: string; i: number }
  | { t: 'gcancel' }
  | { t: 'craft'; id: string }
  | { t: 'item'; a: 'equip' | 'repair' | 'upgrade' | 'drop' | 'eat'; i: number; id: string }
  | { t: 'unequip'; slot: number }
  | { t: 'eat' }
  | { t: 'tf' }
  | { t: 'travel'; to: number }
  | { t: 'vote'; id: number }
  | { t: 'say'; text: string }
  | { t: 'pack'; text: string }
  | { t: 'inspect'; id: number }
  | { t: 'shoot'; id: number }
  /** pouvoir du rôle (core/powers.ts) : id = cible, -1 sans cible */
  | { t: 'power'; id: number }
  | { t: 'spec'; id: number };
export type ClientMsg = LobbyMsg | GameMsg;

// ---------- Serveur -> client ----------
export interface PublicPlayer { id: number; name: string; color: number; hat: number }
export interface ZoneInfo { id: number; sizeIdx: number; mx: number; my: number; neighbors: number[]; parent: number; dist: number; biome: string; biome2: string | null; phi: number; name: string }
export interface LobbyState { code: string; host: number; you: number; started: boolean; rules: Cfg; members: { id: number; name: string; online: boolean }[] }
/** ligne d'instantané d'un joueur : [id, x, z, yaw, drapeaux, pv %, forme (0 humain, 1 loup), casque, plastron, jambières, bottes, arme] */
export type PlayerRow = number[];
/** ligne d'instantané d'un animal : [index, x, z, yaw, drapeaux, pv %] */
export type AnimalRow = number[];
export interface SelfState { hp: number; mhp: number; ht: number; rg: number; fm: 0 | 1; fx: [string, number, number][]; al: 0 | 1; ar: number; rv: number; rw: string; insp: 0 | 1; z: number; vz: number; safe: 0 | 1;
  /** rôle actuel (l'Apprentie peut devenir Voyante) */ ro: string;
  /** pouvoir du rôle : nom, icône, utilisable maintenant, cibles possibles (null : sans cible) */ pw: { n: string; i: string; can: number; tg: number[] | null } | null;
  /** Loup Traqueur : [id de la proie, zone] */ tq?: number[] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GameEv = { k: string; [key: string]: any };
export type ServerMsg =
  | { t: 'welcome'; v: number; token: string; name: string }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'left' }
  | { t: 'err'; code: string; msg: string }
  | { t: 'pong'; n?: number }
  | { t: 'init'; you: number; seed: number; cfg: Cfg; zones: ZoneInfo[]; players: PublicPlayer[]; role: string; camp: string; time: number; solo: boolean }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { t: 'zone'; id: number; content: any; brume: number[]; x: number; z: number; spawn: boolean }
  | { t: 's'; ph: string; pt: number; d: number; tm: number; me: SelfState; pl: PlayerRow[]; an: AnimalRow[]; hu: number; ht?: number; bn?: number[] }
  | { t: 'e'; ev: GameEv[] }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { t: 'inv'; inv: any[]; equip: any[]; weapon: number }
  | { t: 'log'; l: { id: number; t: number; from: number; text: string; kind: string; zone: number }[] }
  | { t: 'know'; knows: Record<number, string>; saw: Record<number, boolean>; dead: number[] }
  | { t: 'council'; c: { votes: Record<number, number>; resolved: boolean; result: number | null; counts?: Record<number, number>; none?: number; bonus?: Record<number, number> | null; nv?: number[] } | null }
  | { t: 'fix'; x: number; z: number }
  | { t: 'over'; winner: string; reason: string; roles: string[]; stats: { kills: number; executed: number }; day: number; story?: GameStory };

/** ce qui s'est passé pendant la partie, envoyé à la fin pour l'écran de fin (frise, votes, titres) */
export interface GameStory {
  /** morts dans l'ordre : joueur, jour, phase, cause (night, murder, other, vote, hunter), tueur (-1 si aucun) */
  deaths: { id: number; day: number; ph: string; cause: string; by: number }[];
  /** chaque Conseil : jour, condamné (-1 : personne), votes [votant, cible (-1 : personne)], voix du Crieur */
  councils: { day: number; result: number; votes: [number, number][]; bonus?: Record<number, number> | null }[];
}

export const FLAG = { MOVE: 1, SPRINT: 2, SWIM: 4, ROLL: 8, SWING: 16, GATHER_LOW: 32, GATHER_TREE: 64, GATHER_ORE: 128, HOWL: 256, EAT: 512 } as const;
export const AFLAG = { MOVE: 1, WIND: 2, LEAP: 4, ATK: 8, CHASE: 16 } as const;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown, lo: number, hi: number): v is number => isNum(v) && Number.isInteger(v) && v >= lo && v <= hi;
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Nettoie un pseudo : caractères imprimables, longueur bornée. Renvoie '' si inutilisable. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}
export function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT);
}

/** Valide un message client déjà décodé. Renvoie le message typé, ou null s'il est invalide (aucune confiance au client). */
export function validateClientMsg(m: unknown): ClientMsg | null {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello': return isInt(o.v, 0, 999) && isStr(o.name, 64) && (o.token === undefined || isStr(o.token, 80)) ? { t: 'hello', v: o.v, name: o.name, token: o.token as string | undefined } : null;
    case 'create': return o.rules === undefined || isRules(o.rules) ? { t: 'create', rules: o.rules as CfgInput | undefined } : null;
    case 'join': return isStr(o.code, 12) && /^[A-Za-z0-9]{4,12}$/.test(o.code) ? { t: 'join', code: o.code.toUpperCase() } : null;
    case 'rules': return isRules(o.rules) ? { t: 'rules', rules: o.rules as CfgInput } : null;
    case 'start': case 'leave': case 'dodge': case 'gcancel': case 'eat': case 'tf': return { t: o.t } as ClientMsg;
    case 'report': return isInt(o.id, 0, 63) && (o.why === undefined || isStr(o.why, 200)) ? { t: 'report', id: o.id, why: o.why as string | undefined } : null;
    case 'ping': return o.n === undefined || isNum(o.n) ? { t: 'ping', n: o.n as number | undefined } : null;
    case 'mv': return isNum(o.x) && isNum(o.z) && isNum(o.yaw) && isInt(o.f, 0, 15) && Math.abs(o.x) < 2000 && Math.abs(o.z) < 2000 ? { t: 'mv', x: o.x, z: o.z, yaw: o.yaw, f: o.f } : null;
    case 'atk': return isNum(o.yaw) ? { t: 'atk', yaw: o.yaw } : null;
    case 'gather': return isStr(o.k, 12) && isInt(o.i, 0, 100000) ? { t: 'gather', k: o.k, i: o.i } : null;
    case 'craft': return isStr(o.id, 40) ? { t: 'craft', id: o.id } : null;
    case 'item': return isStr(o.a, 10) && ['equip', 'repair', 'upgrade', 'drop', 'eat'].includes(o.a) && isInt(o.i, 0, 64) && isStr(o.id, 40) ? { t: 'item', a: o.a as 'equip', i: o.i, id: o.id } : null;
    case 'unequip': return isInt(o.slot, 0, 3) ? { t: 'unequip', slot: o.slot } : null;
    case 'travel': return isInt(o.to, 0, 500) ? { t: 'travel', to: o.to } : null;
    case 'vote': return isInt(o.id, -1, 63) ? { t: 'vote', id: o.id } : null;
    case 'inspect': case 'shoot': case 'spec': return isInt(o.id, 0, 63) ? { t: o.t, id: o.id } as ClientMsg : null;
    case 'power': return isInt(o.id, -1, 63) ? { t: 'power', id: o.id } : null;
    case 'say': case 'pack': { const text = cleanText(o.text); return text ? { t: o.t, text } as ClientMsg : null; }
    default: return null;
  }
}
function isRules(r: unknown): boolean {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const ks = Object.keys(r as object);
  if (ks.length > 80) return false;
  return ks.every((k) => k.length < 30 && (typeof (r as Record<string, unknown>)[k] === 'number' || typeof (r as Record<string, unknown>)[k] === 'boolean'));
}
