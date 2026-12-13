// Préréglages de difficulté (shared/presets.ts) et niveaux de bots par camp (core/ai/mind.ts).
import { describe, expect, it } from 'vitest';
import { D, Rules as R, makeCfg } from '../core/index';
import { installAI } from '../core/ai/index';
import { botLevel } from '../core/ai/mind';
import { PRESETS, presetOf } from '../shared/presets';
import type { CfgInput } from '../core/types';

describe('préréglages', () => {
  it('ne règlent que des paramètres existants, dans leurs bornes', () => {
    for (const p of PRESETS) for (const [k, v] of Object.entries(p.cfg)) {
      const sp = D.CFG_SPEC[k];
      expect(sp, k).toBeDefined();
      expect(v).toBeGreaterThanOrEqual(sp[1]); expect(v).toBeLessThanOrEqual(sp[2]);
    }
  });
  it('se reconnaissent dans une configuration complète', () => {
    for (const p of PRESETS) expect(presetOf(makeCfg(p.cfg as CfgInput) as unknown as Record<string, number>)?.id).toBe(p.id);
  });
  it('la configuration par défaut garde le même niveau partout', () => {
    expect(botLevel({ botLevel: 2, botLevelAlly: -1, botLevelFoe: -1 }, 'village', 'loups')).toBe(2);
    expect(botLevel({ botLevel: 1 }, 'village', 'village')).toBe(1);
  });
});

describe('niveaux par camp', () => {
  it('les bots du camp du joueur et ceux d\'en face prennent chacun leur niveau', () => {
    const G = R.newGame({ seed: 7, n: 12, headless: true, cfg: { botLevelAlly: 2, botLevelFoe: 0 } as CfgInput });
    const ai = installAI(G, {});
    const me = G.human.camp;
    for (const p of G.players) if (!p.human) expect(ai.brainOf(p.id).mind.level).toBe(p.camp === me ? 2 : 0);
  });
  it('sans réglage par camp, tous les bots ont le niveau de la partie', () => {
    const G = R.newGame({ seed: 7, n: 12, headless: true, cfg: { botLevel: 1 } as CfgInput });
    const ai = installAI(G, {});
    for (const p of G.players) if (!p.human) expect(ai.brainOf(p.id).mind.level).toBe(1);
  });
});
