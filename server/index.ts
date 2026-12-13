// Serveur Lune Rouge : fichiers statiques du client, WebSocket de jeu (/ws), administration (/admin, /api/admin/*).
// Variables d'environnement : voir DEPLOY.md.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { D, makeCfg } from '../core/index';
import { RULE_LABELS } from '../shared/labels';
import { MAX_MSG_BYTES, validateClientMsg, type ServerMsg } from '../shared/protocol';
import { ADMIN_HTML } from './admin-page';
import { AdminAuth } from './auth';
import { Lobbies, type Session } from './lobbies';
import { computeStats, DEFAULT_SETTINGS, gamesCsv, openStore, type Settings, type Store } from './store';

export interface ServerOpts { port?: number; dbFile?: string; clientDir?: string; admin?: AdminAuth; quiet?: boolean; tickMs?: number; origins?: string[];
  /** application Android (TWA) autorisée à ouvrir le site en plein écran : nom du paquet + empreintes SHA-256 du certificat de signature */
  twa?: { pkg: string; sha256: string[] };
  /** accélère le temps de jeu (tests uniquement) */
  timeScale?: number }
export interface Running { port: number; close(): Promise<void>; lobbies: Lobbies; store: Store; setSettings(s: Settings): void }

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json' };

export async function startServer(opts: ServerOpts = {}): Promise<Running> {
  const here = typeof __dirname !== 'undefined' ? __dirname : fileURLToPath(new URL('.', import.meta.url));
  const clientDir = resolve(opts.clientDir || process.env.CLIENT_DIR || [join(here, '../client'), join(here, '../dist/client')].find((d) => existsSync(d)) || join(here, '../dist/client'));
  const store = await openStore(opts.dbFile || process.env.DB_FILE || 'lune-rouge.sqlite');
  const admin = opts.admin || AdminAuth.fromEnv(process.env);
  const origins = opts.origins || (process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const twa = opts.twa || (process.env.TWA_PACKAGE && process.env.TWA_SHA256 ? { pkg: process.env.TWA_PACKAGE.trim(), sha256: process.env.TWA_SHA256.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) } : null);
  const log = (...a: unknown[]): void => { if (!opts.quiet) console.log(new Date().toISOString(), ...a); };
  let settings: Settings = { ...DEFAULT_SETTINGS, ...store.getSettings() };
  const lobbies = new Lobbies({
    settings: () => settings,
    onGameOver: (code, s) => { try { const id = store.saveGame(code, s); log('[partie] terminée', 'n=' + s.n, 'humains=' + s.humans, 'vainqueur=' + s.winner, 'jours=' + s.days, 'id=' + id); } catch (e) { console.error('[store] échec de sauvegarde', (e as Error).message); } },
    onReport: (r) => { try { store.addReport(r); } catch (e) { console.error('[store] signalement non enregistré', (e as Error).message); } }
  });

  // ---------- HTTP ----------
  const ipOf = (req: IncomingMessage): string => (process.env.TRUST_PROXY === '1' && typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : req.socket.remoteAddress) || '?';
  const json = (res: ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}): void => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
  const cookie = (req: IncomingMessage, name: string): string | undefined => (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find((c) => c[0] === name)?.[1];
  const readBody = (req: IncomingMessage): Promise<unknown> => new Promise((ok) => {
    let n = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { n += c.length; if (n > 20000) { req.destroy(); ok(null); } else chunks.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { ok(null); } });
    req.on('error', () => ok(null));
  });
  const SEC = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY' };

  async function adminApi(req: IncomingMessage, res: ServerResponse, path: string, url: URL): Promise<void> {
    const ip = ipOf(req), tok = cookie(req, 'lr_admin');
    if (path === 'me') return json(res, 200, { enabled: admin.enabled, ok: admin.check(tok) });
    if (!admin.enabled) return json(res, 503, { error: 'Administration désactivée : identifiants non configurés.' });
    if (path === 'login' && req.method === 'POST') {
      const wait = admin.blockedFor(ip); if (wait) return json(res, 429, { error: 'Trop de tentatives. Réessaie dans ' + Math.ceil(wait / 60) + ' min.' });
      const b = (await readBody(req)) as Record<string, unknown> | null;
      const t = b ? await admin.login(ip, b.user, b.password, b.code) : null;
      if (!t) { log('[admin] connexion refusée'); return json(res, 401, { error: 'Identifiants ou code incorrects.' }); }
      const secure = req.headers['x-forwarded-proto'] === 'https' || (req.socket as { encrypted?: boolean }).encrypted ? '; Secure' : '';
      log('[admin] connexion acceptée');
      return json(res, 200, { ok: true }, { 'set-cookie': 'lr_admin=' + t + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' + secure });
    }
    if (!admin.check(tok)) return json(res, 401, { error: 'Connexion requise.' });
    // toute requête qui modifie quelque chose doit venir de la même origine
    if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Origine refusée.' });
    if (path === 'logout' && req.method === 'POST') { admin.logout(tok); return json(res, 200, { ok: true }, { 'set-cookie': 'lr_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
    if (path === 'stats') return json(res, 200, { stats: computeStats(store.allGames()), live: lobbies.counts() });
    if (path === 'games') { const limit = Math.min(100, Math.max(1, +(url.searchParams.get('limit') || 25))), offset = Math.max(0, +(url.searchParams.get('offset') || 0)); return json(res, 200, store.listGames(limit, offset)); }
    if (path === 'games.csv') { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="lune-rouge-parties.csv"', 'cache-control': 'no-store' }); res.end('\ufeff' + gamesCsv(store.allGames())); return; }
    if (path === 'reports') return json(res, 200, { rows: store.listReports(200) });
    if (path === 'settings' && req.method === 'GET') return json(res, 200, { settings, spec: D.CFG_SPEC, labels: RULE_LABELS });
    if (path === 'settings' && req.method === 'POST') {
      const b = (await readBody(req)) as Partial<Settings> | null; if (!b || typeof b !== 'object') return json(res, 400, { error: 'Corps invalide.' });
      const defaults: Record<string, number> = {}, full = makeCfg(b.defaults || {}) as unknown as Record<string, number>;
      for (const k of Object.keys(b.defaults || {})) if (k in D.CFG_SPEC && typeof (b.defaults as Record<string, unknown>)[k] === 'number') defaults[k] = full[k];
      settings = { defaults, takeoverDelay: Math.max(5, Math.min(600, +(b.takeoverDelay ?? settings.takeoverDelay) || 45)), maxLobbies: Math.max(1, Math.min(2000, Math.round(+(b.maxLobbies ?? settings.maxLobbies) || 100))) };
      store.setSettings(settings); log('[admin] paramètres modifiés');
      return json(res, 200, { ok: true, settings });
    }
    json(res, 404, { error: 'Inconnu.' });
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): void {
    let rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    let file = join(clientDir, rel);
    if (!file.startsWith(clientDir) || !existsSync(file) || !statSync(file).isFile()) {
      if (extname(rel)) { res.writeHead(404, SEC); res.end('Introuvable'); return; }
      file = join(clientDir, 'index.html');
      if (!existsSync(file)) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Serveur Lune Rouge en marche. Le client n\'est pas construit (npm run build).'); return; }
    }
    const ext = extname(file), immutable = /[/\\]assets[/\\]/.test(file);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', ...SEC, 'x-frame-options': 'SAMEORIGIN' });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).pipe(res);
  }

  const http = createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url || '/', 'http://x'), p = url.pathname;
        if (p === '/healthz') return json(res, 200, { ok: true, ...lobbies.counts() });
        // Digital Asset Links : prouve à Android que l'application TWA et ce site appartiennent au même éditeur (voir ANDROID.md)
        if (p === '/.well-known/assetlinks.json') {
          if (!twa) { res.writeHead(404, SEC); res.end('Introuvable'); return; }
          return json(res, 200, [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: twa.pkg, sha256_cert_fingerprints: twa.sha256 } }]);
        }
        if (p === '/api/rules') return json(res, 200, { spec: D.CFG_SPEC, labels: RULE_LABELS, defaults: makeCfg(settings.defaults) }, { 'access-control-allow-origin': '*' });
        if (p.startsWith('/api/admin/')) return await adminApi(req, res, p.slice(11), url);
        if (p === '/admin' || p === '/admin/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'", ...SEC }); res.end(ADMIN_HTML); return; }
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); res.end(); return; }
        serveStatic(req, res, p);
      } catch (e) { console.error('[http]', (e as Error).message); if (!res.headersSent) res.writeHead(500); res.end(); }
    })();
  });

  // ---------- WebSocket ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG_BYTES, perMessageDeflate: { threshold: 1024 } });
  const perIp = new Map<string, number>();
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://x'), ip = ipOf(req);
    const badOrigin = origins.length > 0 && !!req.headers.origin && !origins.includes(req.headers.origin);
    if (url.pathname !== '/ws' || badOrigin || (perIp.get(ip) || 0) >= 12) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws, ip));
  });
  function onSocket(ws: WebSocket, ip: string): void {
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    let session: Session | null = null, tokens = 80, last = Date.now(), dropped = 0, alive = true;
    const conn = { send(m: ServerMsg): void { if (ws.readyState === 1 && ws.bufferedAmount < 1_500_000) ws.send(JSON.stringify(m)); } };
    ws.on('message', (data, isBinary) => {
      alive = true;
      // limitation de débit par connexion : 40 messages par seconde en régime, 80 en rafale
      const now = Date.now(); tokens = Math.min(80, tokens + (now - last) * 0.04); last = now;
      if (tokens < 1) { if (++dropped > 400) ws.close(1008, 'debit'); return; }
      tokens--;
      if (isBinary) return;
      let raw: unknown; try { raw = JSON.parse(data.toString()); } catch { return; }
      const m = validateClientMsg(raw); if (!m) return;                       // message invalide : ignoré, jamais d'exception
      try {
        if (m.t === 'hello') { session = lobbies.hello(conn, m.name, m.token); return; }
        if (!session) return;
        lobbies.handle(session, m);
      } catch (e) { console.error('[ws] erreur de traitement', (e as Error).message); }
    });
    ws.on('pong', () => { alive = true; });
    const beat = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; try { ws.ping(); } catch { /* fermé */ } }, 20000);
    ws.on('close', () => { clearInterval(beat); perIp.set(ip, Math.max(0, (perIp.get(ip) || 1) - 1)); if (session) lobbies.bye(session, conn); });
    ws.on('error', () => { /* une trame trop grosse ou mal formée ferme la connexion, sans toucher au serveur */ });
  }

  // ---------- Boucle de jeu ----------
  const tickMs = opts.tickMs || 50; let prev = Date.now();
  const loop = setInterval(() => { const now = Date.now(), dt = Math.min(0.25, (now - prev) / 1000); prev = now; try { lobbies.tick(dt * (opts.timeScale || 1)); } catch (e) { console.error('[boucle]', (e as Error).stack); } }, tickMs);
  const sweep = setInterval(() => lobbies.sweep(), 60000);

  const port = await new Promise<number>((ok) => { http.listen(opts.port ?? +(process.env.PORT || 8787), () => ok((http.address() as { port: number }).port)); });
  log('[serveur] Lune Rouge écoute sur le port', port, '· client :', clientDir, '· admin :', admin.enabled ? 'activée' : 'désactivée');
  return {
    port, lobbies, store, setSettings: (ns: Settings) => { settings = ns; store.setSettings(ns); },
    close: () => new Promise<void>((ok) => { clearInterval(loop); clearInterval(sweep); for (const c of wss.clients) c.terminate(); wss.close(); http.close(() => { store.close(); ok(); }); })
  };
}

// lancé directement (node dist/server/index.js ou tsx server/index.ts)
const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && /server[/\\]index\.(ts|js)$/.test(entry)) {
  process.on('unhandledRejection', (e) => console.error('[rejet non géré]', e));
  process.on('uncaughtException', (e) => console.error('[exception non gérée]', e));
  void startServer();
}
