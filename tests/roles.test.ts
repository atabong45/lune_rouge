import { describe, expect, it } from 'vitest';
import { D, Effects as E, Pow, Rules as R } from '../core/index';
import type { Game, Player } from '../core/types';

/* Rôles de décembre 2026 (docs/ROLES_DESIGN.md) : composition, rencontres et pouvoirs. */

const game = (n = 12, seed = 7, cfg = {}): Game => R.newGame({ seed, n, autoplay: true, headless: true, cfg });
/** donne un rôle à un joueur (et le camp qui va avec) */
function as(G: Game, p: Player, role: string): Player { p.role = role; p.camp = D.ROLES[role].camp; R.refresh(p, G); return p; }
function toPhase(G: Game, ph: string): void { let g = 0; while (G.phase !== ph && !G.over && g++ < 20000) R.step(G, 0.25); }
/** fait se rencontrer deux joueurs (même zone, hors de la vue du joueur : la même zone suffit) */
function meet(G: Game, a: Player, b: Player): void { a.metDay = a.metDay || {}; b.metDay = b.metDay || {}; a.metDay[b.id] = b.metDay[a.id] = G.dayNum; a.metEver = { ...(a.metEver || {}), [b.id]: true }; }

describe('composition des rôles', () => {
  it('un tiers de loups, des rôles spéciaux plafonnés, l\'Apprentie seulement avec la Voyante', () => {
    for (let n = 4; n <= 30; n++) for (let s = 1; s <= 4; s++) {
      const roles = D.roleList(n, R.newGame({ seed: s, n: 4, autoplay: true, headless: true }).rng);
      expect(roles).toHaveLength(n);
      roles.forEach((r: string) => expect(D.ROLES[r], r).toBeTruthy());
      const wolves = roles.filter((r: string) => D.ROLES[r].camp === 'loups');
      expect(wolves.length).toBe(Math.max(1, Math.min(Math.floor((n - 1) / 2), Math.round(n * 0.33))));
      if (wolves.length >= 2) expect(wolves).toContain('loup');
      const vill = roles.filter((r: string) => D.ROLES[r].camp === 'village'), spec = vill.filter((r: string) => r !== 'villageois');
      expect(spec.length).toBeLessThanOrEqual(Math.max(1, Math.floor(vill.length * 0.4)));
      if (roles.includes('apprentie')) expect(roles).toContain('voyante');
    }
  });
  it('composition libre : seuls les rôles cochés par l\'hôte', () => {
    const G = game(12, 3, { roleMode: 1, role_voyante: 0, role_chasseur: 0, role_guerisseuse: 1, role_doyen: 1, role_loup_alpha: 1, role_loup_masque: 0, role_loup_hurleur: 0, role_sentinelle: 0 });
    const roles = G.players.map((p) => p.role).sort();
    expect(roles).toContain('guerisseuse'); expect(roles).toContain('doyen'); expect(roles).toContain('loup_alpha');
    expect(roles).not.toContain('voyante'); expect(roles).not.toContain('chasseur');
  });
  it('en solo, le rôle demandé est toujours attribué au joueur', () => {
    for (const role of Object.keys(D.ROLES)) {
      const G = R.newGame({ seed: 11, n: 8, role });
      expect(G.players[0].role).toBe(role);
      expect(G.players[0].camp).toBe(D.ROLES[role].camp);
    }
  });
});

describe('mécaniques communes', () => {
  it('la régénération rend 5 % des PV max par seconde et par niveau', () => {
    const G = game(), p = G.players[1], q = G.players[2];      // q : témoin sans effet (régénération naturelle)
    toPhase(G, 'day');
    q.maxHp = p.maxHp; p.hp = q.hp = 10; p.hunger = q.hunger = 100; R.addEffect(G, p, 'regeneration', 2, 10, 't');
    for (let i = 0; i < 4; i++) { R.step(G, 0.25); q.maxHp = p.maxHp; }
    expect(p.hp - q.hp).toBeCloseTo(p.maxHp * 0.1, 0);
  });
  it('l\'Immunité annule tous les dégâts', () => {
    const G = game(), p = G.players[2];
    toPhase(G, 'day');
    p.safeT = 0; R.addEffect(G, p, 'immunite', 1, 5, 't'); const hp = p.hp;
    R.damage(G, G.players[3], p, 50);
    expect(p.hp).toBe(hp);
  });
  it('deux joueurs restés 5 s ensemble se sont rencontrés', () => {
    const G = game(8, 2);
    toPhase(G, 'day');
    G.viewZone = -1;
    const [a, b] = [G.players[1], G.players[2]];
    a.zone = b.zone = 3; a.transit = b.transit = 0;
    for (let i = 0; i < 6 * 4; i++) { R.step(G, 0.25); a.zone = b.zone = 3; a.transit = b.transit = 0; }
    expect(Pow.metToday(G, a, b.id)).toBe(true);
    expect(Pow.metEver(b, a.id)).toBe(true);
  });
});

