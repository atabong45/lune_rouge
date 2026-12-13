/* eslint-disable @typescript-eslint/no-explicit-any -- partie de test manipulée à la main */
// IA des bots, étape 4 : la meute (bouc émissaire, sacrifice, contre-déclaration de Voyante, alibis couverts).
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { installAI } from '../core/ai/index';
import { seerShouldReveal } from '../core/ai/decide';
import { stream } from '../core/ai/streams';

/** joue une partie entière et appelle `each` à chaque pas */
function play(seed: number, n: number, each: (G: any, ctl: any) => void) {
  const G = R.newGame({ seed, n, autoplay: true, headless: true }), ctl = installAI(G);
  for (let i = 0; i < 20000 && !G.over; i++) { R.step(G, 0.25); each(G, ctl); }
  return { G, ctl };
}

describe('IA : la meute', () => {
  it('le bouc émissaire est toujours un villageois vivant qui ne s\'est pas annoncé Voyante', () => {
    let seen = 0;
    for (const seed of [1, 2, 3, 4]) play(seed, 12, (G, ctl) => {
      if (G.phase !== 'council') return;
      const sg = ctl.pack.scapegoat();
      if (sg < 0) return;
      seen++;
      const p = G.players[sg];
      expect(p.alive).toBe(true); expect(p.camp).not.toBe('loups');
      if (ctl.pack['sgDay'] === G.dayNum && G.claims[sg]) return;   // annoncé après le choix du jour : on le garde jusqu'à demain
      expect(G.claims[sg]).toBeFalsy();
    });
    expect(seen).toBeGreaterThan(0);
  });

  it('sacrifice : un loup ne lâche un coéquipier que s\'il est perdu d\'avance', () => {
    const G = R.newGame({ seed: 3, n: 12, autoplay: true, headless: true }), ctl = installAI(G);
    const wolves = G.players.filter((p) => p.camp === 'loups').map((p) => p.id), m = wolves[0];
    expect(ctl.pack.doomed(m, new Map([[m, 6], [5, 1]]), 12)).toBe(true);     // 6 voix sur 12 : perdu
    expect(ctl.pack.doomed(m, new Map([[m, 3], [5, 3]]), 12)).toBe(false);    // à égalité : on se bat
    expect(ctl.pack.doomed(m, new Map([[m, 2]]), 12)).toBe(false);            // trop tôt pour savoir
    for (const w of wolves.slice(1)) G.players[w].alive = false;
    expect(ctl.pack.doomed(m, new Map([[m, 6]]), 12)).toBe(false);            // dernier loup : jamais
  });

  it('une fausse Voyante finit par contredire la vraie, et le village se méfie des deux', () => {
    let counters = 0, checked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      let done = false;
      play(seed, 12, (G, ctl) => {
        const c = ctl.pack.counterClaimer;
        if (c < 0 || done || !G.claims[c]) return;
        const seers = Object.keys(G.claims).map(Number).filter((id) => G.claims[id] && G.players[id].alive);
        if (seers.length < 2) return;
        done = true; counters++;
        expect(G.players[c].camp).toBe('loups');
        // un villageois qui n'a pas vérifié lui-même doute des deux Voyantes
        const v = G.players.find((p: any) => p.alive && !p.human && p.role === 'villageois');
        if (!v) return;
        const b = ctl.brainOf(v.id).sync(ctl.sensesOf(v.id));
        for (const id of seers) if (b.cred[id] < 0.9) { expect(b.cred[id]).toBeLessThanOrEqual(0.3); checked++; }
      });
    }
    expect(counters).toBeGreaterThan(0); expect(checked).toBeGreaterThan(0);
  });

  it('la Voyante choisit son moment : elle parle quand on l\'accuse, en fin de partie, ou quand il reste peu de monde', () => {
    const G = R.newGame({ seed: 4, n: 12, autoplay: true, headless: true }), ctl = installAI(G);
    for (let i = 0; i < 40; i++) R.step(G, 0.25);
    const seer = G.players.find((p) => p.role === 'voyante')!, wolf = G.players.find((p) => p.camp === 'loups')!;
    const B = ctl.brainOf(seer.id), s = ctl.sensesOf(seer.id), r = stream(G, seer.id, 0x9999);
    expect(seerShouldReveal(B, s, r, s.dayNum + 1, wolf.id)).toBe(true);        // dernier jour : tout de suite
    let early = 0;
    for (let i = 0; i < 200; i++) if (seerShouldReveal(B, s, r, s.dayNum + 10, wolf.id)) early++;
    expect(early).toBeGreaterThan(20); expect(early).toBeLessThan(120);       // sinon, souvent elle attend
    const few = { ...s, publicInfo: { ...s.publicInfo, alive: s.publicInfo.alive.slice(0, 5) } };
    expect(seerShouldReveal(B, few as any, r, s.dayNum + 10, wolf.id)).toBe(true);
  });

  it('les loups se couvrent : un coéquipier confirme parfois l\'alibi d\'un autre', () => {
    let covers = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) covers += play(seed, 16, () => {}).ctl.social.stats.covers;
    expect(covers).toBeGreaterThan(0);
  });
});
