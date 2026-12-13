// IA des bots, étape 1 : mémoire, croyances, avantages A2 à A6 et décisions qui s'en servent.
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { Beliefs, installAI, Memory } from '../core/ai/index';
import type { CfgInput } from '../core/types';

const sum = (b: Beliefs, alive: number[]): number => alive.reduce((s, j) => s + b.p[j], 0);
const base = { selfId: 0, selfIsWolf: false, n: 8, wolvesTotal: 2, packMates: [] as number[] };
const alive8 = [0, 1, 2, 3, 4, 5, 6, 7];

describe('IA : croyances', () => {
  it('la somme des probabilités des vivants vaut le nombre de loups restants', () => {
    const m = new Memory(), b = new Beliefs(8);
    b.update(m, { ...base, alive: alive8 });
    expect(sum(b, alive8)).toBeCloseTo(2, 5);
    expect(b.p[0]).toBe(0);                                   // je sais que je suis innocent
    m.addFact({ id: 'x', subj: 3, lr: 4, cert: 0, src: -1, code: 'E20', t: 0, day: 1 });
    b.update(m, { ...base, alive: alive8 });
    expect(sum(b, alive8)).toBeCloseTo(2, 5);
    expect(b.p[3]).toBeGreaterThan(b.p[4]);
  });
  it('un même indice n\'est compté qu\'une fois', () => {
    const m = new Memory(), b = new Beliefs(8);
    const f = { id: 'E10:3:1', subj: 3, lr: 2.5, cert: 0 as const, src: -1, code: 'E10', t: 0, day: 1 };
    expect(m.addFact(f)).toBe(true); b.update(m, { ...base, alive: alive8 }); const p1 = b.p[3];
    expect(m.addFact({ ...f })).toBe(false); b.update(m, { ...base, alive: alive8 });
    expect(b.p[3]).toBe(p1);
  });
  it('démasquer un loup fait baisser les soupçons sur les autres', () => {
    const m = new Memory(), b = new Beliefs(8);
    b.update(m, { ...base, alive: alive8 }); const before = b.p[5];
    m.addFact({ id: 'E01:2', subj: 2, lr: 1, cert: 1, src: -1, code: 'E01', t: 0, day: 1 });
    b.update(m, { ...base, alive: alive8 });
    expect(b.p[2]).toBe(1);
    expect(b.p[5]).toBeLessThan(before);
    expect(sum(b, alive8)).toBeCloseTo(2, 5);
    // un loup mort et révélé ne compte plus : il reste 1 loup parmi les vivants
    m.revealed.set(2, 'loups'); m.version++;
    const alive7 = alive8.filter((j) => j !== 2);
    b.update(m, { ...base, alive: alive7 });
    expect(sum(b, alive7)).toBeCloseTo(1, 5);
  });
  it('une voyante démentie par un rôle révélé perd tout crédit', () => {
    const m = new Memory(), b = new Beliefs(8);
    m.noteSaid({ speaker: 4, target: 6, kind: 'seer', camp: 'loups', day: 2, t: 0 });
    m.addFact({ id: 'seer:4:6', subj: 6, lr: 1, cert: 1, src: 4, code: 'E50', t: 0, day: 2 });
    b.update(m, { ...base, alive: alive8 });
    const believed = b.p[6];
    expect(believed).toBeGreaterThan(0.5);
    m.revealed.set(6, 'village'); m.version++;
    const alive7 = alive8.filter((j) => j !== 6);
    b.update(m, { ...base, alive: alive7 });
    expect(b.cred[4]).toBe(0);
    expect(b.p[4]).toBeGreaterThan(0.6);                      // la fausse voyante devient la suspecte n°1
  });
});

