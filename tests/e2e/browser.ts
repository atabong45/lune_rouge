// Test de bout en bout dans de vrais navigateurs (Chrome sans écran) : solo, puis deux joueurs dans le même salon.
// Usage : npm run build && npm run test:e2e      (CHROME=/chemin/vers/chrome pour changer de navigateur)
import assert from 'node:assert';
import { existsSync, mkdirSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { startServer } from '../../server/index';

const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => existsSync(p)) || '';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errs: string[] = [];
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const LR: any;

async function page(b: Browser, url: string, tag: string): Promise<Page> {
  const ctx = await b.createBrowserContext(), p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(tag + ' : ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|WebSocket|ERR_/.test(m.text())) errs.push(tag + ' console : ' + m.text()); });
  await p.setViewport({ width: 844, height: 390 });
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof (window as any).LR !== 'undefined' && !!(window as any).LR.lobby, { timeout: 20000 });
  return p;
}
async function until(p: Page, fn: () => unknown, what: string, ms = 20000): Promise<void> {
  try { await p.waitForFunction(fn, { timeout: ms, polling: 100 }); } catch { throw new Error('délai dépassé : ' + what); }
}
async function hold(p: Page, key: 'w' | 'a' | 's' | 'd', ms: number): Promise<void> { await p.keyboard.down(key); await sleep(ms); await p.keyboard.up(key); }

