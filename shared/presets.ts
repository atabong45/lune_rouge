// Préréglages de difficulté (Facile, Moyen, Difficile), partagés par le menu solo et le salon multijoueur.
// Un préréglage ne fait que choisir des valeurs parmi les règles existantes (core/config/balance.json, cfgSpec) :
// il ne change aucune règle par défaut. La difficulté est celle du joueur : en solo, les bots de son camp et ceux
// d'en face n'ont pas le même niveau (botLevelAlly / botLevelFoe, voir core/ai/mind.ts botLevel).
// Les valeurs de niveau viennent d'un calibrage par simulation (docs/ROADMAP_UX.md, lot 2).

export interface Preset { id: 'facile' | 'moyen' | 'difficile'; icon: string; name: string; desc: string; cfg: Record<string, number> }

/** les réglages qu'un préréglage fixe ; tout le reste garde sa valeur */
export const PRESET_KEYS = ['botLevel', 'botLevelAlly', 'botLevelFoe', 'advA2', 'advA3', 'advA4', 'advA5', 'advA6', 'revealOnDeath',
  'councilLen', 'dayLen', 'nightLen', 'oreCuivre', 'oreFer', 'oreDiamant', 'foodHeal'] as const;

export const PRESETS: Preset[] = [
  {
    id: 'facile', icon: '🙂', name: 'Facile',
    desc: 'Tes alliés sont malins, tes adversaires distraits. Plus de temps pour le Conseil, plus de minerai, la nourriture soigne mieux.',
    cfg: { botLevel: 2, botLevelAlly: 2, botLevelFoe: 0, advA2: 1, advA3: 1, advA4: 1, advA5: 1, advA6: 1, revealOnDeath: 2, councilLen: 60, dayLen: 300, nightLen: 120, oreCuivre: 1.5, oreFer: 1.5, oreDiamant: 1.5, foodHeal: 1.5 }
  },
  {
    id: 'moyen', icon: '😐', name: 'Moyen',
    desc: 'Les deux camps jouent à peu près aussi bien : à toi de faire la différence.',
    cfg: { botLevel: 2, botLevelAlly: 1, botLevelFoe: 1, advA2: 1, advA3: 1, advA4: 1, advA5: 1, advA6: 1, revealOnDeath: 2, councilLen: 50, dayLen: 240, nightLen: 120, oreCuivre: 1, oreFer: 1, oreDiamant: 1, foodHeal: 1 }
  },
  {
    id: 'difficile', icon: '😈', name: 'Difficile',
    desc: 'Tes adversaires sont attentifs et n\'oublient rien, tes alliés moins. À la mort, seul le camp est révélé. Moins de minerai.',
    cfg: { botLevel: 2, botLevelAlly: 1, botLevelFoe: 2, advA2: 1, advA3: 1, advA4: 1, advA5: 1, advA6: 1, revealOnDeath: 1, councilLen: 40, dayLen: 240, nightLen: 120, oreCuivre: 0.8, oreFer: 0.8, oreDiamant: 0.8, foodHeal: 0.8 }
  }
];

/** le préréglage auquel une configuration correspond exactement, ou null (« Personnalisé ») */
export function presetOf(cfg: Record<string, number | undefined>): Preset | null {
  for (const p of PRESETS) if (Object.keys(p.cfg).every((k) => Number(cfg[k]) === p.cfg[k])) return p;
  return null;
}

export function presetById(id: string | null | undefined): Preset {
  return PRESETS.find((p) => p.id === id) || PRESETS[1];
}
