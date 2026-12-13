// Mini-guide de quête : un seul conseil à la fois, choisi selon la phase, le rôle et l'équipement.
// Les règles sont dans config/guide.json (ordre = priorité) : on peut en ajouter sans toucher au code.
import cfg from './config/guide.json';

export interface GuideRule { id: string; when: string[]; camp?: string; text: string }
export interface GuideCtx {
  phase: string; phaseT: number; nightLen: number; dayNum: number; camp: string; wolf: boolean; alive: boolean;
  hp: number; maxHp: number; armorTier: number; hasWeapon: boolean; hasFood: boolean;
}

const COND: Record<string, (c: GuideCtx) => boolean> = {
  assembly: (c) => c.phase === 'assembly',
  day: (c) => c.phase === 'day',
  dayStart: (c) => c.phase === 'day' && c.phaseT > 60,
  councilSoon: (c) => c.phase === 'day' && c.phaseT <= 60,
  council: (c) => c.phase === 'council',
  nightStart: (c) => c.phase === 'night' && c.nightLen - c.phaseT < 30,
  night: (c) => c.phase === 'night',
  lowHp: (c) => c.hp / Math.max(1, c.maxHp) < 0.35,
  wolfForm: (c) => c.wolf,
  humanForm: (c) => !c.wolf,
  noWeapon: (c) => !c.hasWeapon && !c.wolf,
  noArmor: (c) => c.armorTier < 0,
  armorBelowFer: (c) => c.armorTier < 1,
  armorBelowDiamant: (c) => c.armorTier < 2,
  noFood: (c) => !c.hasFood,
};

export const RULES: GuideRule[] = (cfg as { rules: GuideRule[] }).rules;

/** le conseil à afficher, ou null ; `hidden` : conseils masqués par le joueur */
export function pickTip(c: GuideCtx, hidden: Record<string, boolean> = {}): GuideRule | null {
  if (!c.alive) return null;
  for (const r of RULES) {
    if (r.camp && r.camp !== c.camp) continue;
    if (!r.when.every((w) => COND[w] ? COND[w](c) : false)) continue;
    if (hidden[r.id]) return null;          // masqué : on n'en montre pas un moins important à la place
    return r;
  }
  return null;
}
export const CONDITIONS = Object.keys(COND);
