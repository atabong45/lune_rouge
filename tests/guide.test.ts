import { describe, it, expect } from 'vitest';
import { pickTip, RULES, CONDITIONS, type GuideCtx } from '../client/src/guide';

const base: GuideCtx = { phase: 'day', phaseT: 200, nightLen: 120, dayNum: 1, camp: 'village', wolf: false, alive: true, hp: 30, maxHp: 30, armorTier: -1, hasWeapon: false, hasFood: true };

describe('mini-guide de quête', () => {
  it('chaque règle n\'utilise que des conditions connues', () => {
    for (const r of RULES) for (const w of r.when) expect(CONDITIONS).toContain(w);
  });
  it('choisit le conseil selon la phase, le camp et l\'équipement', () => {
    expect(pickTip(base)!.id).toBe('weapon');
    expect(pickTip({ ...base, hasWeapon: true })!.id).toBe('armorCu');
    expect(pickTip({ ...base, hasWeapon: true, armorTier: 0 })!.id).toBe('armorFe');
    expect(pickTip({ ...base, phaseT: 40 })!.id).toBe('councilSoon');
    expect(pickTip({ ...base, phaseT: 40, camp: 'loups' })!.id).toBe('councilSoonWolf');
    expect(pickTip({ ...base, phase: 'night', phaseT: 110, camp: 'loups' })!.id).toBe('huntStart');
    expect(pickTip({ ...base, phase: 'night', phaseT: 50, camp: 'loups', wolf: true })!.id).toBe('hunt');
    expect(pickTip({ ...base, hp: 5 })!.id).toBe('lowhpEat');
    expect(pickTip({ ...base, alive: false })).toBeNull();
  });
  it('un conseil masqué n\'est pas remplacé par un moins important', () => {
    expect(pickTip(base, { weapon: true })).toBeNull();
  });
});
