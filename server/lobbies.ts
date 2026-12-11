// Salons : un joueur crée un salon avec les règles du monde, partage le lien, voit les autres arriver et lance la partie.
// L'hôte n'a aucun pouvoir en jeu. Ce module ne connaît pas le réseau : il reçoit des messages validés et renvoie quoi émettre.
import { randomBytes, randomInt } from 'node:crypto';
import { makeCfg } from '../core/index';
import { Room, type RoomSummary } from '../core/room';
import type { Cfg, CfgInput } from '../core/types';
import { cleanName, type ClientMsg, type GameMsg, type LobbyState, type ServerMsg } from '../shared/protocol';
import type { Settings } from './store';

export interface Conn { send(m: ServerMsg): void }
export interface Session { token: string; name: string; conn: Conn | null; code: string | null; seen: number; chatT: number; chatN: number }
interface Member { token: string; name: string; pid: number }
interface Lobby { code: string; host: string; members: Member[]; rules: Cfg; rulesIn: CfgInput; room: Room | null; started: boolean; emptySince: number; created: number }
export interface LobbyHooks { settings(): Settings; onGameOver(code: string, s: RoomSummary): void; onReport(r: { code: string; reported: string; reporter: string; why: string; lines: string[] }): void }

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // sans caractères ambigus (0/O, 1/I/L)
// Filtre minimal des pseudos et du tchat : à compléter selon votre communauté.
const BANNED = [/\bn[i1]gg/i, /\bp[uû]t[e3]s?\b/i, /\bsalop/i, /\bencul/i, /\bfdp\b/i, /\bnazi/i, /\bhitler/i, /\bconnard/i, /\bconnasse/i, /\bpd\b/i, /\bfuck/i, /\bbitch/i, /\badmin\b/i, /\bmod[eé]rateur/i];
export function nameOk(n: string): boolean { return n.length >= 2 && !BANNED.some((r) => r.test(n)); }
export function maskText(t: string): string { let o = t; for (const r of BANNED.slice(0, -2)) o = o.replace(new RegExp(r.source.replace(/\\b/g, '') + '\\w*', 'gi'), '***'); return o; }

export class Lobbies {
  readonly sessions = new Map<string, Session>();
  readonly lobbies = new Map<string, Lobby>();
  constructor(private hooks: LobbyHooks) {}

  // ---------- Sessions (un jeton aléatoire gardé dans le navigateur ; aucun compte, aucun e-mail) ----------
  hello(conn: Conn, rawName: string, token?: string): Session {
    let s = token ? this.sessions.get(token) : undefined;
    let name = cleanName(rawName); if (!nameOk(name)) name = 'Joueur' + randomInt(100, 999);
    if (!s) { s = { token: randomBytes(18).toString('base64url'), name, conn: null, code: null, seen: Date.now(), chatT: 0, chatN: 0 }; this.sessions.set(s.token, s); }
    else if (s.conn && s.conn !== conn) s.conn.send({ t: 'err', code: 'replaced', msg: 'Connexion reprise depuis un autre onglet.' });
    const lb = s.code ? this.lobbies.get(s.code) : undefined;
    if (!lb || !lb.started) s.name = name;                      // on ne change pas de pseudo en pleine partie
    s.conn = conn; s.seen = Date.now();
    conn.send({ t: 'welcome', v: 1, token: s.token, name: s.name });
    if (lb) {
      const m = lb.members.find((x) => x.token === s!.token);
      if (m) { if (!lb.started) m.name = this.uniqueName(lb, s.name, s.token); this.broadcast(lb); if (lb.started && lb.room && m.pid >= 0) lb.room.connect(m.pid); }
      else s.code = null;
    } else s.code = null;
    return s;
  }
  bye(s: Session, conn: Conn): void {
    if (s.conn !== conn) return;
    s.conn = null; s.seen = Date.now();
    const lb = s.code ? this.lobbies.get(s.code) : undefined; if (!lb) return;
    const m = lb.members.find((x) => x.token === s.token);
    if (lb.started && lb.room && m && m.pid >= 0) lb.room.disconnect(m.pid);
    this.broadcast(lb);
  }