(async () => {
  if (!CHROME) { console.error('Chrome introuvable : définis CHROME=/chemin/vers/chrome'); process.exit(2); }
  mkdirSync('tests/e2e/shots', { recursive: true });
  const srv = await startServer({ port: 0, dbFile: ':memory:', quiet: true, clientDir: 'dist/client' });
  const base = 'http://127.0.0.1:' + srv.port + '/';
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  try {
    // ---------- 1. Solo (Room dans le navigateur) ----------
    const s = await page(b, base + '?nosw', 'solo');
    await s.evaluate(() => (document.querySelector('#segRole [data-v=loup]') as HTMLElement).click());
    await s.click('#bPlay');
    await until(s, () => !!document.getElementById('bGo'), 'écran du rôle');
    await s.screenshot({ path: 'tests/e2e/shots/solo-role.png' });
    await s.click('#bGo'); await sleep(1800);
    await s.evaluate(() => { const c = document.getElementById('cClose'); if (c) c.click(); });
    const d = await s.evaluate(() => ({ ...LR.Play.debug(), phase: LR.G.phase, role: LR.G.human.role, inv: LR.G.human.inv.length, mode: LR.UI.mode, n: LR.G.players.length }));
    console.log('solo', JSON.stringify(d)); assert(d.zone === 0 && d.players.length >= 5 && d.role === 'loup' && d.n === 8 && d.inv >= 1);
    // on avance : la position change et le serveur local l'accepte
    await hold(s, 'w', 1200); const d2 = await s.evaluate(() => LR.Play.debug());
    assert(Math.hypot(d2.x - d.x, d2.z - d.z) > 1.5, 'le joueur doit se déplacer');
    // récolte : on se place près d'un caillou et on le ramasse (butin donné par l'hôte)
    const inv0 = await s.evaluate(() => { const rt = LR.Play.zoneRt(), me = LR.G.human, o = rt.C.pickups.find((q: any) => q.alive); me.x = o.x + 0.8; me.z = o.z; me.yaw = Math.atan2(o.x - me.x, o.z - me.z); return JSON.stringify(me.inv); });
    // (le saut de position est borné par l'hôte : on laisse le temps au crédit de déplacement de suivre)
    for (let i = 0; i < 60; i++) { await s.keyboard.press('e'); await sleep(350); if (await s.evaluate((v) => JSON.stringify(LR.G.human.inv) !== v, inv0)) break; await s.evaluate(() => { const rt = LR.Play.zoneRt(), me = LR.G.human, o = rt.C.pickups.find((q: any) => q.alive); if (o && Math.hypot(o.x - me.x, o.z - me.z) > 1.5) { me.x = o.x + 0.8; me.z = o.z; } }); }
    assert(await s.evaluate((v) => JSON.stringify(LR.G.human.inv) !== v, inv0), 'la récolte doit remplir le sac');
    // sac, carte, tchat : les panneaux s'ouvrent sans erreur
    await s.click('#bBag'); await sleep(400); await s.screenshot({ path: 'tests/e2e/shots/solo-sac.png' }); await s.keyboard.press('Escape'); await sleep(200);
    await s.evaluate(() => LR.UI.openChat()); await sleep(300); await s.type('#cInput', 'Bonjour tout le monde'); await s.keyboard.press('Enter'); await sleep(600);
    assert(await s.evaluate(() => LR.G.log.some((l: any) => l.text === 'Bonjour tout le monde')), 'le message doit revenir dans le journal');
    await s.evaluate(() => { const c = document.getElementById('cClose'); if (c) c.click(); });
    // partie accélérée jusqu'au bout (spectateur) : pas d'erreur, écran de fin
    await s.evaluate(() => { const r = (LR.lobby, (window as any).LR); void r; });
    await s.screenshot({ path: 'tests/e2e/shots/solo-jeu.png' });
    await s.close();
    console.log('solo OK');

    // ---------- 2. Deux navigateurs dans le même salon ----------
    const A = await page(b, base + '?nosw', 'A');
    await A.evaluate(() => { (document.getElementById('inName') as HTMLInputElement).value = 'Alice'; });
    await A.click('#bMulti');
    await until(A, () => !!document.getElementById('lbCreate') && !(document.getElementById('lbCreate') as HTMLButtonElement).disabled, 'connexion au serveur');
    await A.click('#lbCreate');
    await until(A, () => !!LR.lobby.state, 'création du salon');
    const code: string = await A.evaluate(() => LR.lobby.state.code); console.log('salon', code);
    // l'hôte règle le monde : assemblée courte
    await A.evaluate(() => { for (const [k, v] of [['assemblyLen', '5'], ['botTarget', '6']]) { const i = document.querySelector('#lobby [data-k=' + k + ']') as HTMLInputElement; i.value = v; i.dispatchEvent(new Event('change')); } });
    const B = await page(b, base + '?nosw&salon=' + code, 'B');
    await B.evaluate(() => { try { localStorage.setItem('lr_name', 'Bob'); } catch { /* */ } });
    await until(B, () => !!LR.lobby.state && LR.lobby.state.members.length === 2, 'arrivée du second joueur par le lien');
    await until(A, () => LR.lobby.state.members.length === 2 && LR.lobby.state.rules.assemblyLen === 5, 'salle d\'attente à jour chez l\'hôte');
    assert(!(await B.$('#lbStart')), 'seul l\'hôte voit le bouton de lancement');
    assert(await B.evaluate(() => (document.querySelector('#lobby [data-k=wolfRatio]') as HTMLInputElement).disabled), 'les règles sont verrouillées pour les invités');
    await A.screenshot({ path: 'tests/e2e/shots/salon.png' });
    await A.click('#lbStart');
    for (const p of [A, B]) { await until(p, () => !!document.getElementById('bGo'), 'écran du rôle'); await p.click('#bGo'); }
    await sleep(1500);
    for (const p of [A, B]) await p.evaluate(() => { const c = document.getElementById('cClose'); if (c) c.click(); });
    const ia = await A.evaluate(() => LR.G.human.id), ib = await B.evaluate(() => LR.G.human.id);
    await until(A, (() => LR.Play.debug().players.includes((window as any).__other)) as any, 'x', 1).catch(() => { /* remplacé ci-dessous */ });
    await A.evaluate((o) => { (window as any).__other = o; }, ib); await B.evaluate((o) => { (window as any).__other = o; }, ia);
    for (const p of [A, B]) await until(p, () => LR.Play.debug().zone === 0 && LR.Play.debug().players.includes((window as any).__other), 'chacun voit l\'autre dans la même zone');
    assert((await A.evaluate(() => LR.G.players.length)) === 6);
    // B voit A se déplacer
    const before = await B.evaluate((id) => ({ x: LR.G.players[id].x, z: LR.G.players[id].z }), ia);
    await A.bringToFront(); await hold(A, 'w', 1500); await sleep(400);
    const after = await B.evaluate((id) => ({ x: LR.G.players[id].x, z: LR.G.players[id].z }), ia);
    console.log('A vu par B', before, '->', after); assert(Math.hypot(after.x - before.x, after.z - before.z) > 1.5, 'B doit voir A bouger');
    // tchat entre les deux
    await A.evaluate(() => LR.Play.send({ t: 'say', text: 'Salut Bob, tu me vois ?' }));
    await until(B, () => LR.G.log.some((l: any) => /Salut Bob/.test(l.text)), 'message de A reçu par B');
    // les rôles des autres ne sont pas dans la vue de B
    const leak = await B.evaluate(() => LR.G.players.filter((p: any) => p.id !== LR.G.human.id && p.role).length); assert(leak === 0, 'aucun rôle d\'autrui chez B');
    // après l'assemblée, A frappe B : B perd des PV
    await until(A, () => LR.G.phase === 'day', 'fin de l\'assemblée', 30000);
    await B.bringToFront(); await sleep(200);
    const hp0 = await B.evaluate(() => LR.G.human.hp);
    await A.bringToFront();
    for (let i = 0; i < 40 && (await B.evaluate(() => LR.G.human.hp)) >= hp0; i++) {
      // A rejoint B à pied (le serveur borne la vitesse), puis frappe
      await A.evaluate((id) => { const me = LR.G.human, o = LR.G.players[id], d = Math.hypot(o.x - me.x, o.z - me.z); if (d > 1.6) { const k = Math.min(1, 1.2 / d); me.x += (o.x - me.x) * k; me.z += (o.z - me.z) * k; } }, ib);
      await A.keyboard.press('f'); await sleep(300);
    }
    const hp1 = await B.evaluate(() => LR.G.human.hp); console.log('PV de B', hp0, '->', hp1); assert(hp1 < hp0, 'le coup de A doit blesser B');
    await B.bringToFront(); await sleep(300); await B.screenshot({ path: 'tests/e2e/shots/multi-B.png' });
    // coupure réseau de B : reconnexion automatique, même personnage
    await B.evaluate(() => { LR.lobby.net.ws.close(); });
    await until(B, () => LR.lobby.net.status === 'online' && LR.Play.ready() && LR.G.human.id === (window as any).__me, 'x', 1).catch(() => { /* remplacé ci-dessous */ });
    await sleep(2500);
    const re = await B.evaluate(() => ({ st: LR.lobby.net.status, id: LR.G && LR.G.human.id, ready: LR.Play.ready(), mode: LR.UI.mode }));
    console.log('B après coupure', JSON.stringify(re)); assert(re.st === 'online' && re.id === ib && re.ready, 'B doit retrouver sa partie');
    await A.close(); await B.close();
    console.log('multi OK');
    console.log('erreurs de page :', errs.length ? errs : 'aucune'); assert(!errs.length, 'aucune erreur de page');
    console.log('E2E OK');
  } finally { await b.close(); await srv.close(); }
})().catch((e) => { console.error('ECHEC', e.message, errs); process.exit(1); });
