import { describe, expect, it } from 'vitest';
import { Room } from '../core/room';
import { Rules as R, terrainOf } from '../core/index';
import type { Game, Player } from '../core/index';
import type { ServerMsg } from '../shared/protocol';
import { validateClientMsg } from '../shared/protocol';

type Inbox = Record<number, ServerMsg[]>;
function mk(humans: number, n: number, pick?: (r: Room) => boolean, extra: object = {}): { room: Room; inbox: Inbox; run: (s: number) => void } {
  let room!: Room;
  for (let seed = 1; seed < 400; seed++) { room = new Room({ seed, n, humans: Array.from({ length: humans }, (_, i) => ({ name: 'H' + i })), takeoverDelay: 5, ...extra }); if (!pick || pick(room)) break; }
  const inbox: Inbox = {};
  for (let i = 0; i < humans; i++) { room.connect(i); inbox[i] = []; }
  const run = (s: number): void => { for (let t = 0; t < s * 20; t++) { room.step(0.05); for (let i = 0; i < humans; i++) inbox[i].push(...room.drain(i)); } };
  return { room, inbox, run };
}
const evs = (msgs: ServerMsg[], k: string) => msgs.flatMap((m) => (m.t === 'e' ? m.ev.filter((e) => e.k === k) : []));
const skipTo = (room: Room, phase: string): void => { let g = 0; while (room.G.phase !== phase && g++ < 100000) room.step(0.05); };
/** pose le joueur au bout du chemin de sa zone qui mène vers `to` (`back` mètres avant le bord) */
const atPath = (G: Game, p: Player, to: number, back = 3): void => {
  const T = terrainOf(G.world, G.world.zones[p.zone]), e = T.exitTo(to)!, rb = T.radiusAt(e.a);
  p.x = Math.cos(e.a) * (rb - back); p.z = Math.sin(e.a) * (rb - back);
};

describe('Room : vues par joueur', () => {
  it('un villageois ne reçoit jamais le rôle d\'un autre ni le canal de la meute', () => {
    const { room, inbox, run } = mk(3, 8, (r) => r.G.players[0].role === 'loup' && r.G.players[1].role === 'villageois' && r.G.players.filter((p) => p.camp === 'loups').length >= 2);
    const G = room.G; run(1);
    const init = inbox[1].find((m) => m.t === 'init')!; expect(init.t === 'init' && init.role).toBe('villageois');
    skipTo(room, 'day'); G.phase = 'night'; G.phaseT = 100; run(0.5);
    room.intent(0, { t: 'pack', text: 'SECRETMEUTE on attaque ' + G.players[1].name });
    room.intent(0, { t: 'tf' }); run(2);
    const villager = JSON.stringify(inbox[1]), wolfView = JSON.stringify(inbox[0]);
    expect(wolfView.includes('SECRETMEUTE')).toBe(true); expect(villager.includes('SECRETMEUTE')).toBe(false);
    expect(/"roles"/.test(villager)).toBe(false);
    // aucun champ de rôle ou de camp d'autrui dans la vue du villageois (hors sa propre fiche d'init)
    const rest = JSON.stringify(inbox[1].filter((m) => m.t !== 'init' && m.t !== 'log'));
    expect(/"role"|"camp"|loups/.test(rest)).toBe(false);
    // l'effet passif du loup n'apparaît que dans sa propre vue
    const s0 = [...inbox[0]].reverse().find((m) => m.t === 's')!; expect(s0.t === 's' && s0.me.fx.map((f) => f[0])).toContain('force');
    const s1 = [...inbox[1]].reverse().find((m) => m.t === 's')!; expect(s1.t === 's' && s1.me.fx).toHaveLength(0);
  });
  it('le tchat est limité à la zone hors assemblée et Conseil', () => {
    const { room, inbox, run } = mk(2, 8); const G = room.G;
    run(0.5); room.intent(0, { t: 'say', text: 'GLOBAL1 bonjour' }); run(0.5);
    expect(JSON.stringify(inbox[1]).includes('GLOBAL1')).toBe(true);
    skipTo(room, 'day'); run(0.3);
    const to = G.world.zones[0].neighbors[0]; atPath(G, G.players[1], to);
    room.intent(1, { t: 'travel', to }); run(0.5);
    expect(G.players[1].zone).toBe(to);
    room.intent(0, { t: 'say', text: 'LOCAL2 il y a quelqu\'un' }); run(0.5);
    expect(JSON.stringify(inbox[0]).includes('LOCAL2')).toBe(true); expect(JSON.stringify(inbox[1]).includes('LOCAL2')).toBe(false);
    expect(inbox[1].filter((m) => m.t === 'zone').length).toBe(2);
  });
});