describe('pouvoirs du village', () => {
  it('Voyante : seulement un joueur rencontré ; 60 % vrai, 30 % trouble, 10 % faux ; le Masqué paraît villageois', () => {
    const G = game(12, 5), v = as(G, G.players[1], 'voyante'), w = as(G, G.players[2], 'loup'), m = as(G, G.players[3], 'loup_masque');
    toPhase(G, 'night');
    expect(R.inspect(G, w.id, v)).toBeNull();      // pas rencontré
    const tally: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) { v.inspected = false; delete v.knows[w.id]; meet(G, v, w); const r = R.inspect(G, w.id, v)!; tally[r] = (tally[r] || 0) + 1; }
    expect(tally.loup / 2000).toBeCloseTo(0.6, 1); expect(tally.trouble / 2000).toBeCloseTo(0.3, 1); expect(tally.village / 2000).toBeCloseTo(0.1, 1);
    let masked = 0;
    for (let i = 0; i < 400; i++) { v.inspected = false; meet(G, v, m); if (R.inspect(G, m.id, v) === 'loup') masked++; }
    expect(masked / 400).toBeLessThan(0.2);       // seulement par fausse vision
  });
  it('Chasseur : 60 % mortel, 30 % blessure grave, 10 % raté', () => {
    const G = game(12, 6), h = as(G, G.players[1], 'chasseur');
    const t: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) { const q = { ...G.players[2], hp: 100, maxHp: 100 } as Player; const r = Pow.hunterShot(G, h, q); t[r] = (t[r] || 0) + 1; if (r === 'hurt') { expect(q.hp).toBeGreaterThanOrEqual(1 - 1e-9); expect(q.hp).toBeLessThanOrEqual(50); } }
    expect(t.kill / 3000).toBeCloseTo(0.6, 1); expect(t.hurt / 3000).toBeCloseTo(0.3, 1); expect(t.miss / 3000).toBeCloseTo(0.1, 1);
  });
  it('Doyen : survit une fois la nuit (1 PV, Immunité, Régénération IV, Vitesse II), meurt la seconde', () => {
    const G = game(12, 8), d = as(G, G.players[1], 'doyen');
    toPhase(G, 'night'); d.safeT = 0;
    R.damage(G, G.players[2], d, 9999);
    expect(d.alive).toBe(true); expect(d.hp).toBeGreaterThan(0);
    const ids = d.fx.map((f) => f.id + f.lvl);
    expect(ids).toEqual(expect.arrayContaining(['immunite1', 'regeneration4', 'vitesse2']));
    d.fx = []; R.refresh(d, G); d.safeT = 0;
    R.damage(G, G.players[2], d, 9999);
    expect(d.alive).toBe(false);
  });
  it('Doyen exécuté : le village est maudit jusqu\'à l\'aube du surlendemain', () => {
    const G = game(12, 9), d = as(G, G.players[1], 'doyen');
    toPhase(G, 'council');
    R.kill(G, d, null, 'vote');
    const v = G.players.find((p) => p.alive && p.camp === 'village')!;
    expect(E.mods(v, 'day').luck).toBeLessThan(0);
    expect(G.curseUntil).toBe(G.dayNum + 2);
  });
  it('Simplet : épargné une fois au Conseil, puis ne vote plus', () => {
    const G = game(12, 10), s = as(G, G.players[1], 'simplet');
    toPhase(G, 'council');
    expect(Pow.spare(G, s)).toBe(true); expect(s.alive).toBe(true); expect(s.noVote).toBe(true);
    expect(R.humanVote(G, 2, s)).toBe(false);
    expect(Pow.spare(G, s)).toBe(false);
  });
  it('Crieur : sa cible commence le Conseil avec 2 voix', () => {
    const G = game(12, 12), c = as(G, G.players[1], 'crieur'), t = G.players[2];
    toPhase(G, 'day'); c.metEver = { [t.id]: true };
    expect(Pow.crier(G, c, t.id)).toBe(true);
    expect(Pow.crier(G, c, t.id)).toBe(false);     // une fois par jour
    toPhase(G, 'council');
    expect(G.council!.bonus).toEqual({ [t.id]: 2 });
  });
  it('Guérisseuse : soin à moins de 10 m, qui disparaît à sa mort', () => {
    const G = game(12, 13), h = as(G, G.players[1], 'guerisseuse'), t = G.players[2];
    toPhase(G, 'day');
    G.viewZone = -1; h.zone = t.zone = 2; h.transit = t.transit = 0;
    expect(Pow.heal(G, h, t.id)).toBe(true);
    expect(E.mods(t, 'day').taken).toBeCloseTo(0.8);
    expect(Pow.heal(G, h, t.id)).toBe(false);      // une fois par jour
    R.kill(G, h, null, 'other');
    expect(t.fx.some((f) => f.src === 'soin:' + h.id)).toBe(false);
  });
  it('Apprentie voyante : devient Voyante à la mort de la Voyante', () => {
    const G = game(12, 14), v = as(G, G.players[1], 'voyante'), a = as(G, G.players[2], 'apprentie');
    toPhase(G, 'day');
    R.kill(G, v, null, 'other');
    expect(a.role).toBe('voyante');
  });
  it('Sentinelle : prévenue d\'un loup transformé dans sa zone, pas de la Louve furtive', () => {
    const G = game(12, 15), s = as(G, G.players[1], 'sentinelle'), w = as(G, G.players[2], 'loup'), f = as(G, G.players[3], 'louve_furtive');
    toPhase(G, 'night');
    G.viewZone = -1;
    for (const p of [s, w, f]) { p.zone = 4; p.transit = 0; }
    w.form = 'wolf'; f.form = 'wolf';
    for (let i = 0; i < 8; i++) { R.step(G, 0.25); for (const p of [s, w, f]) { p.zone = 4; p.transit = 0; } }
    expect(s.sentN).toBe(1);
  });
});