  // ---------- Messages ----------
  handle(s: Session, m: ClientMsg): void {
    s.seen = Date.now();
    const send = (x: ServerMsg): void => { s.conn?.send(x); };
    const err = (code: string, msg: string): void => send({ t: 'err', code, msg });
    let lb = s.code ? this.lobbies.get(s.code) : undefined;
    switch (m.t) {
      case 'hello': return;
      case 'ping': send({ t: 'pong', n: m.n }); return;
      case 'create': {
        if (lb) this.leave(s, lb);
        const set = this.hooks.settings();
        if (this.lobbies.size >= set.maxLobbies) return err('full', 'Le serveur est plein, réessaie plus tard.');
        const rulesIn = { ...set.defaults, ...(m.rules || {}) };
        const code = this.newCode();
        lb = { code, host: s.token, members: [{ token: s.token, name: s.name, pid: -1 }], rules: makeCfg(rulesIn), rulesIn, room: null, started: false, emptySince: 0, created: Date.now() };
        this.lobbies.set(code, lb); s.code = code; this.broadcast(lb);
        return;
      }
      case 'join': {
        const target = this.lobbies.get(m.code);
        if (!target) return err('nolobby', 'Ce salon n\'existe pas (ou plus).');
        if (lb === target) { this.broadcast(lb); return; }
        if (target.started) return err('started', 'La partie a déjà commencé dans ce salon.');
        if (target.members.length >= target.rules.maxPlayers) return err('lobbyfull', 'Ce salon est complet.');
        if (lb) this.leave(s, lb);
        target.members.push({ token: s.token, name: this.uniqueName(target, s.name, s.token), pid: -1 }); s.code = target.code; this.broadcast(target);
        return;
      }
      case 'leave': if (lb) this.leave(s, lb); send({ t: 'left' }); return;
      case 'rules': {
        if (!lb) return;
        if (lb.host !== s.token) return err('nothost', 'Seul le créateur du salon règle le monde.');
        if (lb.started) return err('started', 'Les règles sont figées une fois la partie lancée.');
        lb.rulesIn = { ...lb.rulesIn, ...m.rules }; lb.rules = makeCfg(lb.rulesIn);
        if (lb.rules.maxPlayers < lb.members.length) { lb.rulesIn.maxPlayers = lb.members.length; lb.rules = makeCfg(lb.rulesIn); }
        this.broadcast(lb);
        return;
      }
      case 'start': {
        if (!lb) return;
        if (lb.host !== s.token) return err('nothost', 'Seul le créateur du salon lance la partie.');
        if (lb.started) return;
        this.start(lb);
        return;
      }
      case 'report': {
        if (!lb || !lb.room) return;
        const G = lb.room.G, me = lb.members.find((x) => x.token === s.token), t = G.players[m.id];
        if (!me || !t || m.id === me.pid) return;
        this.hooks.onReport({ code: lb.code, reported: t.name, reporter: me.name, why: (m.why || '').slice(0, 200), lines: G.log.filter((l) => l.from === t.id).slice(-12).map((l) => l.text) });
        send({ t: 'err', code: 'reported', msg: 'Signalement enregistré. Merci.' });
        return;
      }
      default: {
        // intention de jeu
        if (!lb || !lb.started || !lb.room) return;
        const me = lb.members.find((x) => x.token === s.token); if (!me || me.pid < 0) return;
        if (m.t === 'say' || m.t === 'pack') {
          const now = Date.now(); s.chatN = Math.max(0, s.chatN - (now - s.chatT) / 1500); s.chatT = now;     // au plus ~4 messages d'affilée, puis un toutes les 1,5 s
          if (s.chatN >= 4) return; s.chatN++;
          m = { t: m.t, text: maskText(m.text) };
        }
        lb.room.intent(me.pid, m as GameMsg);
      }
    }
  }
  private uniqueName(lb: Lobby, name: string, token: string): string {
    let n = name, k = 2;
    while (lb.members.some((x) => x.token !== token && x.name.toLowerCase() === n.toLowerCase())) n = name.slice(0, 12) + k++;
    return n;
  }
  private newCode(): string {
    for (;;) { let c = ''; for (let i = 0; i < 6; i++) c += CODE_CHARS[randomInt(CODE_CHARS.length)]; if (!this.lobbies.has(c)) return c; }     // jamais deux salons avec le même code
  }
  private leave(s: Session, lb: Lobby): void {
    const m = lb.members.find((x) => x.token === s.token);
    if (lb.started && lb.room && m && m.pid >= 0) { lb.room.disconnect(m.pid); m.token = ''; }        // en jeu : un bot reprendra le personnage
    else lb.members = lb.members.filter((x) => x.token !== s.token);
    s.code = null;
    const left = lb.members.filter((x) => x.token);
    if (!left.length && !lb.started) { this.lobbies.delete(lb.code); return; }
    if (lb.host === s.token && left.length) lb.host = left[0].token;
    this.broadcast(lb);
  }
  private start(lb: Lobby): void {
    const set = this.hooks.settings(), humans = lb.members.filter((x) => x.token);
    const n = Math.max(4, humans.length, lb.rules.fillBots ? lb.rules.botTarget : 0);
    lb.members = humans; humans.forEach((m, i) => { m.pid = i; });
    lb.room = new Room({ cfg: lb.rules, humans: humans.map((m) => ({ name: m.name })), n: Math.min(n, Math.max(lb.rules.maxPlayers, humans.length)), takeoverDelay: set.takeoverDelay });
    lb.started = true;
    this.broadcast(lb);
    for (const m of humans) if (this.sessions.get(m.token)?.conn) lb.room.connect(m.pid);
  }
  state(lb: Lobby, token: string): LobbyState {
    const mem = lb.members.filter((x) => x.token);
    return { code: lb.code, host: mem.findIndex((x) => x.token === lb.host), you: mem.findIndex((x) => x.token === token), started: lb.started, rules: lb.rules,
      members: mem.map((x, i) => ({ id: i, name: x.name, online: !!this.sessions.get(x.token)?.conn })) };
  }
  private broadcast(lb: Lobby): void { for (const m of lb.members) { const s = this.sessions.get(m.token); if (s?.conn) s.conn.send({ t: 'lobby', lobby: this.state(lb, m.token) }); } }