describe('Room : validation des intentions', () => {
  it('borne la vitesse de déplacement et corrige le client', () => {
    const { room, inbox, run } = mk(1, 6); skipTo(room, 'day'); run(0.3);
    const p = room.G.players[0], x0 = p.x, z0 = p.z;
    room.intent(0, { t: 'mv', x: x0 + 300, z: z0, yaw: 0, f: 1 }); run(0.2);
    expect(Math.hypot(p.x - x0, p.z - z0)).toBeLessThan(8);
    expect(inbox[0].some((m) => m.t === 'fix')).toBe(true);
    // un déplacement normal passe sans correction
    inbox[0].length = 0; const x1 = p.x;
    for (let i = 0; i < 20; i++) { room.intent(0, { t: 'mv', x: p.x + 0.35, z: p.z, yaw: 0, f: 0 }); run(0.1); }
    expect(p.x - x1).toBeGreaterThan(6); expect(inbox[0].some((m) => m.t === 'fix')).toBe(false);
  });
  it('respecte le temps de recharge et la portée des coups', () => {
    const { room, inbox, run } = mk(1, 6); skipTo(room, 'day'); run(0.3);
    const G = room.G, me = G.players[0], t = G.players.find((q) => !q.human && q.camp !== me.camp) || G.players[1];
    t.zone = 0; t.transit = 0; run(0.2); t.x = me.x; t.z = me.z + 1.5; const sim = room.sims.get(0)!; const e = sim.bots.get(t.id)!; e.x = t.x; e.z = t.z; e.tx = t.x; e.tz = t.z; e.wait = 99;
    const hp0 = t.hp;
    for (let i = 0; i < 10; i++) room.intent(0, { t: 'atk', yaw: 0 });
    run(0.4);
    expect(evs(inbox[0], 'swing').filter((e) => e.id === me.id)).toHaveLength(1);
    expect(hp0 - t.hp).toBeGreaterThan(2); expect(hp0 - t.hp).toBeLessThan(4.5);
    // hors de portée : rien
    e.x = t.x = me.x; e.z = t.z = me.z + 9; const hp1 = t.hp; run(0.7); room.intent(0, { t: 'atk', yaw: 0 }); run(0.4);
    expect(t.hp).toBeGreaterThanOrEqual(hp1 - 0.01);
  });
  it('pas de combat pendant l\'assemblée', () => {
    const { room, inbox, run } = mk(1, 6); run(0.3);
    room.intent(0, { t: 'atk', yaw: 0 }); run(0.3);
    expect(evs(inbox[0], 'swing')).toHaveLength(0); expect(JSON.stringify(evs(inbox[0], 'toast'))).toContain('assemblée');
  });
  it('la récolte est validée et faite par le serveur', () => {
    const { room, inbox, run } = mk(1, 6); skipTo(room, 'day'); run(0.3);
    const me = room.G.players[0], sim = room.sims.get(0)!, i = sim.C.pickups.findIndex((o: { alive: boolean }) => o.alive), o = sim.C.pickups[i];
    room.intent(0, { t: 'gather', k: 'pickup', i }); run(0.2);
    if (Math.hypot(o.x - me.x, o.z - me.z) > 4) expect(JSON.stringify(evs(inbox[0], 'toast'))).toContain('Trop loin');
    me.x = o.x + 1; me.z = o.z; room.intent(0, { t: 'gather', k: 'pickup', i }); run(1);
    expect(evs(inbox[0], 'gdone')).toHaveLength(1); expect(o.alive).toBe(false);
    const inv = [...inbox[0]].reverse().find((m) => m.t === 'inv')!; expect(JSON.stringify(inv).includes(o.item)).toBe(true);
    // sans hache, pas d'arbre
    const ti = sim.C.trees.findIndex((t: { alive: boolean }) => t.alive), tr = sim.C.trees[ti]; me.x = tr.x + 1; me.z = tr.z;
    room.intent(0, { t: 'gather', k: 'tree', i: ti }); run(0.2); expect(JSON.stringify(evs(inbox[0], 'toast'))).toContain('hache');
  });
  it('rejette les messages mal formés', () => {
    for (const bad of [null, 3, 'x', [], {}, { t: 'mv', x: 'a', z: 0, yaw: 0, f: 0 }, { t: 'mv', x: NaN, z: 0, yaw: 0, f: 0 }, { t: 'vote', id: 1.5 }, { t: 'vote', id: 999 }, { t: 'craft', id: 'x'.repeat(100) },
      { t: 'say', text: '' }, { t: 'item', a: 'hack', i: 0, id: 'x' }, { t: 'join', code: '../etc' }, { t: 'rules', rules: { a: 'b' } }, { t: 'inconnu' }, { t: 'travel', to: -1 }]) expect(validateClientMsg(bad)).toBeNull();
    expect(validateClientMsg({ t: 'say', text: 'a'.repeat(500) })).toMatchObject({ t: 'say' });
    expect((validateClientMsg({ t: 'say', text: 'a'.repeat(500) }) as { text: string }).text.length).toBe(140);
    expect(validateClientMsg({ t: 'mv', x: 1, z: 2, yaw: 0.5, f: 3 })).toEqual({ t: 'mv', x: 1, z: 2, yaw: 0.5, f: 3 });
  });
});