describe('pouvoirs des loups', () => {
  it('Loup Hurleur : Lenteur II et Vulnérabilité I aux non-loups de sa zone et des voisines, une fois par nuit', () => {
    const G = game(12, 16), h = as(G, G.players[1], 'loup_hurleur'), v = G.players.find((p) => p.camp === 'village' && p.alive)!;
    toPhase(G, 'night');
    h.transit = v.transit = 0; v.zone = h.zone;
    expect(Pow.howl(G, h)).toBe(true);
    expect(E.mods(v, 'night').speed).toBeCloseTo(0.8);
    expect(Pow.howl(G, h)).toBe(false);
  });
  it('Loup Alpha : Force I à la meute transformée proche ; sa mort affaiblit la meute', () => {
    const G = game(12, 17), a = as(G, G.players[1], 'loup_alpha'), w = as(G, G.players[2], 'loup');
    toPhase(G, 'night');
    G.viewZone = -1;
    for (const p of [a, w]) { p.zone = 5; p.transit = 0; p.form = 'wolf'; }
    for (let i = 0; i < 6; i++) { R.step(G, 0.25); for (const p of [a, w]) { p.zone = 5; p.transit = 0; } }
    expect(w.fx.some((f) => f.id === 'force' && f.src === 'alpha')).toBe(true);
    R.kill(G, a, null, 'other');
    expect(w.fx.some((f) => f.src === 'alpha-mort')).toBe(true);
  });
  it('Loup Devin : une fois par partie, un joueur rencontré le jour même', () => {
    const G = game(12, 18), d = as(G, G.players[1], 'loup_devin'), t = G.players.find((p) => p.camp === 'village' && p.alive)!;
    toPhase(G, 'night');
    d.devinUsed = false; meet(G, d, t);
    expect(Pow.probe(G, d, t.id)).toBe(true);
    expect(Pow.probe(G, d, t.id)).toBe(false);
  });
  it('tous les rôles de loups se transforment et jouent la nuit', () => {
    const G = game(16, 19);
    toPhase(G, 'night');
    for (const p of G.players.filter((q) => q.camp === 'loups' && q.alive)) expect(R.transform(G, p) || p.form === 'wolf').toBe(true);
  });
});

describe('parties complètes', () => {
  it('avec tous les rôles en jeu, les parties vont au bout sans erreur', () => {
    const all: Record<string, number> = { roleMode: 1 };
    for (const id of Object.keys(D.ROLES)) if (D.ROLES[id].wave > 0) all['role_' + id] = 1;
    for (const n of [8, 12, 20, 30]) for (let s = 1; s <= 3; s++) {
      const G = R.newGame({ seed: s * 13 + n, n, autoplay: true, headless: true, cfg: all });
      let g = 0; while (!G.over && g++ < 40000) { R.step(G, 0.25); G.events.length = 0; }
      expect(G.over, 'n=' + n + ' graine ' + (s * 13 + n)).toBeTruthy();
    }
  });
});

describe('réglages de décembre 2026 (2)', () => {
  it('limite de jours automatique : nombre de loups + 4, sauf si l\'hôte la fixe', () => {
    for (const n of [6, 12, 24]) {
      const G = game(n, 21), w = G.players.filter((p) => p.camp === 'loups').length;
      expect(G.cfg.cycleLimit).toBe(w + 4);
    }
    expect(game(12, 21, { cycleLimit: 9 }).cfg.cycleLimit).toBe(9);
  });
  it('les bots sont en Difficile par défaut', () => {
    expect(game().cfg.botLevel).toBe(2);
  });
});
