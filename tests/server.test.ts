import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import WebSocket from 'ws';
import { AdminAuth, totp } from '../server/auth';
import { startServer, type Running } from '../server/index';
import { Lobbies } from '../server/lobbies';
import { DEFAULT_SETTINGS } from '../server/store';
import type { ServerMsg } from '../shared/protocol';

const SECRET = 'JBSWY3DPEHPK3PXP', PASS = 'mot-de-passe-de-test';
let srv: Running, base: string;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Bot {
  ws!: WebSocket; msgs: ServerMsg[] = []; token = ''; closed = false;
  constructor(public name: string) {}
  async open(token?: string): Promise<this> {
    this.ws = new WebSocket(base.replace('http', 'ws') + '/ws'); this.closed = false;
    this.ws.on('message', (d) => { const m = JSON.parse(d.toString()) as ServerMsg; if (m.t === 'welcome') this.token = m.token; this.msgs.push(m); });
    this.ws.on('close', () => { this.closed = true; }); this.ws.on('error', () => { /* attendu dans certains tests */ });
    await new Promise((ok) => this.ws.once('open', ok));
    this.send({ t: 'hello', v: 1, name: this.name, token: token ?? (this.token || undefined) });
    await this.wait('welcome');
    return this;
  }
  send(m: unknown): void { this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined { return [...this.msgs].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined; }
  async wait<T extends ServerMsg['t']>(t: T, ms = 8000, from = 0): Promise<Extract<ServerMsg, { t: T }>> {
    const t0 = Date.now();
    for (;;) { const m = this.msgs.slice(from).find((x) => x.t === t); if (m) return m as Extract<ServerMsg, { t: T }>; if (Date.now() - t0 > ms) throw new Error(this.name + ' : pas de message ' + t); await sleep(20); }
  }
}

beforeAll(async () => {
  const admin = new AdminAuth({ user: 'chef', hash: bcrypt.hashSync(PASS, 4), totpSecret: SECRET });
  srv = await startServer({ port: 0, dbFile: ':memory:', admin, quiet: true, tickMs: 10, timeScale: 40, clientDir: '/nonexistent' });
  srv.setSettings({ ...DEFAULT_SETTINGS, takeoverDelay: 20 });
  base = 'http://127.0.0.1:' + srv.port;
});
afterAll(async () => { await srv.close(); });

describe('salons', () => {
  it('ne donne jamais deux fois le même code', () => {
    const L = new Lobbies({ settings: () => ({ ...DEFAULT_SETTINGS, maxLobbies: 5000 }), onGameOver: () => {}, onReport: () => {} }), codes = new Set<string>();
    for (let i = 0; i < 1500; i++) { const out: ServerMsg[] = [], c = { send: (m: ServerMsg) => { out.push(m); } }; const s = L.hello(c, 'J' + i); L.handle(s, { t: 'create' }); const lb = out.find((m) => m.t === 'lobby'); codes.add(lb && lb.t === 'lobby' ? lb.lobby.code : ''); }
    expect(codes.size).toBe(1500); expect([...codes].every((c) => /^[A-Z2-9]{6}$/.test(c))).toBe(true);
  });

  it('création, arrivée par code, règles réservées à l\'hôte, lancement, vues privées, reconnexion, fin de partie, historique', async () => {
    const A = await new Bot('Alice').open(), B = await new Bot('Bob').open(), C = await new Bot('Chloé').open();
    // un message invalide ou énorme ne fait rien tomber
    A.send('pas du json'); A.send({ t: 'inconnu' }); A.send({ t: 'join', code: '../../etc' }); A.send({ t: 'mv', x: 'NaN' });
    const big = await new Bot('Gros').open(); big.send({ t: 'say', text: 'x'.repeat(9000) }); await sleep(300); expect(big.closed).toBe(true);
    A.send({ t: 'create', rules: { wolfRatio: 0.34, botTarget: 7, day1Len: 60, dayLen: 60, nightLen: 30, councilLen: 15, assemblyLen: 5, cycleLimit: 2 } });
    const lobby = (await A.wait('lobby')).lobby; expect(lobby.members).toHaveLength(1); expect(lobby.rules.wolfRatio).toBe(0.34);
    B.send({ t: 'join', code: 'ZZZZZZ' }); expect((await B.wait('err')).code).toBe('nolobby');
    B.send({ t: 'join', code: lobby.code.toLowerCase() }); C.send({ t: 'join', code: lobby.code });
    await sleep(200); expect(A.last('lobby')!.lobby.members.map((m) => m.name)).toEqual(['Alice', 'Bob', 'Chloé']);
    expect(B.last('lobby')!.lobby.you).toBe(1); expect(B.last('lobby')!.lobby.host).toBe(0);
    // seul l'hôte règle et lance
    B.msgs.length = 0; B.send({ t: 'rules', rules: { wolfRatio: 0.1 } }); expect((await B.wait('err')).code).toBe('nothost');
    B.msgs.length = 0; B.send({ t: 'start' }); expect((await B.wait('err')).code).toBe('nothost');
    expect(A.last('lobby')!.lobby.started).toBe(false);
    A.send({ t: 'rules', rules: { wolfRatio: 99 } }); await sleep(150); expect(A.last('lobby')!.lobby.rules.wolfRatio).toBe(0.45);
    A.send({ t: 'rules', rules: { wolfRatio: 0.3 } }); await sleep(100);
    A.send({ t: 'start' });
    const [ia, ib, ic] = await Promise.all([A.wait('init'), B.wait('init'), C.wait('init')]);
    expect(ia.players).toHaveLength(7); expect(new Set([ia.you, ib.you, ic.you]).size).toBe(3); expect(ia.cfg.wolfRatio).toBe(0.3);
    await Promise.all([A.wait('zone'), B.wait('s')]);
    // les règles sont figées après le lancement, et on n'entre plus dans le salon
    A.msgs = A.msgs.filter((m) => m.t !== 'err'); A.send({ t: 'rules', rules: { wolfRatio: 0.1 } }); expect((await A.wait('err')).code).toBe('started');
    const late = await new Bot('Retard').open(); late.send({ t: 'join', code: lobby.code }); expect((await late.wait('err')).code).toBe('started');
    // vues privées : personne ne reçoit le rôle d'un autre avant la fin
    const room = srv.lobbies.lobbies.get(lobby.code)!.room!, roles = room.G.players.map((p) => p.role);
    for (const [bot, init] of [[A, ia], [B, ib], [C, ic]] as const) {
      expect(init.role).toBe(roles[init.you]);
      const txt = JSON.stringify(bot.msgs.filter((m) => m.t !== 'init' && m.t !== 'log' && m.t !== 'lobby'));
      expect(/"roles?"|"camp"/.test(txt)).toBe(false);
    }
    // tchat global pendant l'assemblée, avec filtre
    B.send({ t: 'say', text: 'bonjour connard de village' }); await sleep(300);
    const seen = JSON.stringify(A.msgs.filter((m) => m.t === 'log')); expect(seen.includes('bonjour')).toBe(true); expect(seen.includes('connard')).toBe(false);
    // signalement
    A.send({ t: 'report', id: ib.you, why: 'insultes' }); await sleep(150); expect(srv.store.listReports(5)[0].reported).toBe('Bob');
    // déconnexion : un bot reprend après le délai ; reconnexion avec le jeton : le joueur retrouve son personnage
    const tokB = B.token, pB = room.G.players[ib.you];
    B.ws.close(); await sleep(250); expect(pB.human).toBe(true);
    await sleep(700); expect(pB.human).toBe(false);
    if (!room.isOver()) {
      const B2 = await new Bot('Bob').open(tokB); const again = await B2.wait('init', 4000);
      expect(again.you).toBe(ib.you); expect(again.role).toBe(ib.role); expect(pB.human).toBe(true);
      await B2.wait('zone'); B2.ws.close();
    }
    // fin de partie : rôles révélés, salon rouvert, partie enregistrée
    const over = await A.wait('over', 20000); expect(over.roles).toEqual(roles);
    await sleep(200); expect(A.last('lobby')!.lobby.started).toBe(false);
    const g = srv.store.listGames(5, 0); expect(g.total).toBe(1); expect(g.rows[0].players).toHaveLength(7); expect(g.rows[0].humans).toBe(3); expect(g.rows[0].winner).toBe(over.winner);
    for (const b of [A, C, late]) b.ws.close();
  }, 60000);
});

describe('administration', () => {
  const post = (path: string, body: unknown, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  it('refuse tout sans authentification, accepte mot de passe + TOTP, sert statistiques, historique, CSV et paramètres', async () => {
    for (const p of ['stats', 'games', 'games.csv', 'settings', 'reports']) expect((await fetch(base + '/api/admin/' + p)).status).toBe(401);
    expect((await post('/api/admin/settings', { maxLobbies: 1 })).status).toBe(401);
    expect((await post('/api/admin/login', { user: 'chef', password: PASS, code: '000000' })).status).toBe(401);
    expect((await post('/api/admin/login', { user: 'chef', password: 'faux', code: totp(SECRET) })).status).toBe(401);
    const ok = await post('/api/admin/login', { user: 'chef', password: PASS, code: totp(SECRET) }); expect(ok.status).toBe(200);
    const cookie = ok.headers.get('set-cookie')!.split(';')[0]; expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/);
    // un code TOTP ne sert qu'une fois
    expect((await post('/api/admin/login', { user: 'chef', password: PASS, code: totp(SECRET) })).status).toBe(401);
    const stats = await (await fetch(base + '/api/admin/stats', { headers: { cookie } })).json();
    expect(stats.stats.games).toBe(1); expect(stats.stats.village + stats.stats.loups).toBe(1); expect(stats.stats.bySize[0]).toMatchObject({ n: 7, games: 1 });
    expect(stats.stats.roles.reduce((a: number, r: { played: number }) => a + r.played, 0)).toBe(7);
    const dead = stats.stats.roles.reduce((a: number, r: { played: number; survived: number }) => a + r.played - r.survived, 0);
    expect(Object.values(stats.stats.causes as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(dead);
    const games = await (await fetch(base + '/api/admin/games', { headers: { cookie } })).json(); expect(games.rows[0].votes).toBeDefined();
    const csv = await (await fetch(base + '/api/admin/games.csv', { headers: { cookie } })).text(); expect(csv.split('\n').length).toBe(3); expect(csv).toContain('vainqueur');
    const set = await post('/api/admin/settings', { defaults: { wolfRatio: 0.4, inconnu: 3 }, takeoverDelay: 30, maxLobbies: 50 }, cookie); expect(set.status).toBe(200);
    expect((await set.json()).settings).toEqual({ defaults: { wolfRatio: 0.4 }, takeoverDelay: 30, maxLobbies: 50 });
    expect((await (await fetch(base + '/api/rules')).json()).defaults.wolfRatio).toBe(0.4);
    expect((await post('/api/admin/logout', {}, cookie)).status).toBe(200);
    expect((await fetch(base + '/api/admin/stats', { headers: { cookie } })).status).toBe(401);
  });
  it('bloque l\'adresse après cinq échecs', async () => {
    let st = 0; for (let i = 0; i < 6; i++) st = (await post('/api/admin/login', { user: 'chef', password: 'x', code: '123456' })).status;
    expect(st).toBe(429);
    expect((await post('/api/admin/login', { user: 'chef', password: PASS, code: totp(SECRET, Date.now() + 30000) })).status).toBe(429);
  });
  it('TOTP conforme à la RFC 6238 (vecteur de test SHA-1)', () => { expect(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000)).toBe('287082'); });
});

describe('application Android', () => {
  it('sert assetlinks.json pour la TWA et accepte l\'origine de l\'application Capacitor quand ALLOWED_ORIGINS est utilisé', async () => {
    expect((await fetch(base + '/.well-known/assetlinks.json')).status).toBe(404);   // non configuré : rien à prouver
    const s2 = await startServer({ port: 0, dbFile: ':memory:', quiet: true, clientDir: '/nonexistent', origins: ['https://jeu.exemple.fr', 'https://localhost'], twa: { pkg: 'fr.lunerouge.app', sha256: ['AA:BB'] } });
    try {
      const url = 'http://127.0.0.1:' + s2.port;
      const links = await (await fetch(url + '/.well-known/assetlinks.json')).json() as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
      expect(links[0].target).toEqual({ namespace: 'android_app', package_name: 'fr.lunerouge.app', sha256_cert_fingerprints: ['AA:BB'] });
      const tryWs = (origin: string) => new Promise<boolean>((ok) => { const ws = new WebSocket(url.replace('http', 'ws') + '/ws', { origin }); ws.on('open', () => { ws.close(); ok(true); }); ws.on('error', () => ok(false)); });
      expect(await tryWs('https://localhost')).toBe(true);
      expect(await tryWs('https://pirate.exemple')).toBe(false);
    } finally { await s2.close(); }
  });
});