describe('Room : absences', () => {
  it('un bot reprend le personnage après le délai, le joueur le récupère en revenant', () => {
    const { room, inbox, run } = mk(2, 8); const G = room.G; skipTo(room, 'day'); run(0.3);
    room.disconnect(1); run(2); expect(G.players[1].human).toBe(true);
    run(4); expect(G.players[1].human).toBe(false);
    inbox[1].length = 0; expect(room.connect(1)).toBe(true); run(0.5);
    expect(G.players[1].human).toBe(true);
    expect(inbox[1].map((m) => m.t)).toEqual(expect.arrayContaining(['init', 'zone', 's', 'inv']));
    expect(room.connect(77)).toBe(false);
  });
  it('une partie avec des humains inactifs va jusqu\'au bout et révèle les rôles à la fin', () => {
    const { room, inbox } = mk(2, 8, undefined, { cfg: { day1Len: 100, dayLen: 80, nightLen: 40, councilLen: 20, assemblyLen: 5 } });
    let g = 0; while (!room.isOver() && g++ < 200000) { room.step(0.1); inbox[0].push(...room.drain(0)); room.drain(1); }
    room.step(0.1); inbox[0].push(...room.drain(0));
    expect(room.isOver()).toBe(true);
    const over = inbox[0].find((m) => m.t === 'over')!; expect(over.t === 'over' && over.roles).toHaveLength(8);
    // le récit de la partie pour l'écran de fin : une ligne par mort, chaque Conseil avec ses votes
    if (over.t === 'over') {
      const st = over.story!; expect(st.deaths).toHaveLength(room.G.players.filter((p) => !p.alive).length);
      expect(st.councils.length).toBeGreaterThan(0);
      for (const c of st.councils) for (const [v, t] of c.votes) { expect(v).toBeGreaterThanOrEqual(0); expect(t).toBeGreaterThanOrEqual(-1); }
    }
    const s = room.summary(); expect(s.winner).toMatch(/village|loups/); expect(s.players).toHaveLength(8); expect(s.players.filter((p) => p.human)).toHaveLength(2);
  });
});

