/* eslint-disable @typescript-eslint/no-explicit-any */
// Une partie = une Room. Elle fait autorité : moteur de règles + simulation des zones occupées + validation des intentions.
// Chaque joueur humain a sa propre file de messages (sa « vue ») : rien de caché n'y entre jamais.
import { D, Effects, Inv, Pow, Rules as R, makeCfg, terrainOf } from './index';
import type { CfgInput, Game, GameEvent, Player } from './types';
import { ZoneSim } from './zonesim';
import { installAI } from './ai/index';
import { FLAG, type GameEv, type GameStory, type GameMsg, type SelfState, type ServerMsg, type ZoneInfo } from '../shared/protocol';

export interface RoomOpts {
  seed?: number; cfg?: CfgInput | null;
  humans: { name: string }[];
  /** nombre total de joueurs (les places libres sont tenues par des bots) */
  n?: number;
  /** solo : rôle imposé au joueur 0 */
  role?: string; solo?: boolean;
  /** secondes d'absence avant qu'un bot ne reprenne le personnage */
  takeoverDelay?: number;
}
interface Gather { k: string; i: number; t: number; dur: number; x: number; z: number }
interface Client {
  pid: number; connected: boolean; bot: boolean; awayT: number; out: ServerMsg[];
  viewZone: number; spec: number; lastLog: number; snapT: number; slowT: number;
  stam: number; atkCd: number; hitAt: number; hitYaw: number; dodgeCd: number; rollT: number; eatCd: number;
  gather: Gather | null; revertT: number; revertWant: boolean; arrive: number; shield: number; borderCd: number;
  yaw: number; flags: number; mvClock: number; credit: number; still: number; wearAcc: number;
  invKey: string; knowKey: string; councilKey: string; hazT: number; sentOver: boolean; swingT: number; eatT: number;
}
export interface RoomSummary {
  seed: number; n: number; humans: number; winner: string; reason: string; days: number; duration: number; cfg: any;
  players: { name: string; human: boolean; role: string; camp: string; alive: boolean; deathDay: number; deathCause: string; killerRole: string }[];
  votes: { day: number; result: string; counts: Record<string, number> }[];
  stats: { kills: number; executed: number };
}