  // ---------- Boucle (appelée 20 fois par seconde) ----------
  tick(dt: number): void {
    const now = Date.now();
    for (const lb of this.lobbies.values()) {
      const online = lb.members.filter((m) => this.sessions.get(m.token)?.conn).length;
      if (lb.started && lb.room) {
        lb.room.step(dt);
        for (const m of lb.members) { const c = this.sessions.get(m.token)?.conn; const out = lb.room.drain(m.pid); if (c) for (const msg of out) c.send(msg); }
        if (lb.room.isOver()) {
          lb.room.step(0.05);
          for (const m of lb.members) { const c = this.sessions.get(m.token)?.conn; const out = lb.room.drain(m.pid); if (c) for (const msg of out) c.send(msg); }
          this.hooks.onGameOver(lb.code, lb.room.summary());
          lb.room = null; lb.started = false; lb.members = lb.members.filter((x) => x.token); lb.members.forEach((x) => { x.pid = -1; });
          if (!lb.members.some((x) => x.token === lb.host) && lb.members.length) lb.host = lb.members[0].token;
          this.broadcast(lb);
        }
      }
      // un salon sans personne en ligne disparaît au bout de 10 minutes (2 min s'il n'a pas commencé)
      if (online === 0) { if (!lb.emptySince) lb.emptySince = now; else if (now - lb.emptySince > (lb.started ? 600e3 : 120e3)) { for (const m of lb.members) { const s = this.sessions.get(m.token); if (s) s.code = null; } this.lobbies.delete(lb.code); } }
      else lb.emptySince = 0;
    }
  }
  /** oublie les sessions inactives depuis longtemps */
  sweep(): void { const now = Date.now(); for (const [k, s] of this.sessions) if (!s.conn && !s.code && now - s.seen > 2 * 3600e3) this.sessions.delete(k); }
  counts(): { lobbies: number; playing: number; online: number } { let playing = 0, online = 0; for (const lb of this.lobbies.values()) if (lb.started) playing++; for (const s of this.sessions.values()) if (s.conn) online++; return { lobbies: this.lobbies.size, playing, online }; }
}