describe('Room : arrivée dans une zone (retours du 14/12)', () => {
  it('un bot arrivé au milieu d\'un lac est reposé sur la terre ferme et bouge', () => {
    const { room, run } = mk(1, 8, (r) => r.G.world.zones.some((z) => z.biome === 'lac'));
    const G = room.G; skipTo(room, 'day'); run(0.2);
    const lake = G.world.zones.find((z) => z.biome === 'lac')!;
    const bot = G.players.find((p) => !p.human && p.alive)!;
    bot.zone = lake.id; bot.transit = 0; bot.dest = -1; bot.x = 0; bot.z = 0;     // comme rules.ts : posé près du centre, donc dans l'eau
    const sim = (room as unknown as { sim: (z: number) => { T: { height: (x: number, z: number) => number }; bots: Map<number, { x: number; z: number }> } }).sim(lake.id);
    const e = sim.bots.get(bot.id)!;
    expect(e).toBeTruthy();
    expect(sim.T.height(e.x, e.z)).toBeGreaterThan(0.15);
    const x0 = e.x, z0 = e.z; let far = 0;
    for (let t = 0; t < 200; t++) { room.step(0.05); far = Math.max(far, Math.hypot(e.x - x0, e.z - z0)); }
    expect(far).toBeGreaterThan(0.5);
  });
  it('on peut bouger dès l\'arrivée, et attaquer met fin à la protection', () => {
    const { room, run } = mk(1, 8); const G = room.G;
    skipTo(room, 'day'); run(0.3);
    const me = G.players[0], to = G.world.zones[0].neighbors[0];
    atPath(G, me, to);
    room.intent(0, { t: 'travel', to }); expect(me.zone).toBe(to);
    const x0 = me.x;
    for (let i = 0; i < 5; i++) { room.intent(0, { t: 'mv', x: me.x + 0.3, z: me.z, yaw: 0, f: 0 }); run(0.1); }
    expect(me.x - x0).toBeGreaterThan(1);
    expect(me.iframes).toBeGreaterThan(1);
    run(0.3); room.intent(0, { t: 'atk', yaw: 0 }); run(0.05);
    expect(me.iframes).toBeLessThanOrEqual(0);
  });
  it('l\'endurance plafonne à 100 (et non 10 000) et se vide en courant', () => {
    const { room, run } = mk(1, 8); const G = room.G;
    skipTo(room, 'day'); run(5);
    const me = G.players[0], c = (room as unknown as { clients: Map<number, { stam: number }> }).clients.get(0)!;
    expect(c.stam).toBeLessThanOrEqual(R.statsOf(me).endu + 0.01);
    expect(c.stam).toBeGreaterThan(90);
    const s0 = c.stam;
    me.x = 0; me.z = 0;
    for (let i = 0; i < 20; i++) { room.intent(0, { t: 'mv', x: me.x + 0.6, z: me.z, yaw: 0, f: 1 }); run(0.1); }     // 6 m/s : au-dessus de la marche
    expect(c.stam).toBeLessThan(s0 - 10);
  });
});

describe('Room : tchat (vérification du 15/12)', () => {
  const logs = (msgs: ServerMsg[]) => msgs.flatMap((m) => (m.t === 'log' ? m.l : []));
  const toasts = (msgs: ServerMsg[]) => msgs.flatMap((m) => (m.t === 'e' ? m.ev.filter((e) => e.k === 'toast').map((e) => String((e as { text?: string }).text)) : []));
  it('le jour, seul qui est dans la zone lit ; deux humains seuls ne reçoivent pas « Personne ne t\'entend »', () => {
    const { room, inbox, run } = mk(4, 4); const G = room.G;
    skipTo(room, 'day'); run(0.3);
    const [a, b, c, d] = G.players, z = G.world.zones[0].neighbors[0];
    expect(G.players.every((p) => p.human)).toBe(true);
    a.zone = b.zone = 0; c.zone = d.zone = z; a.transit = b.transit = c.transit = d.transit = 0; run(0.3);
    for (const i of [0, 1, 2, 3]) inbox[i].length = 0;
    room.intent(0, { t: 'say', text: 'coucou la zone' }); run(0.3);
    expect(logs(inbox[1]).some((l) => l.text === 'coucou la zone')).toBe(true);
    expect(logs(inbox[2]).some((l) => l.text === 'coucou la zone')).toBe(false);
    expect(toasts(inbox[0]).some((t) => t.includes('Personne'))).toBe(false);
  });
});

