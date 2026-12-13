// Personnalité et niveau d'un bot (docs/AI_DESIGN.md §14).
// - Le niveau (Facile, Normal, Difficile) donne une « adresse » entre 0 et 1, qui règle ce que le bot remarque,
//   combien de temps il s'en souvient, quels indices il sait recouper, son bruit de décision et la coordination
//   de la meute. Aucune triche : un bot adroit voit la même chose qu'un bot maladroit, il en tire seulement plus.
//   En Normal, l'adresse dépend du nombre de joueurs (table réglée par simulation) pour viser une partie
//   équilibrée quelle que soit la taille ; Facile vaut 0 et Difficile 1 partout.
// - La personnalité (un des profils de config/ai.json, un peu bruité) donne à chaque bot sa façon d'être :
//   crédule ou méfiant, bavard ou taiseux, audacieux ou prudent, suiveur ou indépendant.
// Tout est tiré du flux du bot : à graine égale, mêmes têtes.
import aiCfg from './config/ai.json';
import { stream } from './streams';
import { SALT } from './rng';
import type { Game } from '../types';

export type Level = 0 | 1 | 2;
/** réglages concrets d'un bot, tirés de son adresse */
export interface LevelCfg {
  name: string;
  /** adresse, de 0 (Facile) à 1 (Difficile) */
  skill: number;
  /** part des observations faibles (paroles, votes, départs, présences) que le bot remarque */
  attention: number;
  /** demi-vie, en jours, du poids d'un indice dans la mémoire (0 : pas d'oubli) */
  memoryDays: number;
  /** bruit de décision au vote */
  noise: number;
  /** poids du jugement après coup des votes et des paroles quand les rôles se révèlent (E40 à E44, E51, E52) */
  judge: number;
  /** poids du recoupement des lieux : zone du meurtre, alibis, nuit passée ensemble (E10, E11, E13, E20, E21, E53) */
  cross: number;
  /** certitude minimale pour accuser au Conseil */
  accuseMinP: number;
  /** chance de vérification d'un alibi par l'avantage A5 */
  a5: number;
  /** coordination de la meute : 0 chacun pour soi, 1 cible et bouc émissaire communs, 2 tout (alibis couverts, faux témoin, fausse Voyante, sacrifice) */
  pack: number;
}
export interface Traits { credulity: number; suspicion: number; sociability: number; boldness: number; follower: number }
export interface Mind { level: Level; L: LevelCfg; profile: string; traits: Traits }

interface LevelDef { name: string; skill: Record<string, number>; pack: number }
const DEFS = aiCfg.levels as LevelDef[];
export const LEVEL_NAMES = DEFS.map((d) => d.name);
export const PROFILES = aiCfg.profiles as Record<string, Traits>;

/** niveau de la partie (clé botLevel de la configuration, Difficile par défaut depuis les rôles de décembre 2026) */
export function levelOf(cfg: unknown): Level {
  const v = Number((cfg as Record<string, unknown> | undefined)?.botLevel);
  return (v === 0 || v === 1 ? v : 2) as Level;
}

/** niveau voulu par la configuration pour une clé donnée (botLevelAlly, botLevelFoe), ou null si absent */
function levelKey(cfg: unknown, key: string): Level | null {
  const raw = (cfg as Record<string, unknown> | undefined)?.[key];
  if (raw === undefined || raw === null || raw === '') return null;
  const v = Number(raw);
  return v === 0 || v === 1 || v === 2 ? v as Level : null;
}

/** Niveau d'un bot. Par défaut celui de la partie (botLevel). Si la configuration donne botLevelAlly / botLevelFoe
 *  et que les humains sont tous du même camp (partie solo, ou plusieurs joueurs du même camp), les bots de ce camp
 *  prennent botLevelAlly et ceux d'en face botLevelFoe : la difficulté devient celle du joueur, pas celle des bots.
 *  focusCamp : le camp du ou des joueurs (null si aucun ou si les humains sont dans des camps différents). */
export function botLevel(cfg: unknown, focusCamp: string | null, camp: string): Level {
  const base = levelOf(cfg);
  if (!focusCamp) return base;
  return levelKey(cfg, camp === focusCamp ? 'botLevelAlly' : 'botLevelFoe') ?? base;
}

/** camp commun des humains de la partie, ou null */
export function humanCamp(G: Game): string | null {
  const camps = new Set(G.players.filter((p) => p.human).map((p) => p.camp));
  return camps.size === 1 ? [...camps][0] : null;
}

/** adresse d'un niveau pour n joueurs : interpolation linéaire dans la table du niveau */
export function skillFor(level: Level, n: number): number {
  const pts = Object.entries(DEFS[level].skill).map(([k, v]) => [Number(k), v]).sort((a, b) => a[0] - b[0]);
  if (n <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x0, y0] = pts[i - 1];
    if (n <= x1) return y0 + (y1 - y0) * (n - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

/** réglages concrets d'un niveau pour une partie de n joueurs */
export function levelCfg(level: Level, n: number): LevelCfg {
  const s = skillFor(level, n), lo = aiCfg.skill.lo, hi = aiCfg.skill.hi;
  const mix = (k: keyof typeof lo): number => lo[k] + (hi[k] - lo[k]) * s;
  const forget = mix('forget');
  return {
    name: DEFS[level].name, skill: s, attention: mix('attention'), memoryDays: forget > 0.01 ? 1 / forget : 0,
    noise: mix('noise'), judge: mix('judge'), cross: mix('cross'), accuseMinP: mix('accuseMinP'), a5: mix('a5'), pack: DEFS[level].pack
  };
}

/** réglages du niveau de cette partie (pour un camp donné quand les niveaux diffèrent selon le camp) */
export function gameLevel(G: Game, camp?: string, focusCamp: string | null = humanCamp(G)): LevelCfg {
  return levelCfg(camp ? botLevel(G.cfg, focusCamp, camp) : levelOf(G.cfg), G.players.length);
}

/** tire la personnalité d'un bot, une fois pour toute la partie */
export function makeMind(G: Game, id: number, level: Level): Mind {
  const r = stream(G, id, SALT.mind), names = Object.keys(PROFILES), profile = r.pick(names), base = PROFILES[profile];
  const t = {} as Traits;
  for (const k of Object.keys(base) as (keyof Traits)[]) t[k] = Math.min(1, Math.max(0, base[k] + r.range(-aiCfg.traitNoise, aiCfg.traitNoise)));
  return { level, L: levelCfg(level, G.players.length), profile, traits: t };
}