const BASE_SPEED = 4.3, SPRINT = 1.55, MAX_STAM = 100;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export class Room {
  readonly G: Game;
  readonly sims = new Map<number, ZoneSim>();
  readonly clients = new Map<number, Client>();
  readonly solo: boolean;
  clock = 0;
  private takeoverDelay: number;
  private deaths: Record<number, { day: number; cause: string; by: string }> = {};
  private voteLog: RoomSummary['votes'] = [];
  private story: GameStory = { deaths: [], councils: [] };
  private lastPhase: string;
  private publicDead = new Set<number>();

  constructor(opts: RoomOpts) {
    const cfg = makeCfg(opts.cfg || null);
    const n = Math.max(4, Math.min(cfg.maxPlayers, opts.n ?? opts.humans.length));
    this.solo = !!opts.solo;
    this.takeoverDelay = opts.takeoverDelay ?? 45;
    this.G = R.newGame({ seed: opts.seed, n, cfg, humans: opts.humans.slice(0, n), role: opts.role });
    const G = this.G;
    G.collect = true;
    installAI(G);
    G.isViewed = (zid: number): boolean => this.sims.has(zid);
    G.hooks.arrive = (p: Player, from?: number): void => { this.sims.get(p.zone)?.placeArrival(p, from); };
    this.lastPhase = G.phase;
    for (const p of G.players) if (p.human) {
      Inv.init(p); p.healMult = cfg.foodHeal; R.refresh(p, G);
      this.clients.set(p.id, { pid: p.id, connected: false, bot: false, awayT: 0, out: [], viewZone: -1, spec: -1, lastLog: 0, snapT: 0, slowT: 0,
        stam: MAX_STAM, atkCd: 0, hitAt: -1, hitYaw: 0, dodgeCd: 0, rollT: 0, eatCd: 0, gather: null, revertT: 0, revertWant: false, arrive: 0, shield: 0, borderCd: 0,
        yaw: 0, flags: 0, mvClock: 0, credit: 2, still: 0, wearAcc: 0, invKey: '', knowKey: '', councilKey: '', hazT: 0, sentOver: false, swingT: 0, eatT: 0 });
    }
    // tout le monde commence au village : on place les humains sur la terre ferme
    const sim0 = this.sim(0);
    for (const c of this.clients.values()) { const pt = sim0.spawnPoint(), p = G.players[c.pid]; p.x = pt.x; p.z = pt.z; }
  }

  // ---------- Connexions ----------
  /** (re)connecte un joueur : il reçoit l'état complet de sa vue */
  connect(pid: number): boolean {
    const c = this.clients.get(pid), G = this.G; if (!c) return false;
    const p = G.players[pid];
    c.connected = true; c.awayT = 0; c.out = [];
    if (c.bot) { R.giveBack(G, p); c.bot = false; Inv.refresh(p); }
    const zones: ZoneInfo[] = G.world.zones.map((z) => ({ id: z.id, sizeIdx: z.sizeIdx, mx: r2(z.mx), my: r2(z.my), neighbors: z.neighbors.slice(), parent: z.parent, dist: z.dist, biome: z.biome, biome2: z.biome2, phi: z.phi, name: z.name }));
    c.out.push({ t: 'init', you: pid, seed: G.seed, cfg: G.cfg, zones, players: G.players.map((q) => ({ id: q.id, name: q.name, color: q.color, hat: q.hat })), role: p.role, camp: p.camp, time: G.time, solo: this.solo });
    c.viewZone = -1; c.lastLog = Math.max(0, G.seq - 40); c.invKey = ''; c.knowKey = ''; c.councilKey = ''; c.sentOver = false;
    c.mvClock = this.clock; c.credit = 2;
    return true;
  }
  disconnect(pid: number): void { const c = this.clients.get(pid); if (c) { c.connected = false; c.awayT = 0; c.out = []; } }
  /** messages en attente pour ce joueur (vide la file) */
  drain(pid: number): ServerMsg[] { const c = this.clients.get(pid); if (!c || !c.out.length) return []; const o = c.out; c.out = []; return o; }
  isOver(): boolean { return !!this.G.over; }
  humanCount(): number { let n = 0; for (const c of this.clients.values()) if (c.connected) n++; return n; }

  private sim(zid: number): ZoneSim {
    let s = this.sims.get(zid);
    if (!s) { s = new ZoneSim({ G: this.G, emit: (z, ev) => this.emitZone(z, ev), targetable: (p) => this.targetable(p) }, zid); this.sims.set(zid, s); }
    return s;
  }
  private targetable(p: Player): boolean { const c = this.clients.get(p.id); return !!c && !c.bot && c.shield <= 0 && p.safeT <= 0; }
  private emitZone(zid: number, ev: GameEv): void { for (const c of this.clients.values()) if (c.connected && c.viewZone === zid) this.pushEv(c, ev); }
  private pushEv(c: Client, ev: GameEv): void {
    const last = c.out[c.out.length - 1];
    if (last && last.t === 'e') last.ev.push(ev); else c.out.push({ t: 'e', ev: [ev] });
  }
  private toast(c: Client, text: string, kind = '', sfx = ''): void { this.pushEv(c, { k: 'toast', text, kind, sfx }); }

  // ---------- Intentions ----------
  /** applique une intention déjà validée dans sa forme (validateClientMsg) ; toutes les règles sont vérifiées ici */
  intent(pid: number, m: GameMsg): void {
    const c = this.clients.get(pid), G = this.G;
    if (!c || c.bot || G.over) return;
    const me = G.players[pid];
    if (m.t === 'spec') { const t = G.players[m.id]; if (!me.alive && t && t.alive) c.spec = t.id; return; }
    if (m.t === 'shoot') { if (G.hunter && G.hunter.id === pid) { const t = G.players[m.id]; if (t && t.alive && t.id !== pid) R.hunterShoot(G, t.id); } return; }
    if (!me.alive) return;
    const sim = this.sims.get(me.zone);
    switch (m.t) {
      case 'mv': this.move(c, me, m.x, m.z, m.yaw, m.f); break;
      case 'atk': {
        if (c.atkCd > 0 || c.arrive > 0 || G.phase === 'council') break;
        if (G.phase === 'assembly') { this.toast(c, '⚔️ Combat interdit pendant l\'assemblée : attends l\'ouverture des portes.', 'warn', 'error'); break; }
        c.gather = null; c.revertT = 0; c.revertWant = false;
        if (c.shield > 0) { c.shield = 0; me.iframes = 0; }     // attaquer met fin à la protection d'arrivée
        c.atkCd = R.hitInterval(me); c.hitAt = this.clock + 0.12; c.hitYaw = m.yaw; c.yaw = m.yaw; c.swingT = 0.3;
        this.emitZone(me.zone, { k: 'swing', id: pid });
        break;
      }
      case 'dodge': {
        if (c.dodgeCd > 0 || c.stam < 22 || c.arrive > 0 || G.phase === 'council') break;
        c.stam -= 22; c.dodgeCd = 0.7; c.rollT = 0.42; me.iframes = Math.max(me.iframes, 0.4); c.gather = null; c.revertT = 0;
        this.emitZone(me.zone, { k: 'roll', id: pid });
        break;
      }
      case 'gather': {
        if (!sim || c.arrive > 0 || G.phase === 'council') break;
        const r = sim.gatherCheck(me, m.k, m.i, 1.6);
        if (typeof r === 'string') { this.toast(c, r, 'warn', 'error'); this.pushEv(c, { k: 'gstop' }); break; }
        c.gather = { k: m.k, i: m.i, t: 0, dur: r.dur, x: me.x, z: me.z }; c.revertT = 0;
        this.pushEv(c, { k: 'gstart', kind: m.k, i: m.i, dur: r2(r.dur) });
        break;
      }
      case 'gcancel': c.gather = null; break;
      case 'craft': {
        const rec = D.recipeById(m.id); if (!rec || !sim || me.form === 'wolf') break;
        if (rec.role && rec.role !== me.role) { this.toast(c, 'Seule l\'Herboriste connaît cette recette.', 'warn', 'error'); break; }
        if (rec.role === 'herboriste' && !Pow.canBrew(G, me)) { this.toast(c, 'Tu as déjà préparé ' + D.ROLES.herboriste.params.perDay + ' potions aujourd\'hui.', 'warn', 'error'); break; }
        const res = Inv.craft(me, rec, sim.stationNear(me));
        if (res.ok && rec.role === 'herboriste') Pow.brewed(G, me);
        if (!res.ok) { this.toast(c, res.msg, 'warn', 'error'); break; }
        if (res.place) { Inv.pay(me, res.cost); sim.place(me, res.place, c.yaw); this.toast(c, res.place === 'forge' ? 'Forge installée.' : 'Feu de camp allumé.', 'loot', 'craft'); }
        else this.toast(c, res.msg, 'loot', rec.fire ? 'cook' : rec.forge ? 'anvil' : 'craft');
        break;
      }
      case 'item': {
        const g = me.inv?.[m.i] as any; if (!g || g.id !== m.id || me.form === 'wolf') break;
        const st = sim ? sim.stationNear(me) : { forge: false, fire: false };
        if (m.a === 'equip') { if (g.max !== undefined) { Inv.equip(me, g); this.toast(c, 'Équipé : ' + D.ITEMS[g.id].name.toLowerCase(), 'loot', 'equip'); } }
        else if (m.a === 'repair') { if (g.max !== undefined) { const r = Inv.repair(me, g, st); this.toast(c, r.msg, r.ok ? 'loot' : 'warn', r.ok ? 'anvil' : 'error'); } }
        else if (m.a === 'upgrade') { if (g.max !== undefined) { const r = Inv.upgrade(me, g, st); this.toast(c, r.msg, r.ok ? 'loot' : 'warn', r.ok ? 'anvil' : 'error'); } }
        else if (m.a === 'drop') { if (g.max !== undefined) Inv.drop(me, g); else Inv.remove(me, g.id, 1); this.pushEv(c, { k: 'sfx', s: 'close' }); }
        else if (m.a === 'eat' && D.ITEMS[g.id].kind === 'potion') { if (Inv.remove(me, g.id, 1)) { Pow.drink(G, me, D.ITEMS[g.id]); this.toast(c, 'Tu bois : ' + D.ITEMS[g.id].name.toLowerCase(), 'loot', 'eat'); } }
        else if (m.a === 'eat') this.eat(c, me, g.id);
        R.refresh(me, G);
        break;
      }
      case 'unequip': if (me.form !== 'wolf') { if (Inv.unequip(me, m.slot)) this.pushEv(c, { k: 'sfx', s: 'equip' }); else this.toast(c, 'Sac plein.', 'warn', 'error'); R.refresh(me, G); } break;
      case 'eat': this.eat(c, me, null); break;
      case 'tf': this.transform(c, me); break;
      case 'travel': this.travel(c, me, m.to); break;
      case 'vote': if (R.humanVote(G, m.id, me)) this.pushEv(c, { k: 'sfx', s: 'vote' }); break;
      case 'say': {
        const r = R.humanSay(G, m.text, me);
        if (r === 'alone') this.toast(c, 'Personne ne t\'entend ici.', 'warn');
        else if (r === false && me.alive && !G.over) this.toast(c, 'Message non envoyé : attends un instant entre deux messages.', 'warn');
        break;
      }
      case 'pack': if (me.camp === 'loups' && G.phase === 'night') R.packSay(G, m.text, me); break;
      case 'inspect': {
        const r = R.inspect(G, m.id, me);
        if (r === 'loup' || r === 'village') this.toast(c, '🔮 ' + G.players[m.id].name + ' est ' + (r === 'loup' ? 'un LOUP-GAROU 🐺' : 'du village 🏡'), r === 'loup' ? 'alert' : 'loot', 'vision');
        else if (r === 'trouble') this.toast(c, '🔮 Ta vision reste trouble cette nuit.', 'warn', 'vision');
        break;
      }
      case 'power': {
        if (me.role === 'voyante') { this.intent(c.pid, { t: 'inspect', id: m.id }); break; }
        const err = Pow.use(G, me, m.id);
        if (err) this.toast(c, err, 'warn', 'error'); else this.pushEv(c, { k: 'sfx', s: 'vision' });
        break;
      }
    }
  }
  private eat(c: Client, me: Player, id: string | null): void {
    if (c.eatCd > 0 || me.form === 'wolf') return;
    const fid = id || Inv.bestFood(me);
    if (!fid || !D.ITEMS[fid] || D.ITEMS[fid].kind !== 'food') { this.toast(c, 'Rien à manger.', 'warn', 'error'); return; }
    const it = Inv.eat(me, fid);
    if (!it) { this.toast(c, 'Tu es en pleine forme.', 'warn', 'error'); return; }
    c.eatCd = 0.8; c.eatT = 0.5; this.toast(c, 'Miam : ' + it.name.toLowerCase(), 'loot', 'eat');
  }
  private transform(c: Client, me: Player): void {
    const G = this.G;
    if (me.camp !== 'loups' || c.arrive > 0) return;
    if (me.form === 'wolf') {
      if (c.revertT > 0) return;
      if (c.revertWant) { c.revertWant = false; this.toast(c, 'Retour en humain annulé.'); return; }
      if (me.hurtT > 1) { c.revertWant = true; this.toast(c, '⏳ Tu viens d\'être frappé : mets-toi à l\'abri, le retour en humain se lancera dès que possible.', 'warn'); return; }
      c.revertT = 3; c.gather = null; this.toast(c, 'Reste immobile 3 secondes pour redevenir humain…');
      return;
    }
    if (G.phase !== 'night') { this.toast(c, 'Tu ne peux te transformer que la nuit.', 'warn', 'error'); return; }
    c.gather = null;
    if (R.transform(G, me)) { R.refresh(me, G); c.stam = R.statsOf(me).endu * R.mods(G, me).endu; }
  }
  private travel(c: Client, me: Player, to: number): void {
    const G = this.G, z = G.world.zones[me.zone];
    if (G.phase === 'assembly') { this.toast(c, 'Les portes du village sont fermées pendant l\'assemblée.', 'warn', 'error'); return; }
    if (G.phase === 'council' || c.arrive > 0 || !z.neighbors.includes(to)) return;
    // on ne passe dans une zone voisine qu'au bout du chemin qui y mène (marge large pour le décalage réseau)
    if (terrainOf(G.world, z).exitAt(me.x, me.z, 26, 9) !== to) { this.toast(c, 'Suis le chemin jusqu\'à sa pancarte pour changer de zone.', 'warn'); return; }
    if (G.world.zones[to].brume && !z.brume) { this.toast(c, 'La Brume a englouti cette zone : ce chemin est fermé.', 'warn'); return; }
    const from = me.zone;
    G.fights = G.fights.filter((f) => !(f.wolf === me.id && f.manual));
    me.zone = to; c.gather = null; c.revertT = 0;
    // on arrive au bout du chemin qui revient vers la zone quittée
    const ns = this.sim(to), pt = ns.pathPoint(from);
    // on peut bouger tout de suite ; attaque, esquive et récolte attendent 0,5 s ; protégé 3 s tant qu'on n'attaque pas
    me.x = pt.x; me.z = pt.z; c.arrive = 0.5; c.shield = 3; me.iframes = Math.max(me.iframes, 3); c.borderCd = 4; c.credit = 2; c.mvClock = this.clock;
  }
  /** déplacement annoncé par le client : on borne la vitesse et le rayon de la zone (jamais la hauteur) */
  private move(c: Client, me: Player, x: number, z: number, yaw: number, f: number): void {
    const G = this.G, sim = this.sims.get(me.zone);
    c.yaw = yaw; c.flags = f & 7;
    if (!sim || G.phase === 'council') { if (Math.hypot(x - me.x, z - me.z) > 3) c.out.push({ t: 'fix', x: r2(me.x), z: r2(me.z) }); return; }
    // crédit de distance : il se remplit avec le temps écoulé, à la vitesse maximale autorisée
    const dtm = Math.min(1, this.clock - c.mvClock); c.mvClock = this.clock;
    const st = R.statsOf(me), walk = BASE_SPEED * (1 + st.spd) * R.speedMult(G, me);
    const vmax = c.rollT > 0 ? 12 : c.stam > 1 ? walk * SPRINT : walk;
    c.credit = Math.min(vmax * 0.6 + 1.5, c.credit + vmax * dtm * 1.15);
    let dx = x - me.x, dz = z - me.z; const d = Math.hypot(dx, dz);
    let fixed = false;
    if (d > c.credit) { const k = c.credit / (d || 1); dx *= k; dz *= k; fixed = d - c.credit > 1.5; }
    const moved = Math.min(d, c.credit); c.credit -= moved;
    let nx = me.x + dx, nz = me.z + dz;
    const rb = sim.radiusToward(nx, nz), rr = Math.hypot(nx, nz);
    if (rr > rb + 1) { nx *= rb / rr; nz *= rb / rr; fixed = true; }
    // endurance estimée côté serveur : au-delà de la vitesse de marche, elle se vide
    if (dtm > 0 && moved / dtm > walk * 1.12 && c.rollT <= 0) c.stam = Math.max(0, c.stam - D.SPRINT_DRAIN * dtm);
    if (moved > 0.02) { c.still = 0; if (c.gather && Math.hypot(nx - c.gather.x, nz - c.gather.z) > 0.9) { c.gather = null; this.pushEv(c, { k: 'gstop' }); } }
    me.x = nx; me.z = nz;
    if (fixed) c.out.push({ t: 'fix', x: r2(nx), z: r2(nz) });
  }

  // ---------- Boucle ----------
  step(dt: number): void {
    const G = this.G;
    this.clock += dt;
    if (!G.over) R.step(G, dt);
    // zones simulées en détail : celles où se trouve (ou regarde) un humain
    const need = new Set<number>();
    for (const c of this.clients.values()) {
      const p = G.players[c.pid];
      if (c.bot) continue;
      if (p.alive) need.add(p.zone);
      else if (c.connected) { const t = G.players[c.spec]; if (t && t.alive && t.transit <= 0) need.add(t.zone); else if (c.viewZone >= 0) need.add(c.viewZone); }
    }
    for (const z of need) this.sim(z);
    for (const [zid, s] of this.sims) { if (need.has(zid)) s.idleT = 0; else { s.idleT += dt; if (s.idleT > 8) this.sims.delete(zid); } }
    if (!G.over) for (const s of this.sims.values()) s.step(dt);
    for (const c of this.clients.values()) if (!c.bot) this.stepHuman(c, dt);
    this.routeEvents();
    if (G.phase !== this.lastPhase) { this.lastPhase = G.phase; for (const p of G.players) if (!p.alive) this.publicDead.add(p.id); }
    for (const c of this.clients.values()) {
      if (c.connected) this.flush(c, dt);
      else if (!c.bot && !G.over) { c.awayT += dt; if (c.awayT > this.takeoverDelay) { c.bot = true; c.gather = null; R.takeOver(G, G.players[c.pid]); } }
    }
  }
  private stepHuman(c: Client, dt: number): void {
    const G = this.G, me = G.players[c.pid];
    if (!me.alive || G.over) return;
    const sim = this.sims.get(me.zone); if (!sim) return;
    const mods = R.mods(G, me), st = R.statsOf(me), maxStam = st.endu * mods.endu;   // st.endu vaut déjà 100 + les bonus d'armure
    for (const k of ['atkCd', 'dodgeCd', 'rollT', 'eatCd', 'arrive', 'shield', 'borderCd', 'swingT', 'eatT'] as const) if (c[k] > 0) c[k] -= dt;
    c.still += dt;
    if (G.phase === 'council') { c.gather = null; c.hitAt = -1; return; }
    if (me.regenT && me.regenT > 0) me.regenT -= dt;
    if (me.hurtT <= 0 && me.hp < me.maxHp) me.hp = Math.min(me.maxHp, me.hp + (0.5 + (me.regenT && me.regenT > 0 ? 1.8 : 0)) * mods.natRegen * dt);
    c.stam = Math.min(maxStam, c.stam + 16 * mods.stamRegen * (maxStam / MAX_STAM) * dt * (c.still > 0.15 || !(c.flags & 1) ? 1 : 0.25));
    // coup en cours
    if (c.hitAt >= 0 && this.clock >= c.hitAt) { c.hitAt = -1; const n = sim.playerHit(me, c.hitYaw, 0.9); this.pushEv(c, { k: 'hitres', n }); }
    // récolte
    if (c.gather) {
      c.gather.t += dt;
      if (c.gather.t >= c.gather.dur - 0.05) {
        const g = c.gather; c.gather = null;
        const chk = sim.gatherCheck(me, g.k, g.i, 2);
        if (typeof chk !== 'string') { const got = sim.gatherDone(me, g.k, g.i); this.pushEv(c, { k: 'gdone', kind: g.k, i: g.i, got }); }
        else this.pushEv(c, { k: 'gstop' });
      }
    }
    // retour en humain : en attente tant qu'on vient d'être frappé, puis 3 s immobile
    if (c.revertWant) {
      if (me.form !== 'wolf') c.revertWant = false;
      else if (me.hurtT <= 1 && c.still > 0.3) { c.revertWant = false; c.revertT = 3; c.gather = null; this.toast(c, 'Reste immobile 3 secondes pour redevenir humain…'); }
    }
    if (c.revertT > 0) {
      if (c.still < 0.25 || me.form !== 'wolf' || me.hurtT > 1) { c.revertT = 0; if (me.form === 'wolf') { c.revertWant = true; this.toast(c, 'Transformation interrompue : elle reprendra dès que tu seras immobile et à l\'abri.', 'warn'); } }
      else { c.revertT -= dt; if (c.revertT <= 0) { R.revert(G, me); R.refresh(me, G); c.stam = Math.min(c.stam, R.statsOf(me).endu); this.toast(c, 'Tu as repris forme humaine.', 'loot'); } }
    }
    // dangers du terrain
    c.hazT += dt;
    if (c.hazT >= 0.5 && c.arrive <= 0) {
      c.hazT = 0;
      if (sim.T.inLava(me.x, me.z)) R.damage(G, null, me, 4.5 * (1 - st.fire), 'env');
      else if (sim.T.heat(me.x, me.z) && st.fire < 1) R.damage(G, null, me, 0.8 * (1 - st.fire), 'env');
      if (sim.zone.brume) R.damage(G, null, me, 1.2, 'env');
    }
  }
  private routeEvents(): void {
    const G = this.G, evs: GameEvent[] = G.events; if (!evs.length) return;
    G.events = [];
    for (const e of evs) {
      if (e.t === 'death') {
        const v = G.players[e.id!];
        this.deaths[v.id] = { day: G.dayNum, cause: e.cause, by: e.by >= 0 && G.players[e.by] ? G.players[e.by].role : '' };
        this.story.deaths.push({ id: v.id, day: G.dayNum, ph: G.phase, cause: String(e.cause || ''), by: e.by >= 0 && G.players[e.by] ? e.by : -1 });
        const s = this.sims.get(e.zone!); if (s && e.cause !== 'vote') s.addTomb(v, e.x, e.z);
        if (e.cause === 'vote' || e.cause === 'hunter') this.publicDead.add(v.id);
        const vc = this.clients.get(v.id); if (vc) { vc.gather = null; vc.spec = -1; }
      } else if (e.t === 'hurt') {
        // recul : un coup au corps à corps repousse un peu la victime (pur ressenti, pas de dégâts en plus)
        const v = G.players[e.id!], a = e.from >= 0 ? G.players[e.from] : null;
        if (v && a && v.alive && a.zone === v.zone) {
          const dx = v.x - a.x, dz = v.z - a.z, d = Math.hypot(dx, dz);
          if (d > 0.05 && d < 4) {
            const k = Math.min(0.9, 0.35 + e.amt * 0.05) / d;
            const vcl = this.clients.get(v.id);
            if (vcl && !vcl.bot) { e.kbx = r2(dx * k); e.kbz = r2(dz * k); } else { const s = this.sims.get(v.zone); if (s) s.knock(v, dx * k, dz * k); }
          }
        }
        const vc = this.clients.get(e.id!);
        if (vc && !vc.bot) { vc.gather = null; vc.wearAcc += e.amt; if (vc.wearAcc >= 6) { vc.wearAcc = 0; const v = G.players[e.id!]; (v.equip || []).forEach((g) => { if (g) Inv.wear(g, 1); }); Inv.refresh(v); R.refresh(v, G); } }
      } else if (e.t === 'councilResult') {
        const c0 = G.council;
        if (c0) this.story.councils.push({ day: G.dayNum, result: e.id !== undefined && e.id >= 0 ? e.id : -1, votes: Object.keys(c0.votes).map((k) => [+k, c0.votes[+k]] as [number, number]), bonus: c0.bonus ? { ...c0.bonus } : null });
        if (c0) { const counts: Record<string, number> = {}; for (const k in (c0.counts || {})) counts[G.players[+k].name] = c0.counts![+k]; if (c0.none) counts['personne'] = c0.none; this.voteLog.push({ day: G.dayNum, result: e.id !== undefined && e.id >= 0 && G.players[e.id] ? G.players[e.id].name : 'personne', counts }); }
      }
      const out: GameEv = { ...e, k: e.t } as GameEv; delete (out as any).t; delete (out as any).to;
      for (const c of this.clients.values()) {
        if (!c.connected) continue;
        const mine = e.to === c.pid || (e.t === 'death' && e.id === c.pid);
        if (e.zone !== undefined ? (c.viewZone === e.zone || mine) : (e.to === undefined || mine)) this.pushEv(c, mine && e.t === 'hurt' ? { ...out, me: 1 } : out);
      }
    }
  }
  /** envoie à un client connecté ce qui a changé dans SA vue */
  private flush(c: Client, dt: number): void {
    const G = this.G, me = G.players[c.pid];
    // zone regardée (la sienne, ou celle du joueur suivi une fois mort)
    let vz = me.zone;
    if (!me.alive) { let t = G.players[c.spec]; if (!t || !t.alive) { t = G.players.find((q) => q.alive) as Player; c.spec = t ? t.id : -1; } if (t && t.transit <= 0) vz = t.zone; else if (c.viewZone >= 0) vz = c.viewZone; }
    if (vz !== c.viewZone) {
      const s = this.sim(vz); c.viewZone = vz;
      c.out.push({ t: 'zone', id: vz, content: s.snapshotContent(), brume: G.world.zones.filter((z) => z.brume).map((z) => z.id), x: r2(me.x), z: r2(me.z), spawn: me.alive });
    }
    // journal : filtré par destinataire, canal de la meute et zone d'écoute
    if (G.seq > c.lastLog) {
      const l = G.log.filter((e) => e.id > c.lastLog && (e.to === undefined || e.to === c.pid) && (e.kind !== 'meute' || me.camp === 'loups') && (e.zone < 0 || e.zone === vz))
        .map((e) => ({ id: e.id, t: r2(e.t), from: e.from, text: e.text, kind: e.kind, zone: e.zone }));
      c.lastLog = G.seq; if (l.length) c.out.push({ t: 'log', l });
    }
    c.slowT -= dt;
    if (c.slowT <= 0) {
      c.slowT = 0.25;
      const ik = JSON.stringify([me.inv, me.equip, me.weapon]);
      if (ik !== c.invKey) { c.invKey = ik; c.out.push({ t: 'inv', inv: me.inv || [], equip: me.equip || [null, null, null, null], weapon: me.weapon }); }
      const dead = G.over ? G.players.filter((q) => !q.alive).map((q) => q.id) : [...this.publicDead];
      // un mort vu de ses yeux est connu tout de suite
      const kk = JSON.stringify([me.knows, me.sawWolf, dead]);
      if (kk !== c.knowKey) { c.knowKey = kk; c.out.push({ t: 'know', knows: me.knows, saw: me.sawWolf, dead }); }
      const co = G.council, ck = co ? JSON.stringify([co.votes, co.resolved, co.result, co.bonus]) : '';
      if (ck !== c.councilKey) { c.councilKey = ck; c.out.push({ t: 'council', c: co ? { votes: co.votes, resolved: co.resolved, result: co.result, counts: co.counts, none: co.none, bonus: co.bonus, nv: G.players.filter((q) => q.noVote).map((q) => q.id) } : null }); }
    }
    c.snapT -= dt;
    if (c.snapT <= 0) {
      c.snapT = 0.1;
      const s = this.sims.get(vz), pl: number[][] = s ? s.botRows() : [];
      for (const o of this.clients.values()) {
        if (o.pid === c.pid || o.bot) continue;
        const q = G.players[o.pid]; if (!q.alive || q.zone !== vz) continue;
        const fl = ((o.flags & 1) && o.still < 0.3 ? FLAG.SPRINT : 0) | (o.still < 0.25 ? FLAG.MOVE : 0) | ((o.flags & 2) ? FLAG.SWIM : 0) | (o.rollT > 0 ? FLAG.ROLL : 0) | (o.swingT > 0 ? FLAG.SWING : 0) | (o.eatT > 0 ? FLAG.EAT : 0)
          | (o.gather ? (o.gather.k === 'tree' ? FLAG.GATHER_TREE : o.gather.k === 'ore' ? FLAG.GATHER_ORE : FLAG.GATHER_LOW) : 0);
        pl.push(ZoneSim.row(q, q.x, q.z, o.yaw, fl));
      }
      const self: SelfState = { hp: r2(me.hp), mhp: r2(me.maxHp), ht: r2(Math.max(0, me.hurtT)), rg: me.regenT && me.regenT > 0 ? 1 : 0, fm: me.form === 'wolf' ? 1 : 0, fx: Effects.serialize(me, G.phase),
        al: me.alive ? 1 : 0, ar: r2(Math.max(0, c.arrive)), rv: c.revertT > 0 ? r2(1 - c.revertT / 3) : 0, rw: c.revertWant ? (me.hurtT > 1 ? 'hurt' : 'move') : '', insp: me.inspected ? 1 : 0, z: me.zone, vz, safe: me.safeT > 0 || G.phase === 'council' ? 1 : 0,
        ro: me.role, pw: Pow.info(G, me) };
      if (me.track && G.phase === 'night') self.tq = [me.track.id, me.track.zone];
      const snap: ServerMsg = { t: 's', ph: G.phase, pt: r2(G.phaseT), d: G.dayNum, tm: r2(G.time), me: self, pl, an: s ? s.animalRows() : [], hu: G.hunter ? G.hunter.id : -1, ht: G.hunter ? r2(G.hunter.t) : undefined };
      if (G.brumeNext && G.brumeNext.length) snap.bn = G.brumeNext;
      c.out.push(snap);
    }
    if (G.over && !c.sentOver) {
      c.sentOver = true;
      c.out.push({ t: 'over', winner: G.over.winner, reason: G.over.reason, roles: G.players.map((q) => q.role), stats: G.stats, day: G.dayNum, story: this.story });
    }
  }

  /** résumé de la partie pour l'historique (aucune donnée personnelle : pseudos de jeu uniquement) */
  summary(): RoomSummary {
    const G = this.G;
    return {
      seed: G.seed, n: G.n, humans: this.clients.size, winner: G.over ? G.over.winner : '', reason: G.over ? G.over.reason : '', days: G.dayNum, duration: Math.round(G.time), cfg: G.cfg,
      players: G.players.map((p) => ({ name: p.name, human: this.clients.has(p.id), role: p.role, camp: p.camp, alive: p.alive, deathDay: this.deaths[p.id]?.day ?? 0, deathCause: this.deaths[p.id]?.cause ?? '', killerRole: this.deaths[p.id]?.by ?? '' })),
      votes: this.voteLog, stats: G.stats
    };
  }
}
