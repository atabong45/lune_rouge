import { describe, expect, it } from 'vitest';
import { D, Effects as E, Rules as R, generateWorld, makeCfg, registerRole, roleQuota } from '../core/index';
import type { Player } from '../core/types';

const wolf = (form: 'wolf' | 'human'): Partial<Player> => ({ role: 'loup', camp: 'loups', form, fx: [] });

describe('effets', () => {
  it('les loups reçoivent leurs bonus la nuit et leurs malus le jour', () => {
    let m = E.mods(wolf('wolf'), 'night');
    // effets à 10 % par niveau : Force II, Vitesse II, Endurance III, Résistance III la nuit
    expect(m.dmg).toBeCloseTo(1.2); expect(m.speed).toBeCloseTo(1.2); expect(m.endu).toBeCloseTo(1.3); expect(m.taken).toBeCloseTo(0.7);
    m = E.mods(wolf('wolf'), 'day');
    expect(m.dmg).toBeCloseTo(0.8); expect(m.endu).toBeCloseTo(0.7); expect(m.speed).toBeCloseTo(0.8); expect(m.taken).toBeCloseTo(1.3);
    expect(E.mods(wolf('human'), 'night').dmg).toBe(1);
  });
  it('positif et négatif coexistent, le plus haut niveau l\'emporte, niveaux bornés à 5', () => {
    const p = { role: 'villageois', form: 'human', fx: [] } as unknown as Player;
    E.add(p, 'force', 2, 10, 'a'); E.add(p, 'force', 4, 5, 'b'); E.add(p, 'faiblesse', 1, 10, 'c');
    expect(E.mods(p, 'day').dmg).toBeCloseTo(1.4 * 0.9);
    expect(E.active(p, 'day')).toHaveLength(2);
    E.add(p, 'force', 99, 5, 'z'); expect(E.active(p, 'day').find((f) => f.id === 'force')!.lvl).toBe(5);
    E.tick(p, 6); expect(E.active(p, 'day').find((f) => f.id === 'force')!.lvl).toBe(2);
    E.tick(p, 5); expect(E.active(p, 'day')).toHaveLength(0);
    expect(E.add(p, 'inconnu', 1, 1)).toBeNull();
  });
  it('respecte les plafonds absolus et se sérialise', () => {
    const p = { role: 'villageois', form: 'human', fx: [] } as unknown as Player;
    for (let i = 0; i < 5; i++) E.add(p, 'vulnerabilite', 5, 10, 's' + i);
    expect(E.mods(p, 'day').taken).toBeCloseTo(1.5);
    for (const id of Object.keys(E.DEFS)) { const q = { fx: [] } as unknown as Player; E.add(q, id, 5, 1); const m = E.mods(q, 'day'); for (const k in E.CAPS) { const v = (m as unknown as Record<string, number>)[k]; expect(v).toBeGreaterThanOrEqual(E.CAPS[k][0]); expect(v).toBeLessThanOrEqual(E.CAPS[k][1]); } }
    expect(E.serialize(wolf('wolf'), 'day')).toEqual([['faiblesse', 2, -1], ['lenteur', 2, -1], ['fatigue', 3, -1], ['vulnerabilite', 3, -1]]);
  });
  it('un effet de PV max est appliqué puis retiré par le moteur', () => {
    const G = R.newGame({ seed: 5, n: 8, autoplay: true }), q = G.players[1], hp0 = q.maxHp;
    R.addEffect(G, q, 'vitalite', 2, 3, 't'); expect(q.maxHp).toBeCloseTo(hp0 * 1.2);
    R.step(G, 4); expect(q.maxHp).toBeCloseTo(hp0);
  });
});

