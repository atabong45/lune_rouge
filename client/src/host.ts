// L'« hôte » est celui qui fait autorité sur la partie. Le client parle toujours le même protocole :
//  - LocalHost : la Room tourne dans le navigateur (solo, hors ligne) ;
//  - Net : la Room tourne sur le serveur, joint par WebSocket (salons, reconnexion automatique).
import { Room, type RoomOpts } from '../../core/room';
import { isNativeApp } from './pwa';
import { PROTOCOL_VERSION, validateClientMsg, type ClientMsg, type GameMsg, type ServerMsg } from '../../shared/protocol';

export interface Host { readonly solo: boolean; timeScale: number; send(m: GameMsg): void; update(dt: number, running: boolean): void; close(): void }

export class LocalHost implements Host {
  readonly solo = true;
  timeScale = 1;
  readonly room: Room;
  constructor(opts: RoomOpts, private onMsg: (m: ServerMsg) => void) {
    this.room = new Room({ ...opts, solo: true });
    this.room.connect(0);
    this.room.step(0.001);
    queueMicrotask(() => this.pump());
  }
  private pump(): void { for (const m of this.room.drain(0)) this.onMsg(m); }
  send(m: GameMsg): void { const v = validateClientMsg(m); if (v) { this.room.intent(0, v as GameMsg); } }
  update(dt: number, running: boolean): void {
    if (running) { const sdt = dt * this.timeScale, n = Math.max(1, Math.ceil(sdt / 0.05)); for (let i = 0; i < n; i++) this.room.step(sdt / n); }
    this.pump();
  }
  close(): void { /* rien à libérer */ }
}

type NetStatus = 'connecting' | 'online' | 'offline';
export interface NetHandlers { onMsg(m: ServerMsg): void; onStatus(s: NetStatus): void }

/** Connexion au serveur de jeu : file d'attente hors ligne, reconnexion avec délai croissant, jeton conservé en local. */
export class Net implements Host {
  readonly solo = false;
  timeScale = 1;
  status: NetStatus = 'connecting';
  private ws: WebSocket | null = null;
  private retry = 0;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pingT: ReturnType<typeof setInterval> | null = null;
  private lastRx = 0;
  constructor(private url: string, private name: string, private h: NetHandlers) { this.open(); }
  /** adresse du serveur multijoueur : ?server= dans le lien, sinon celle choisie dans l'application, sinon VITE_SERVER_URL, sinon le site lui-même */
  static serverUrl(): string {
    const q = new URLSearchParams(location.search).get('server');
    const env = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL;
    if (q && /^wss?:\/\//.test(q)) return q;
    let saved = ''; try { saved = localStorage.getItem('lr_server') || ''; } catch { /* stockage bloqué */ }
    if (saved) return saved;
    if (env) return env;
    if (isNativeApp()) return '';            // l'application Android n'a pas de « site » derrière elle : il faut une adresse
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  }
  /** « lune-rouge.onrender.com », « https://… » ou « wss://…/ws » → adresse WebSocket complète ('' si illisible) */
  static normalizeServer(input: string): string {
    let s = input.trim(); if (!s) return '';
    if (!/^[a-z]+:\/\//i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s.replace(/^http(s?):/i, 'ws$1:'));
      if (!/^wss?:$/.test(u.protocol) || !u.hostname) return '';
      if (u.pathname === '/' || u.pathname === '') u.pathname = '/ws';
      u.hash = ''; return u.toString();
    } catch { return ''; }
  }
  /** retient l'adresse choisie dans l'application ('' = revenir à l'adresse par défaut) ; renvoie l'adresse retenue */
  static setServer(input: string): string {
    const url = Net.normalizeServer(input);
    try { if (url) localStorage.setItem('lr_server', url); else localStorage.removeItem('lr_server'); } catch { /* stockage bloqué */ }
    return url;
  }
  /** lien d'invitation vers un salon : la page web du serveur depuis l'application, la page courante dans un navigateur */
  static inviteLink(code: string): string {
    if (isNativeApp()) {
      const ws = Net.serverUrl();
      try { const u = new URL(ws.replace(/^ws(s?):/, 'http$1:')); return u.origin + '/?salon=' + code; } catch { return code; }
    }
    const srv = new URLSearchParams(location.search).get('server');
    return location.origin + location.pathname + '?salon=' + code + (srv ? '&server=' + encodeURIComponent(srv) : '');
  }
  static token(): string { try { return localStorage.getItem('lr_token') || ''; } catch { return ''; } }
  private open(): void {
    if (this.closed) return;
    this.setStatus('connecting');
    let ws: WebSocket;
    try { ws = new WebSocket(this.url); } catch { this.schedule(); return; }
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; this.lastRx = Date.now(); this.raw({ t: 'hello', v: PROTOCOL_VERSION, name: this.name, token: Net.token() || undefined }); };
    ws.onmessage = (ev) => {
      this.lastRx = Date.now();
      let m: ServerMsg; try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.t === 'welcome') { try { localStorage.setItem('lr_token', m.token); } catch { /* stockage indisponible */ } this.setStatus('online'); }
      this.h.onMsg(m);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.setStatus('offline'); this.schedule(); } };
    ws.onerror = () => { try { ws.close(); } catch { /* déjà fermée */ } };
    if (!this.pingT) this.pingT = setInterval(() => {
      if (this.ws && this.ws.readyState === 1) { this.raw({ t: 'ping', n: Date.now() }); if (Date.now() - this.lastRx > 15000) { try { this.ws.close(); } catch { /* */ } } }
    }, 5000);
  }
  private schedule(): void {
    if (this.closed || this.timer) return;
    const d = Math.min(8000, 500 * Math.pow(1.7, this.retry++));
    this.timer = setTimeout(() => { this.timer = null; this.open(); }, d);
  }
  /** à appeler quand l'onglet redevient visible : relance tout de suite une connexion tombée */
  wake(): void { if (!this.ws && !this.closed) { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.retry = 0; this.open(); } }
  private setStatus(s: NetStatus): void { if (s !== this.status) { this.status = s; this.h.onStatus(s); } }
  raw(m: ClientMsg): void { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(m: GameMsg): void { this.raw(m); }
  update(): void { /* le serveur fait avancer la partie */ }
  close(): void { this.closed = true; if (this.timer) clearTimeout(this.timer); if (this.pingT) clearInterval(this.pingT); if (this.ws) { try { this.ws.close(); } catch { /* */ } } this.ws = null; }
}