describe('IA : avantages A2 à A6', () => {
  it('les interrupteurs du salon (advA2…) règlent les avantages de la partie', () => {
    const G = R.newGame({ seed: 4, n: 8, autoplay: true, headless: true, cfg: { advA3: 0, advA6: 0 } as unknown as CfgInput });
    const o = installAI(G).oracle;
    expect(o.enabled('A3')).toBe(false); expect(o.enabled('A6')).toBe(false);
    expect(o.enabled('A2')).toBe(true); expect(o.enabled('A4')).toBe(true);
    const w = G.players.find((p) => p.camp === 'loups')!;
    expect(o.wolfScent(w.id)).toEqual([]);
  });
  it('A3 : le flair compte les villageois de sa zone et des zones voisines', () => {
    const G = R.newGame({ seed: 9, n: 12, autoplay: true, headless: true });
    const o = installAI(G, { advantages: { A3: true } }).oracle, w = G.players.find((p) => p.camp === 'loups')!;
    const sc = o.wolfScent(w.id);
    const zones = new Set([w.zone, ...G.world.zones[w.zone].neighbors]);
    expect(sc.length).toBeGreaterThan(0);
    for (const r of sc) {
      expect(zones.has(r.zone)).toBe(true);
      const real = G.players.filter((p) => p.alive && p.zone === r.zone && p.transit <= 0 && p.camp !== 'loups').length;
      expect(Math.abs(r.villagers - real)).toBeLessThanOrEqual(1);   // flou d'une unité au plus
    }
    expect(o.wolfScent(G.players.find((p) => p.camp !== 'loups')!.id)).toEqual([]);   // réservé aux loups
  });
  it('A4 : l\'intuition penche du bon côté environ deux fois sur trois, avec un rapport faible', () => {
    const G = R.newGame({ seed: 12, n: 30, autoplay: true, headless: true }), o = installAI(G).oracle;
    let right = 0, n = 0;
    for (let k = 0; k < 40; k++) for (const t of G.players) {
      if (t.id === 1) continue;
      const lr = o.hunch(1, t.id); n++;
      expect(lr).toBeGreaterThanOrEqual(1 / 1.25 - 1e-9); expect(lr).toBeLessThanOrEqual(1.25 + 1e-9);
      if ((lr > 1) === (t.camp === 'loups')) right++;
    }
    expect(right / n).toBeGreaterThan(0.58); expect(right / n).toBeLessThan(0.72);
  });
  it('A5 : la vérification d\'un alibi dit vrai quand elle répond, rarement et deux fois par jour au plus', () => {
    const G = R.newGame({ seed: 2, n: 30, autoplay: true, headless: true }), ctl = installAI(G), o = ctl.oracle, sp = G.players[3];
    for (let i = 0; i < 40; i++) R.step(G, 0.25);
    const z = sp.zone, other = (z + 1) % G.world.zones.length, day = G.dayNum, night = G.phase === 'night';
    const bots = G.players.filter((p) => p.id !== 3).map((p) => p.id);
    const answers = bots.map((b, i) => o.claimCheck(b, 3, { zone: i % 2 ? z : other, day, night }));
    const answered = answers.filter((a) => a !== 1).length;
    expect(answered).toBeGreaterThan(3); expect(answered).toBeLessThan(20);
    answers.forEach((a, i) => { if (a !== 1) expect(a).toBe(i % 2 ? 0.7 : 2.5); });
    const many = Array.from({ length: 40 }, () => o.claimCheck(bots[0], 3, { zone: z, day, night })).filter((a) => a !== 1).length;
    expect(many).toBeLessThanOrEqual(2);                                     // au plus 2 vérifications par bot et par jour
    expect(o.claimCheck(1, 3, { zone: z, day: day + 5, night })).toBe(1);   // période inconnue : rien
  });
  it('A6 : seuls les bots des zones voisines entendent le cri', () => {
    const G = R.newGame({ seed: 6, n: 16, autoplay: true, headless: true }), o = installAI(G).oracle;
    const z = G.players[1].zone;
    for (const p of G.players) {
      const c = o.deathCry(p.id, z);
      const nb = p.zone !== z && G.world.zones[p.zone].neighbors.includes(z) && p.alive && p.transit <= 0;
      expect(!!c).toBe(nb);
    }
  });
});

describe('IA : décisions fondées sur les croyances', () => {
  it('les villageois votent bien plus souvent contre des loups qu\'avant l\'IA, et d\'autant mieux que le niveau est haut', () => {
    const precision = (ai: boolean, botLevel = 2): number => {
      let votes = 0, hits = 0;
      for (let s = 1; s <= 16; s++) {
        const G = R.newGame({ seed: s * 101, n: 12, autoplay: true, headless: true, cfg: { botLevel } });
        if (ai) installAI(G);
        let last: unknown = null, g = 0;
        while (!G.over && g++ < 60000) {
          R.step(G, 0.25); G.events.length = 0;
          const c = G.council;
          if (c && c.resolved && c !== last) {
            last = c;
            for (const k in c.votes) { const t = c.votes[k]; if (G.players[+k].camp === 'village' && t >= 0) { votes++; if (G.players[t].camp === 'loups') hits++; } }
          }
        }
      }
      return hits / votes;
    };
    const withAI = precision(true), without = precision(false), easy = precision(true, 0);
    expect(withAI).toBeGreaterThan(0.6);
    expect(withAI).toBeGreaterThan(without + 0.15);
    expect(easy).toBeLessThan(withAI - 0.1);       // Facile : des bots distraits, qui oublient et se trompent plus
  }, 90000);
  it('la voyante choisit une vision utile et le chasseur ne tire pas sur un innocent connu', () => {
    for (const seed of [8, 15, 23, 42]) {
      const G = R.newGame({ seed, n: 12, autoplay: true, headless: true });
      const ai = installAI(G), seer = G.players.find((p) => p.role === 'voyante')!;
      let g = 0;
      while (!G.over && g++ < 60000) {
        R.step(G, 0.25); G.events.length = 0;
        if (seer.alive && !seer.human && G.phase === 'day') {
          const v = ai.vision(seer.id);
          if (v !== undefined) expect(seer.knows[v]).toBeUndefined();      // jamais deux fois le même
        }
        const h = G.players.find((p) => p.role === 'chasseur' && !p.alive);
        if (h && G.hunter && G.hunter.id === h.id) {
          const t = ai.shot(h.id);
          const b = ai.brains.get(h.id)!;
          if (t !== undefined) expect(b.beliefs!.cert[t]).not.toBe(-1);
        }
      }
    }
  }, 30000);
});
