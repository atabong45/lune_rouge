// IA des bots, étape 0 (fondations) : hasard par bot, ordonnanceur, façade sans fuite, déterminisme, trace.
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { Room } from '../core/room';
import { installAI, LeakError, makeRng, SALT, stream } from '../core/ai/index';
import { AIScheduler } from '../core/ai/scheduler';
import { guardedPlayers, makeSenses } from '../core/ai/senses';

const play = (G: ReturnType<typeof R.newGame>, dt = 0.25, max = 60000): void => { let g = 0; while (!G.over && g++ < max) { R.step(G, dt); G.events.length = 0; } };

describe('IA : hasard par bot', () => {
  it('un flux est reproductible et ne touche pas au hasard de la partie', () => {
    const a = makeRng(42), b = makeRng(42);
    expect(Array.from({ length: 5 }, () => a())).toEqual(Array.from({ length: 5 }, () => b()));
    const G = R.newGame({ seed: 7, n: 8, autoplay: true, headless: true });
    const ref = R.newGame({ seed: 7, n: 8, autoplay: true, headless: true });
    const s1 = stream(G, 3, SALT.zoneMove), s2 = stream(G, 4, SALT.zoneMove), s3 = stream(G, 3, SALT.brain);
    const v = [s1(), s2(), s3()];
    expect(new Set(v).size).toBe(3);                         // flux distincts par bot et par usage
    expect(stream(G, 3, SALT.zoneMove)).toBe(s1);            // un seul flux par (bot, usage), conservé sur la partie
    expect(G.rng()).toBe(ref.rng());                         // G.rng n'a pas avancé
  });
});

describe('IA : ordonnanceur', () => {
  it('chaque bot délibère une fois par période, à une phase qui dépend de son identifiant', () => {
    const sc = new AIScheduler(1, 100), ids = Array.from({ length: 30 }, (_, i) => i), count = new Map<number, number>();
    let busiest = 0;
    for (let k = 0; k <= 200; k++) { const got = sc.pick(k * 0.05, ids); busiest = Math.max(busiest, got.length); got.forEach((id) => count.set(id, (count.get(id) || 0) + 1)); }
    for (const id of ids) expect(count.get(id)).toBeGreaterThanOrEqual(9);
    for (const id of ids) expect(count.get(id)).toBeLessThanOrEqual(11);
    expect(busiest).toBeLessThanOrEqual(5);                   // charge lissée : 30 bots sur 20 pas, jamais tous ensemble
  });
  it('le budget reporte les délibérations et sert d\'abord les plus en retard', () => {
    const sc = new AIScheduler(1, 3), ids = [0, 1, 2, 3, 4, 5];
    sc.pick(0, ids);                                         // inscription : seul le bot 0 tombe à t = 0
    const first = sc.pick(5, ids);
    expect(first).toHaveLength(3); expect(sc.deferred).toBe(3);
    const second = sc.pick(5.05, ids);
    expect(second.every((id) => !first.includes(id))).toBe(true);
    // même suite d'appels = même résultat (aucun temps réel en jeu)
    const sc2 = new AIScheduler(1, 3); sc2.pick(0, ids);
    expect(sc2.pick(5, ids)).toEqual(first); expect(sc2.pick(5.05, ids)).toEqual(second);
  });
});

