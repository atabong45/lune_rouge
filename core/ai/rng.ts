// Hasard des bots : un flux par bot et par usage, dérivé de la graine de la partie.
// Ne consomme jamais G.rng : ajouter ou retirer un tirage côté IA ne change donc pas le reste de la partie.
// Même algorithme que LR.rng (core/world.ts), réécrit ici pour que core/ai ne dépende pas du code hérité.

export interface Rng {
  (): number;
  range(lo: number, hi: number): number;
  int(lo: number, hi: number): number;
  pick<T>(arr: readonly T[]): T;
  chance(p: number): boolean;
}

/** générateur mulberry32 avec quelques aides */
export function makeRng(seed: number): Rng {
  let a = (seed >>> 0) || 1;
  const f = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = f as Rng;
  r.range = (lo, hi) => lo + (hi - lo) * f();
  r.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  r.pick = (arr) => arr[Math.floor(f() * arr.length)];
  r.chance = (p) => f() < p;
  return r;
}

/** usages séparés : chaque usage a son propre flux, pour qu'un nouveau tirage dans l'un ne décale pas les autres */
export const SALT = {
  /** déplacements et récolte des bots visibles (ZoneSim) */
  zoneMove: 0x51a7,
  /** points d'arrivée dans une zone vue */
  zoneSpawn: 0x2b9d,
  /** cerveau : délibération, paroles, avantages (étapes suivantes) */
  brain: 0x7c3f,
  oracle: 0x4e1d,
  /** paroles : choix des phrases, délais de réaction, rythme du Conseil */
  speech: 0x3a91,
  /** meute : bouc émissaire, contre-déclaration */
  pack: 0x6d2b,
  /** personnalité, puis attention (ce que le bot remarque) */
  mind: 0x1f57,
  attention: 0x5c83,
  /** survie : trajets, fuites, renforts, regroupement (étape 3) */
  survive: 0x2d4f
} as const;

/** graine d'un flux : rng(seed ^ (id × 0x9e3779b1) ^ salt), comme le prévoit docs/AI_DESIGN.md §15.5 */
export function streamSeed(seed: number, id: number, salt: number): number {
  return (seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0;
}
