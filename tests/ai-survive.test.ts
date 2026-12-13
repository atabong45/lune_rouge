/* eslint-disable @typescript-eslint/no-explicit-any -- partie de test manipulée à la main */
// IA des bots, étape 3 : récolte et craft réels, retour avant la nuit, regroupement, combat pesé.
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { installAI } from '../core/ai/index';
import { FIGHT, FLEE_HERE } from '../core/ai/survive/combat';
import { candidates, gearPower, newKit, planFor, secPerUnit, Stocks } from '../core/ai/survive/econ';

const play = (G: any, until: (G: any) => boolean, max = 40000): void => { for (let i = 0; i < max && !G.over && !until(G); i++) R.step(G, 0.25); };

describe('IA : survie (étape 3)', () => {
  it('le planificateur passe par les outils : pioche avant le cuivre, et rien sans hache pour le bois', () => {
    const G: any = R.newGame({ seed: 5, n: 8, headless: true });
    const p = G.players[0], kit = newKit(p);
    const z0 = G.world.zones[0];
    expect(secPerUnit('cuivre', kit, z0)).toBe(Infinity);     // pas de pioche
    expect(secPerUnit('bois', kit, z0)).toBe(Infinity);       // pas de hache
    expect(isFinite(secPerUnit('caillou', kit, z0))).toBe(true);
    const plastron = candidates(p).find((c) => c.item.kind === 'armor' && c.item.slot === 1)!;
    const pl = planFor(G, kit, p.zone, plastron.item, plastron.gain)!;
    expect(pl).not.toBeNull();
    const kinds = pl.tasks.map((t: any) => t.kind === 'craft' ? 'craft:' + t.item.kind : t.kind === 'gather' ? 'gather:' + t.mat : t.kind);
    expect(kinds.indexOf('craft:pick')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('craft:pick')).toBeLessThan(kinds.indexOf('gather:cuivre'));
    expect(kinds[kinds.length - 1]).toBe('craft:armor');
    // le plan ne coûte que ce que coûte la recette (7 cuivre pour un plastron en cuivre)
    const cu = pl.tasks.filter((t: any) => t.kind === 'gather' && t.mat === 'cuivre').reduce((s: number, t: any) => s + t.n, 0);
    expect(cu).toBe(plastron.item.cost.cuivre);
  });

  it('le stock abstrait d\'une zone baisse quand on mine et repousse avec le temps', () => {
    const G: any = R.newGame({ seed: 5, n: 8, headless: true }), st = new Stocks(G);
    const z = G.world.zones.find((zz: any) => st.capacity(zz, 'cuivre') >= 3);
    const before = st.avail(z.id, 'cuivre');
    expect(st.take(z.id, 'cuivre')).toBe(true);
    expect(st.avail(z.id, 'cuivre')).toBeCloseTo(before - 1, 5);
    G.time += 1000;
    expect(st.avail(z.id, 'cuivre')).toBeCloseTo(before, 5);
  });

  it('les bots s\'équipent en récoltant et en fabriquant, plus par tirage au sort', () => {
    const G: any = R.newGame({ seed: 11, n: 8, autoplay: true, headless: true }), ctl: any = installAI(G);
    play(G, (g) => g.phase === 'night');
    const s = ctl.survive.stats;
    expect(s.gathered).toBeGreaterThan(50);
    expect(s.crafts).toBeGreaterThan(8);
    // chaque pièce portée a été fabriquée : le nombre de pièces d'armure ne dépasse pas les crafts d'armure
    const worn = G.players.filter((p: any) => !p.human).reduce((n: number, p: any) => n + p.gear.reduce((m: number, t: number) => m + (t + 1), 0), 0);
    const armorCrafts = Object.entries(s.crafted).filter(([k]) => /^(casque|plastron|jambieres|bottes)_/.test(k)).reduce((n, [, v]) => n + (v as number), 0);
    expect(worn).toBeLessThanOrEqual(armorCrafts);
  });

  it('sans l\'étape 3, l\'ancien équipement par tirages reste en place', () => {
    const G: any = R.newGame({ seed: 11, n: 8, autoplay: true, headless: true }), ctl: any = installAI(G, { survive: false });
    play(G, (g) => g.phase === 'night');
    expect(ctl.survive.stats.crafts).toBe(0);
    expect(G.hooks.aiDayBot).toBeUndefined();
    expect(G.players.some((p: any) => !p.human && p.gear.some((t: number) => t >= 0))).toBe(true);
  });

  it('les villageois rentrent avant la nuit, et ne changent pas d\'avis sans cesse', () => {
    let home = 0, away = 0, sw = 0, osc = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const G: any = R.newGame({ seed, n: 8, autoplay: true, headless: true }), ctl: any = installAI(G);
      play(G, (g) => g.dayNum >= 3);
      const s = ctl.survive.stats; home += s.home; away += s.away; sw += s.switches; osc += s.oscillations;
    }
    expect(home / (home + away)).toBeGreaterThan(0.8);
    expect(osc / sw).toBeLessThan(0.05);
  });

  it('un bot attaqué par plus fort que lui fuit ; il riposte quand il a le dessus', () => {
    const G: any = R.newGame({ seed: 21, n: 8, autoplay: true, headless: true }), ctl: any = installAI(G);
    const [a, b] = G.players.filter((p: any) => !p.human && p.camp !== 'loups');
    b.zone = a.zone; b.transit = 0; a.transit = 0;
    for (const p of G.players) if (p !== a && p !== b && p.zone === a.zone) p.zone = (a.zone + 1) % G.world.zones.length;
    a.gear = [-1, -1, -1, -1]; a.weapon = -1; R.refresh(a, G);
    b.gear = [2, 2, 2, 2]; b.weapon = 2; R.refresh(b, G); b.hp = b.maxHp;
    expect(gearPower(b.gear, b.weapon)).toBeGreaterThan(5 * gearPower(a.gear, a.weapon));
    const r1 = ctl.survive.combat.reply(a.id, b.id);
    expect(r1 === FLEE_HERE || r1 >= 0).toBe(true);
    expect(ctl.survive.combat.reply(b.id, a.id)).toBe(FIGHT);
  });

  it('deux parties de même graine se déroulent à l\'identique', () => {
    const run = (): string => {
      const G: any = R.newGame({ seed: 33, n: 8, autoplay: true, headless: true }), ctl: any = installAI(G);
      play(G, (g) => g.dayNum >= 2);
      return JSON.stringify([G.players.map((p: any) => [p.zone, p.gear, p.weapon, p.alive]), ctl.survive.stats]);
    };
    expect(run()).toBe(run());
  });

  it('aucune fuite d\'information cachée (façade gardée)', () => {
    const G: any = R.newGame({ seed: 8, n: 12, autoplay: true, headless: true });
    installAI(G, { guard: true });
    expect(() => play(G, (g) => g.dayNum >= 3)).not.toThrow();
  });
});