describe('IA : façade Senses et Oracle', () => {
  it('la façade refuse toute lecture d\'un champ caché d\'un autre joueur', () => {
    const G = R.newGame({ seed: 11, n: 8, autoplay: true, headless: true });
    const others = guardedPlayers(2)(G);
    expect(() => others[5].role).toThrow(LeakError);
    expect(() => others[5].camp).toThrow(LeakError);
    expect(() => others[5].sus).toThrow(LeakError);
    expect(() => Object.keys(others[5])).toThrow(LeakError);  // pas de contournement par énumération
    expect(others[2].role).toBe(G.players[2].role);          // son propre rôle reste lisible
    expect(others[5].name).toBe(G.players[5].name);          // les champs publics aussi
    const s = makeSenses(G, 2, { wolvesTotal: 2 }, guardedPlayers(2));
    const v = s.visiblePlayers();
    expect(v.length).toBeGreaterThan(0);
    for (const p of v) { expect(p).not.toHaveProperty('role'); expect(p).not.toHaveProperty('camp'); }
  });
  it('200 parties complètes sans aucune fuite d\'information cachée hors de l\'Oracle', () => {
    let deliberations = 0, traced = 0;
    for (let s = 1; s <= 200; s++) {
      const n = [6, 8, 12][s % 3];
      const G = R.newGame({ seed: s * 104729 + n, n, autoplay: true, headless: true });
      const ai = installAI(G, { guard: true });
      play(G, 0.5);
      for (const b of ai.brains.values()) { deliberations += b.deliberations; traced += b.trace.length; }
      expect(ai.oracle.uses.A2).toBeGreaterThan(0);
    }
    expect(deliberations).toBeGreaterThan(200 * 100);
    expect(traced).toBeGreaterThan(0);
  });
  it('un avantage coupé ne renvoie plus rien', () => {
    const G = R.newGame({ seed: 3, n: 8, autoplay: true, headless: true });
    const on = installAI(G).oracle, off = installAI(G, { advantages: { A2: false, A1: false } }).oracle;
    expect(on.zoneRoster(1, G.players[1].zone).length).toBeGreaterThan(0);
    expect(off.zoneRoster(1, G.players[1].zone)).toEqual([]);
    expect(on.zoneMap(1).length).toBe(G.world.zones.length);
    expect(off.zoneMap(1).length).toBe(1);
  });
});

describe('IA : cerveaux déterministes', () => {
  it('à graine égale, deux parties avec IA se déroulent à l\'identique', () => {
    for (const seed of [5, 17, 99]) {
      const A = R.newGame({ seed, n: 12, autoplay: true, headless: true }), B = R.newGame({ seed, n: 12, autoplay: true, headless: true });
      installAI(A); installAI(B); play(A); play(B);
      expect(A.over).toEqual(B.over); expect(A.dayNum).toBe(B.dayNum); expect(A.time).toBe(B.time);
      expect(A.players.map((p) => p.alive)).toEqual(B.players.map((p) => p.alive));
      expect(A.rng()).toBe(B.rng());
    }
  });
  it('la trace d\'un bot note ses changements de phase, de zone et de présences', () => {
    const G = R.newGame({ seed: 21, n: 8, autoplay: true, headless: true });
    const ai = installAI(G);
    for (let i = 0; i < 1200 && !G.over; i++) R.step(G, 0.25);
    const bot = G.players.find((p) => !p.human)!;
    const kinds = new Set(ai.traceOf(bot.id).map((l) => l.kind));
    expect(kinds.has('phase')).toBe(true); expect(kinds.has('présences')).toBe(true);
    expect(ai.traceText(bot.id)).toContain('[bot ' + bot.id);
  });
  it('les bots visibles d\'une zone vue bougent pareil à graine égale', () => {
    const positions = (): string => {
      const room = new Room({ seed: 31, n: 8, humans: [{ name: 'H' }], takeoverDelay: 9999 });
      room.connect(0);
      let g = 0; while (room.G.phase !== 'day' && g++ < 100000) room.step(0.05);
      for (let t = 0; t < 30 * 20; t++) room.step(0.05);
      const sim = room.sims.get(room.G.players[0].zone)!;
      expect(sim).toBeTruthy();
      return JSON.stringify([...sim.bots.values()].map((e) => [e.p.id, e.x.toFixed(3), e.z.toFixed(3), e.tx.toFixed(3)]));
    };
    const a = positions();
    expect(a).not.toBe('[]');
    expect(positions()).toBe(a);
  });
});