describe('monde', () => {
  it('graphe connexe, dense, 5 voisins au plus, rapide même à 30 joueurs', () => {
    for (const n of [6, 8, 12, 16, 30]) for (let s = 1; s <= 25; s++) {
      const t0 = Date.now(), w = generateWorld(s * 977, n), Z = w.zones;
      const seen = new Set([0]), st = [0];
      while (st.length) Z[st.pop()!].neighbors.forEach((k) => { if (!seen.has(k)) { seen.add(k); st.push(k); } });
      expect(seen.size).toBe(Z.length);
      Z.forEach((z) => { if (z.id !== 0) expect(z.neighbors.length).toBeLessThanOrEqual(5); z.neighbors.forEach((k) => expect(Z[k].neighbors).toContain(z.id)); });
      expect(w.edges.length).toBeGreaterThanOrEqual(Z.length);
      expect(Date.now() - t0).toBeLessThan(500);
    }
    expect(generateWorld(1, 30).zones.length).toBeGreaterThan(40);
    expect(generateWorld(42, 12, makeCfg({ density: 1 })).edges.length).toBeGreaterThan(generateWorld(42, 12, makeCfg({ density: 0 })).edges.length);
  });
  it('borne les règles du monde', () => {
    expect(makeCfg({ wolfRatio: 9 }).wolfRatio).toBe(0.45);
    expect(makeCfg({ maxPlayers: 500 }).maxPlayers).toBe(30);
    expect(makeCfg({ dayLen: 1, councilLen: 100 }).dayLen).toBeGreaterThanOrEqual(120);
    expect(R.newGame({ seed: 3, n: 30, autoplay: true }).players).toHaveLength(30);
  });
});

describe('règles', () => {
  it('Conseil : aucun dégât, combats figés, 3 s de répit à la sortie', () => {
    const G = R.newGame({ seed: 9, n: 8, autoplay: true });
    while (G.phase !== 'council') R.step(G, 0.25);
    const v = G.players[2], h0 = v.hp;
    R.damage(G, G.players[3], v, 10); expect(v.hp).toBe(h0); expect(G.fights).toHaveLength(0);
    while (G.phase === 'council') R.step(G, 0.25);
    if (v.alive) { const h1 = v.hp; R.damage(G, null, v, 5); expect(v.hp).toBe(h1); }
  });
  it('les bots mangent pour se soigner, selon le réglage foodHeal', () => {
    for (const [mult, min] of [[1, 12.9], [2, 20.9]]) {
      const G = R.newGame({ seed: 11, n: 8, autoplay: true, cfg: { foodHeal: mult } });
      while (G.phase !== 'day') R.step(G, 0.25);
      const b = G.players[4]; b.food = 1; b.hp = 5; R.step(G, 0.25);
      expect(b.hp).toBeGreaterThanOrEqual(min); expect(b.food).toBe(0);
    }
  });
  it('répartit les rôles selon les quotas et le ratio de loups', () => {
    const G = R.newGame({ seed: 2, n: 12, autoplay: true, cfg: { wolfRatio: 0.34 } });
    expect(G.players.filter((p) => p.camp === 'loups')).toHaveLength(4);
    expect(G.players.filter((p) => p.role === 'voyante')).toHaveLength(1);
    expect(roleQuota('chasseur', 5, makeCfg())).toBe(0);
  });
  it('un rôle ajouté par le registre reçoit ses effets passifs et ses crochets', () => {
    let nights = 0;
    registerRole({ id: 'test_colosse', name: 'Colosse', camp: 'village', icon: '🗿', desc: 'test', quota: { fixed: 1 },
      passives: [{ src: 'colosse', when: { role: 'test_colosse', phase: ['night'] }, effects: [['resistance', 2]] }], hooks: { nightStart: () => { nights++; } } });
    const G = R.newGame({ seed: 4, n: 8, autoplay: true }), c = G.players.find((p) => p.role === 'test_colosse')!;
    expect(c).toBeTruthy(); expect(E.mods(c, 'night').taken).toBeCloseTo(0.8); expect(E.mods(c, 'day').taken).toBe(1);
    while (G.phase !== 'night' && !G.over) R.step(G, 0.25);
    expect(nights).toBe(1);
    delete D.ROLES.test_colosse; E.PASSIVES.pop();
  });
  it('des parties entières se terminent sans blocage pour 6, 8, 12, 16 et 30 joueurs', () => {
    for (const n of [6, 8, 12, 16, 30]) for (let s = 1; s <= 6; s++) {
      const G = R.newGame({ seed: s * 31 + n, n, autoplay: true, headless: true });
      let guard = 0; while (!G.over && guard++ < 40000) { R.step(G, 0.25); G.events.length = 0; }
      expect(G.over, 'partie bloquée n=' + n + ' graine=' + (s * 31 + n)).toBeTruthy();
    }
  });
});