describe('Room : chemins entre les zones (retours du 15/12 après-midi)', () => {
  it('on ne change de zone qu\'au bout d\'un chemin, et on arrive au bout du chemin du retour', () => {
    const { room, inbox, run } = mk(1, 8); const G = room.G;
    skipTo(room, 'day'); run(0.3);
    const me = G.players[0], to = G.world.zones[0].neighbors[0], T0 = terrainOf(G.world, G.world.zones[0]);
    // au centre : refusé
    me.x = 0; me.z = 0; room.intent(0, { t: 'travel', to }); expect(me.zone).toBe(0);
    // au bord, mais loin de tout chemin : refusé
    let a = 0, best = -1;
    for (let q = 0; q < 360; q++) {
      const aa = q / 360 * 6.2832, x = Math.cos(aa) * (T0.radiusAt(aa) - 2), z = Math.sin(aa) * (T0.radiusAt(aa) - 2);
      const d = Math.min(...T0.exits.map((e) => Math.abs(Math.atan2(Math.sin(aa - e.a), Math.cos(aa - e.a))) * T0.radiusAt(aa)));
      if (d > best && T0.exitAt(x, z, 5) < 0) { best = d; a = aa; }
    }
    expect(best).toBeGreaterThan(20);
    me.x = Math.cos(a) * (T0.radiusAt(a) - 2); me.z = Math.sin(a) * (T0.radiusAt(a) - 2);
    room.intent(0, { t: 'travel', to }); expect(me.zone).toBe(0);
    run(0.1); expect(JSON.stringify(evs(inbox[0], 'toast'))).toContain('chemin');
    // au bout du chemin : on entre directement
    atPath(G, me, to); room.intent(0, { t: 'travel', to }); expect(me.zone).toBe(to);
    // et on arrive au bout du chemin qui revient vers la zone quittée
    const T1 = terrainOf(G.world, G.world.zones[to]), back = T1.exitTo(0)!, rb = T1.radiusAt(back.a);
    expect(Math.hypot(me.x - Math.cos(back.a) * (rb - 13), me.z - Math.sin(back.a) * (rb - 13))).toBeLessThan(20);
    // le chemin d'à côté mène bien vers une autre zone que celle du chemin du retour
    expect(T1.exitAt(Math.cos(back.a) * (rb - 2), Math.sin(back.a) * (rb - 2), 5)).toBe(0);
  });
  it('un bot qui change de zone arrive au bout du chemin venant de la zone quittée', () => {
    const { room, run } = mk(1, 8); const G = room.G;
    skipTo(room, 'day'); run(0.2);
    const bot = G.players.find((p) => !p.human && p.alive && p.zone === 0)!;
    const to = G.world.zones[0].neighbors[0];
    (room as unknown as { sim: (z: number) => unknown }).sim(to);     // la zone d'arrivée est simulée (un humain la regarde)
    (R as unknown as { travel: (g: Game, p: Player, d: number, t: number) => void }).travel(G, bot, to, 0.1); run(0.5);
    expect(bot.zone).toBe(to);
    const T1 = terrainOf(G.world, G.world.zones[to]), back = T1.exitTo(0)!, rb = T1.radiusAt(back.a);
    expect(Math.hypot(bot.x - Math.cos(back.a) * (rb - 13), bot.z - Math.sin(back.a) * (rb - 13))).toBeLessThan(30);
  });
});

describe('Room : retours du 15/12 après-midi', () => {
  it('la nuit, un humain qui croise un loup transformé à moins de 14 m le reconnaît dans le tchat', () => {
    const { room, inbox, run } = mk(1, 8, (r) => r.G.players[0].camp !== 'loups');
    const G = room.G; skipTo(room, 'day'); run(0.2);
    G.phase = 'night'; G.phaseT = 100;
    const me = G.players[0], w = G.players.find((p) => p.camp === 'loups' && !p.human)!;
    w.zone = me.zone; w.transit = 0; w.form = 'wolf'; w.x = me.x + 10; w.z = me.z;
    me.sawWolf = {};
    run(2);
    expect(JSON.stringify(inbox[0])).toContain('Tu reconnais ' + w.name);
  });
  it('les dégâts de Brume, chaleur et lave sont marqués comme dégâts du terrain, pas les coups', () => {
    const { room, inbox, run } = mk(1, 8); const G = room.G;
    skipTo(room, 'day'); run(0.2);
    const me = G.players[0], z = G.world.zones[me.zone];
    z.brume = true; run(1.2); z.brume = false;
    const env = evs(inbox[0], 'hurt').filter((e) => (e as { me?: number }).me);
    expect(env.length).toBeGreaterThan(0);
    expect(env.every((e) => (e as { env?: number }).env === 1)).toBe(true);
    inbox[0].length = 0; me.iframes = 0; me.safeT = 0;
    const bot = G.players.find((p) => !p.human && p.alive)!;
    R.damage(G, bot, me, 2); run(0.1);
    const hit = evs(inbox[0], 'hurt').filter((e) => (e as { me?: number }).me);
    expect(hit.length).toBe(1); expect((hit[0] as { env?: number }).env).toBeUndefined();
  });
});
