/* eslint-disable @typescript-eslint/no-explicit-any -- partie de test manipulée à la main */
// IA des bots, étape 5 : niveaux (Facile, Normal, Difficile) et personnalités.
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { installAI } from '../core/ai/index';
import { levelCfg, levelOf, makeMind, PROFILES, skillFor } from '../core/ai/mind';

describe('IA : niveaux et personnalités', () => {
  it('le niveau vient de la configuration, Normal par défaut', () => {
    expect(levelOf({})).toBe(1); expect(levelOf({ botLevel: 0 })).toBe(0); expect(levelOf({ botLevel: 2 })).toBe(2);
    expect(levelOf({ botLevel: 7 })).toBe(1); expect(levelOf(undefined)).toBe(1);
  });
  it('Facile vaut 0 et Difficile 1 partout ; Normal suit sa table selon la taille', () => {
    for (const n of [6, 10, 30]) { expect(skillFor(0, n)).toBe(0); expect(skillFor(2, n)).toBe(1); }
    const a = skillFor(1, 8), b = skillFor(1, 12), m = skillFor(1, 10);
    expect(m).toBeCloseTo((a + b) / 2, 6);
    const easy = levelCfg(0, 12), hard = levelCfg(2, 12);
    expect(easy.attention).toBeLessThan(hard.attention); expect(easy.noise).toBeGreaterThan(hard.noise);
    expect(hard.memoryDays).toBe(0); expect(easy.memoryDays).toBeGreaterThan(0);
    expect(easy.pack).toBe(0); expect(hard.pack).toBe(2);
  });
  it('chaque bot a une personnalité stable, tirée de son flux', () => {
    const G1 = R.newGame({ seed: 9, n: 16, headless: true }), G2 = R.newGame({ seed: 9, n: 16, headless: true });
    const seen = new Set<string>();
    for (let id = 0; id < 16; id++) {
      const a = makeMind(G1, id, 1), b = makeMind(G2, id, 1);
      expect(a).toEqual(b);
      expect(Object.keys(PROFILES)).toContain(a.profile);
      for (const v of Object.values(a.traits)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      seen.add(a.profile);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
  it('en Facile, les loups ne se coordonnent pas (ni bouc émissaire, ni fausse Voyante)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const G = R.newGame({ seed, n: 12, autoplay: true, headless: true, cfg: { botLevel: 0 } }), ctl: any = installAI(G);
      for (let i = 0; i < 20000 && !G.over; i++) { R.step(G, 0.25); if (G.phase === 'council') expect(ctl.pack.scapegoat()).toBe(-1); }
      expect(ctl.pack.counterClaimer).toBe(-1); expect(ctl.social.stats.covers).toBe(0);
    }
  });
});
