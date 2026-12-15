/* eslint-disable @typescript-eslint/no-explicit-any */
// Simulation détaillée d'une zone : collisions, bots visibles, faune, récolte, réapparitions.
// Sans DOM ni rendu : tourne à l'identique sur le serveur et, en solo, dans le navigateur.
import { D, Inv, Rules as R, ensureContent, rollLoot, terrainOf } from './index';
import type { Game, Player, Terrain, Zone } from './types';
import { AFLAG, FLAG, type GameEv } from '../shared/protocol';
import { stream } from './ai/streams';
import { SALT } from './ai/rng';

export interface AnimalEnt {
  i: number; obj: any; def: any; kind: string; x: number; z: number; yaw: number; state: 'idle' | 'walk' | 'chase'; t: number; tx: number; tz: number;
  atk: number; flee: number; fleeFrom: number; prov: number; provBy: number; stam: number; tired: boolean; pounceCd: number; wind: number; leap: number;
  lvx: number; lvz: number; leapHit: boolean; moving: boolean; atkFlash: number;
}
export interface BotEnt { p: Player; x: number; z: number; yaw: number; tx: number; tz: number; wait: number; gatherT: number; gk: string; moving: boolean; sprint: boolean; swing: boolean; moved: number }
export interface SimHost {
  G: Game;
  emit(zone: number, ev: GameEv): void;
  /** un humain que la faune et les bots peuvent cibler (vivant, arrivé, pas en train de choisir sa destination) */
  targetable(p: Player): boolean;
}
interface MoveOpt { rad?: number; edge?: number; water?: boolean; lava?: boolean }
type Mover = { x: number; z: number; yaw?: number };

const angDiff = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const r2 = (v: number): number => Math.round(v * 100) / 100;
let STRUCT_ID = 1;

export class ZoneSim {
  readonly zone: Zone;
  readonly T: Terrain;
  readonly C: any;
  animals: AnimalEnt[] = [];
  bots = new Map<number, BotEnt>();
  idleT = 0;
  private grid: Record<string, { o: any; x: number; z: number; r: number }[]> = {};
  private acc = 0;
  private G: Game;

  constructor(private host: SimHost, zid: number) {
    this.G = host.G;
    this.zone = this.G.world.zones[zid];
    this.T = terrainOf(this.G.world, this.zone);
    this.C = ensureContent(this.G.world, this.zone);
    this.C.structs.forEach((s: any) => { if (!s.id) s.id = STRUCT_ID++; });
    this.C.tombs.forEach((t: any) => { if (!t.id) t.id = STRUCT_ID++; });
    this.buildGrid();
    this.respawns(true);
    this.C.animals.forEach((a: any, i: number) => { if (!a.dead) this.spawnAnimal(a, i); });
    this.syncBots();
  }

  // ---------- Collisions ----------
  private buildGrid(): void {
    this.grid = {};
    const C = this.C;
    C.trees.forEach((t: any) => this.addGrid(t, 0.42 * t.s));
    C.ores.forEach((o: any) => this.addGrid(o, 0.95 * o.s));
    C.huts.forEach((h: any) => this.addGrid(h, 2.3 * h.s));
    C.structs.forEach((s: any) => this.addGrid(s, 0.95));
    C.chests.forEach((c: any) => this.addGrid(c, 0.85));
  }
  private addGrid(o: any, r: number): void { const k = Math.floor(o.x / 8) + ',' + Math.floor(o.z / 8); (this.grid[k] = this.grid[k] || []).push({ o, x: o.x, z: o.z, r }); }
  blockedAt(x: number, z: number, rad: number): boolean {
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const l = this.grid[(cx + dx) + ',' + (cz + dz)]; if (!l) continue;
      for (const ob of l) { if (ob.o.alive === false || ob.o.depleted || ob.o.dead) continue; if (Math.hypot(x - ob.x, z - ob.z) < ob.r + rad) return true; }
    }
    return false;
  }
  private pushOut(e: Mover, rad: number): void {
    const cx = Math.floor(e.x / 8), cz = Math.floor(e.z / 8);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const l = this.grid[(cx + dx) + ',' + (cz + dz)]; if (!l) continue;
      for (const ob of l) {
        if (ob.o.alive === false || ob.o.depleted) continue;
        const ddx = e.x - ob.x, ddz = e.z - ob.z, d = Math.hypot(ddx, ddz), m = ob.r + rad;
        if (d < m && d > 0.001) { e.x += ddx / d * (m - d); e.z += ddz / d * (m - d); }
      }
    }
  }
  private tryPlace(e: Mover, nx: number, nz: number, o?: MoveOpt): boolean {
    const T = this.T, rad = o?.rad ?? 0.35, edge = o?.edge ?? 6;
    if (Math.hypot(nx, nz) > T.radiusAt(Math.atan2(nz, nx)) - edge) return false;
    const h0 = T.height(e.x, e.z), h1 = T.height(nx, nz), dist = Math.hypot(nx - e.x, nz - e.z) || 1e-4;
    const wet = h0 < -0.7 && h1 < -0.7;
    if (!wet && (h1 - h0) / dist > 1.3) return false;
    // on n'entre pas dans l'eau sans savoir nager ; mais un bot déjà dans l'eau (posé là par erreur) peut en sortir
    if (!o?.water && h1 < -0.7 && h0 >= -0.7) return false;
    if (T.inLava(nx, nz) && !o?.lava) return false;
    e.x = nx; e.z = nz; this.pushOut(e, rad);
    return true;
  }
  /** recul d'un bot touché (les collisions et le relief s'appliquent) */
  knock(p: Player, dx: number, dz: number): void {
    const e = this.bots.get(p.id); if (!e) return;
    this.moveSlide(e, dx, dz, { rad: 0.35 }); p.x = e.x; p.z = e.z;
  }
  private moveSlide(e: Mover, dx: number, dz: number, o?: MoveOpt): number {
    const ox = e.x, oz = e.z;
    if (!this.tryPlace(e, ox + dx, oz + dz, o)) { if (!this.tryPlace(e, ox + dx, oz, o)) this.tryPlace(e, ox, oz + dz, o); }
    return Math.hypot(e.x - ox, e.z - oz);
  }
  private steer(e: Mover, tx: number, tz: number, speed: number, dt: number, o?: MoveOpt): number {
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d < 0.08) return 0;
    const step = Math.min(d, speed * dt);
    e.yaw = (e.yaw || 0) + angDiff(e.yaw || 0, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
    return this.moveSlide(e, dx / d * step, dz / d * step, o);
  }
  /** point d'arrivée sur la terre ferme, près du centre (la recherche s'élargit si le centre est un lac ou un cratère) */
  spawnPoint(): { x: number; z: number } {
    const T = this.T, Rz = this.zone.R, rnd = this.zoneRng();
    for (let t = 0; t < 120; t++) {
      const a = rnd() * 6.28, r = Rz * (0.04 + rnd() * 0.2 + Math.floor(t / 15) * 0.09);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r < Rz * 0.88 && T.height(x, z) > 0.15 && !T.inLava(x, z) && !this.blockedAt(x, z, 1.2)) return { x, z };
    }
    return { x: 0, z: 0 };
  }
  /** un bot peut-il se tenir là ? (terre ferme hors de l'eau et de la lave, dans la zone, pas dans un obstacle) */
  goodSpot(x: number, z: number): boolean {
    const T = this.T;
    return Math.hypot(x, z) < T.radiusAt(Math.atan2(z, x)) - 8 && T.height(x, z) > 0.15 && !T.inLava(x, z) && !this.blockedAt(x, z, 0.5);
  }
  private edgePoint(): { x: number; z: number } {
    const rnd = this.zoneRng();
    for (let t = 0; t < 30; t++) {
      const a = rnd() * 6.28, r = this.zone.R * 0.7, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.T.land(x, z) && !this.T.inLava(x, z)) return { x, z };
    }
    return this.spawnPoint();
  }
  /** hasard des points d'arrivée de cette zone (reproductible à partir de la graine) */
  private zoneRng() { return stream(this.G, -1 - this.zone.id, SALT.zoneSpawn); }
  /** hasard des gestes d'un bot visible : son propre flux, qui le suit d'une zone à l'autre */
  private botRng(p: Player) { return stream(this.G, p.id, SALT.zoneMove); }
  /** rayon jouable dans la direction d'un point (pour valider les déplacements) */
  radiusToward(x: number, z: number): number { return this.T.radiusAt(Math.atan2(z, x)); }
  stationNear(p: Player): { forge: boolean; fire: boolean } {
    const f = { forge: false, fire: false };
    this.C.structs.forEach((s: any) => { if (Math.hypot(s.x - p.x, s.z - p.z) < 5.6) { if (s.k === 'forge') { f.forge = true; f.fire = true; } else f.fire = true; } });
    return f;
  }

  // ---------- Bots visibles ----------
  private humansHere(): Player[] { return this.G.players.filter((p) => p.human && p.alive && p.zone === this.zone.id && this.host.targetable(p)); }
  /** place un bot qui entre dans la zone */
  /** un bot qui arrive d'une zone voisine apparaît au bout du chemin qui y mène */
  placeArrival(p: Player, from?: number): void { const pt = from !== undefined && this.T.exitTo(from) ? this.pathPoint(from) : this.edgePoint(); p.x = pt.x; p.z = pt.z; }
  /** point d'arrivée au bout du chemin vers la zone `from`, un peu en retrait de la pancarte ; à défaut, un point d'apparition */
  pathPoint(from: number): { x: number; z: number } {
    const T = this.T, e = T.exitTo(from);
    if (e) {
      const c = Math.cos(e.a), s = Math.sin(e.a), rb = T.radiusAt(e.a);
      for (const back of [13, 17, 22, 28]) for (const side of [0, 1.5, -1.5]) {
        const x = c * (rb - back) - s * side, z = s * (rb - back) + c * side;
        if (T.height(x, z) > 0.15 && !T.inLava(x, z) && !this.blockedAt(x, z, 0.8)) return { x, z };
      }
    }
    return this.spawnPoint();
  }
  private syncBots(): void {
    for (const p of this.G.players) {
      if (p.human) { this.bots.delete(p.id); continue; }
      const should = p.alive && p.zone === this.zone.id && p.transit <= 0, e = this.bots.get(p.id);
      if (should && !e) {
        const rnd = this.botRng(p);
        if (!this.goodSpot(p.x, p.z)) { const pt = this.spawnPoint(); p.x = pt.x; p.z = pt.z; }
        this.bots.set(p.id, { p, x: p.x, z: p.z, yaw: rnd() * 6.28, tx: p.x, tz: p.z, wait: rnd() * 3, gatherT: 0, gk: 'low', moving: false, sprint: false, swing: false, moved: 0 });
      } else if (!should && e) this.bots.delete(p.id);
    }
  }
  private wander(e: BotEnt, dt: number, spd: number): void {
    e.moved = 0;
    const rnd = this.botRng(e.p);
    if (e.gatherT > 0) { e.gatherT -= dt; return; }
    // l'IA (core/ai/survive) dit ce que fait le bot : on le montre au filon, à l'arbre, au sol ou à la forge
    const tk = this.G.hooks.aiZoneTask ? this.G.hooks.aiZoneTask(e.p.id) : null;
    if (tk && this.taskWalk(e, tk, dt, spd)) return;
    e.wait -= dt;
    const d = Math.hypot(e.tx - e.x, e.tz - e.z);
    if (e.wait > 0 || d < 0.5) {
      if (e.wait <= 0) {
        e.wait = 2 + rnd() * 5;
        if (rnd() < 0.4) { e.gatherT = 2.5 + rnd() * 2; e.gk = rnd() < 0.35 ? 'tree' : rnd() < 0.3 ? 'ore' : 'low'; }
        const a = rnd() * 6.28, r = Math.sqrt(rnd()) * this.zone.R * 0.7;
        e.tx = Math.cos(a) * r; e.tz = Math.sin(a) * r;
      }
      return;
    }
    e.moved = this.steer(e, e.tx, e.tz, 3.2 * (spd / 0.6), dt, { rad: 0.35 });
    if (e.moved === 0) { e.wait = 0.3; e.tx = e.x + (rnd() - 0.5) * 20; e.tz = e.z + (rnd() - 0.5) * 20; }
  }
  /** cible concrète d'une tâche de l'IA (la plus proche), puis animation de récolte une fois sur place */
  private taskWalk(e: BotEnt, tk: { k: string; mat?: string }, dt: number, spd: number): boolean {
    const C = this.C;
    let list: any[];
    if (tk.k === 'ore') list = C.ores.filter((o: any) => o.ore === tk.mat && !o.depleted);
    else if (tk.k === 'tree') list = C.trees.filter((o: any) => o.alive);
    else if (tk.k === 'low') list = C.pickups.filter((o: any) => o.alive);
    else list = C.structs.filter((o: any) => o.k === 'forge');
    let best: any = null, bd = Infinity;
    for (const o of list) { const d = Math.hypot(o.x - e.x, o.z - e.z); if (d < bd) { bd = d; best = o; } }
    if (!best) return false;
    if (bd > 2.4) {
      e.moved = this.steer(e, best.x, best.z, 3.2 * (spd / 0.6), dt, { rad: 0.35 });
      if (e.moved === 0) return false;     // bloqué : on retombe sur la flânerie
      return true;
    }
    e.yaw += angDiff(e.yaw, Math.atan2(best.x - e.x, best.z - e.z)) * Math.min(1, dt * 8);
    if (tk.k !== 'forge') { e.gatherT = 0.6; e.gk = tk.k === 'tree' ? 'tree' : tk.k === 'ore' ? 'ore' : 'low'; }
    return true;
  }
  private updateBots(dt: number): void {
    this.syncBots();
    const G = this.G, zid = this.zone.id, night = G.phase === 'night';
    const face = (e: BotEnt, o: Player): void => { e.yaw += angDiff(e.yaw, Math.atan2(o.x - e.x, o.z - e.z)) * Math.min(1, dt * 10); };
    for (const e of this.bots.values()) {
      const p = e.p; let moved = 0, speed = 0;
      if (!p.alive) continue;
      if (G.phase === 'council') { e.moving = false; e.swing = false; continue; }
      const wolf = p.form === 'wolf', st = R.statsOf(p);
      const hs = 4.3 * (1 + st.spd) * (wolf ? 1 : R.speedMult(G, p)), ws = 4.3 * (1 + st.spd) * 1.25 * R.speedMult(G, p);
      let fA: any = null;
      for (const f of G.fights) if (f.wolf === p.id && !f.manual) { fA = f; break; }
      const fl = p.ai.fleeT > 0 && p.ai.fleeFrom >= 0 ? G.players[p.ai.fleeFrom] : null;
      const as = p.assist >= 0 ? G.players[p.assist] : null;
      const helpP = p.ai.helpT > 0 ? G.players[p.ai.helpId] : null;
      if (fA || (night && p.camp === 'loups')) {
        const goal = fA ? G.players[fA.target] : G.players[p.ai.target];
        if (goal && goal.alive && goal.zone === zid && goal.transit <= 0 && (fA || wolf || (p.ai.stalk >= 0 && Math.hypot(goal.x - p.x, goal.z - p.z) > 8))) {
          const dd = Math.hypot(goal.x - e.x, goal.z - e.z);
          if (dd > 1.6) { speed = wolf ? ws : hs * (fA ? 1.2 : 0.8); moved = this.steer(e, goal.x, goal.z, speed, dt, { rad: 0.4 }); } else face(e, goal);
        } else if (p.ai.rest > 0 || !wolf) { this.wander(e, dt, 0.6); moved = e.moved; }
      } else if (wolf) {
        // loup affaibli de jour : il fuit les villageois
        let nx = 0, nz = 0, nb = 0;
        for (const o of G.players) if (o.alive && o.camp !== 'loups' && o.zone === zid && o.transit <= 0) { const d3 = Math.hypot(o.x - e.x, o.z - e.z); if (d3 < 30) { nx += (e.x - o.x) / (d3 + 0.5); nz += (e.z - o.z) / (d3 + 0.5); nb++; } }
        if (nb) { speed = hs * 1.15; moved = this.steer(e, e.x + nx * 20, e.z + nz * 20, speed, dt, { rad: 0.4 }); }
      } else if (fl && fl.alive && fl.zone === zid) {
        speed = hs * 1.25; moved = this.steer(e, e.x + (e.x - fl.x), e.z + (e.z - fl.z), speed, dt, { rad: 0.35 });
      } else if (as && as.alive && as.zone === zid && as.transit <= 0) {
        if (Math.hypot(as.x - e.x, as.z - e.z) > 1.8) { speed = hs * 1.25; moved = this.steer(e, as.x, as.z, speed, dt, { rad: 0.35 }); } else face(e, as);
      } else if (helpP && helpP.alive && helpP.zone === zid) {
        p.ai.helpT -= dt; if (Math.hypot(helpP.x - e.x, helpP.z - e.z) > 3) { speed = hs * 1.25; moved = this.steer(e, helpP.x, helpP.z, speed, dt, { rad: 0.35 }); }
      } else {
        // un loup transformé dans les parages : fuir ou se battre
        let w2: Player | null = null, bd = 18;
        for (const o of G.players) if (o.alive && o.form === 'wolf' && o.zone === zid && o.id !== p.id) { const d2 = Math.hypot(o.x - e.x, o.z - e.z); if (d2 < bd) { bd = d2; w2 = o; } }
        let tgtOf: Player | null = null;
        for (const f2 of G.fights) if (f2.target === p.id && G.players[f2.wolf].zone === zid) tgtOf = G.players[f2.wolf];
        if (tgtOf && !w2) { if (Math.hypot(tgtOf.x - e.x, tgtOf.z - e.z) > 1.8) { speed = hs * 1.1; moved = this.steer(e, tgtOf.x, tgtOf.z, speed, dt, { rad: 0.35 }); } else face(e, tgtOf); }
        else if (w2 && p.camp !== 'loups') {
          if ((p.ai.bold || !night) && bd < 14) { if (bd > 1.8) { speed = hs * 1.25; moved = this.steer(e, w2.x, w2.z, speed, dt, { rad: 0.35 }); } }
          else if (bd < 12) { speed = hs * 1.2; moved = this.steer(e, e.x + (e.x - w2.x), e.z + (e.z - w2.z), speed, dt, { rad: 0.35 }); }
        } else if (G.phase === 'assembly') {
          if (zid === 0 && Math.hypot(e.x, e.z) > 9) moved = this.steer(e, 0, 0, hs * 0.7, dt, { rad: 0.35 });
        } else { this.wander(e, dt, 0.6); moved = e.moved; }
      }
      e.moving = moved > 0; e.sprint = speed > 5;
      p.x = e.x; p.z = e.z;
      e.swing = G.fights.some((ff) => (ff.wolf === p.id && ff.inRange && !ff.manual) || (ff.target === p.id && ff.inRange && !ff.noDef && !(p.ai.fleeT > 0))) || !!(as && as.alive && Math.hypot(as.x - e.x, as.z - e.z) < 2.6);
    }
  }
  /** ligne d'instantané d'un joueur (bot ou humain) présent dans la zone */
  static row(p: Player, x: number, z: number, yaw: number, flags: number): number[] {
    const t = R.tiersOf(p);
    return [p.id, r2(x), r2(z), r2(yaw), flags, Math.max(0, Math.round(100 * p.hp / (p.maxHp || 1))), p.form === 'wolf' ? 1 : 0, t[0], t[1], t[2], t[3], p.weapon];
  }
  botRows(): number[][] {
    const out: number[][] = [];
    for (const e of this.bots.values()) {
      if (!e.p.alive) continue;
      const f = (e.moving ? FLAG.MOVE : 0) | (e.sprint ? FLAG.SPRINT : 0) | (e.swing ? FLAG.SWING : 0) | (e.gatherT > 0 ? (e.gk === 'tree' ? FLAG.GATHER_TREE : e.gk === 'ore' ? FLAG.GATHER_ORE : FLAG.GATHER_LOW) : 0);
      out.push(ZoneSim.row(e.p, e.x, e.z, e.yaw, f));
    }
    return out;
  }

  // ---------- Faune ----------
  private spawnAnimal(a: any, i: number): AnimalEnt {
    const e: AnimalEnt = { i, obj: a, def: D.ANIMALS[a.kind], kind: a.kind, x: a.x, z: a.z, yaw: Math.random() * 6.28, state: 'idle', t: Math.random() * 3, tx: a.x, tz: a.z,
      atk: 0, flee: 0, fleeFrom: -1, prov: 0, provBy: -1, stam: 50, tired: false, pounceCd: 1 + Math.random() * 2, wind: 0, leap: 0, lvx: 0, lvz: 0, leapHit: false, moving: false, atkFlash: 0 };
    this.animals.push(e);
    return e;
  }
  private updateAnimals(dt: number): void {
    const G = this.G, T = this.T, night = G.phase === 'night', humans = this.humansHere();
    if (G.phase === 'council') { this.animals.forEach((e) => { e.moving = false; }); return; }      // le monde est en pause pendant le Conseil
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const e = this.animals[i], def = e.def, o = e.obj;
      if (o.dead) { this.animals.splice(i, 1); continue; }
      e.t -= dt; e.atk -= dt; if (e.prov > 0) e.prov -= dt; if (e.flee > 0) e.flee -= dt; if (e.atkFlash > 0) e.atkFlash -= dt;
      // cible : l'humain le plus proche (ou celui qui l'a provoqué)
      let tgt: Player | null = null, dist = 999;
      if (def.hostile === 1 && e.prov > 0 && G.players[e.provBy] && humans.includes(G.players[e.provBy])) { tgt = G.players[e.provBy]; dist = Math.hypot(tgt.x - e.x, tgt.z - e.z); }
      else for (const h of humans) { const d = Math.hypot(h.x - e.x, h.z - e.z); if (d < dist) { dist = d; tgt = h; } }
      const opt: MoveOpt = { rad: def.size * 0.35, water: e.kind === 'croco', edge: 8 };
      let moved = 0, speed: number;
      if (def.hostile === 0) {
        const ff = e.flee > 0 ? (G.players[e.fleeFrom] && G.players[e.fleeFrom].zone === this.zone.id ? G.players[e.fleeFrom] : tgt) : null;
        if (ff) { speed = def.speed * 2.2; moved = this.steer(e, e.x + (e.x - ff.x), e.z + (e.z - ff.z), speed, dt, opt); }
        else if (e.state === 'walk') { moved = this.steer(e, e.tx, e.tz, def.speed * 0.5, dt, opt); if (Math.hypot(e.tx - e.x, e.tz - e.z) < 0.4 || e.t <= 0) { e.state = 'idle'; e.t = 2 + Math.random() * 5; } }
        else if (e.t <= 0) { e.state = 'walk'; e.t = 6; e.tx = o.hx + (Math.random() - 0.5) * 14; e.tz = o.hz + (Math.random() - 0.5) * 14; }
      } else {
        const range = def.aggro * (night ? 1.25 : 1), engaged = (def.hostile === 2 && dist < range) || (def.hostile === 1 && e.prov > 0 && dist < 30);
        e.pounceCd -= dt;
        if (e.stam <= 0) e.tired = true; else if (e.stam >= 25) e.tired = false;
        if (engaged && tgt) {
          e.state = 'chase'; speed = def.speed * (e.kind === 'croco' && T.height(e.x, e.z) > 1.2 ? 0.5 : 1) * (e.tired ? 0.45 : 1);
          if (e.leap > 0) {
            // en plein bond : un coup à longue portée, que la roulade esquive
            e.leap -= dt; moved = this.moveSlide(e, e.lvx * 15 * dt, e.lvz * 15 * dt, opt);
            if (!e.leapHit && dist < def.size * 0.5 + 1.2) { e.leapHit = true; if (tgt.iframes <= 0) R.damage(G, null, tgt, def.dmg * (0.9 + Math.random() * 0.2)); }
            if (e.leap <= 0) e.atk = 0.9;
          } else if (e.wind > 0) {
            e.wind -= dt; e.yaw += angDiff(e.yaw, Math.atan2(tgt.x - e.x, tgt.z - e.z)) * Math.min(1, dt * 12);
            if (e.wind <= 0) { const ld = Math.hypot(tgt.x - e.x, tgt.z - e.z) || 1; e.lvx = (tgt.x - e.x) / ld; e.lvz = (tgt.z - e.z) / ld; e.leap = Math.min(0.42, (ld + 1) / 15); e.leapHit = false; }
          } else if (dist > def.size + 0.7) {
            if (e.pounceCd <= 0 && !e.tired && dist < 5.6 && dist > 2.4) { e.wind = 0.5; e.pounceCd = 4.5 + Math.random() * 2; e.stam -= 10; }
            else { moved = this.steer(e, tgt.x, tgt.z, speed, dt, opt); if (!e.tired) e.stam -= 20 * dt; else e.stam += 9 * dt; }
          } else {
            e.yaw = Math.atan2(tgt.x - e.x, tgt.z - e.z); e.stam = Math.min(50, e.stam + 6 * dt);
            if (e.atk <= 0) { e.atk = 1.15; e.atkFlash = 0.4; if (tgt.iframes <= 0) R.damage(G, null, tgt, def.dmg * (0.9 + Math.random() * 0.2)); }
          }
        } else {
          if (e.state === 'chase') { e.state = 'idle'; e.t = 2; }
          if (e.state === 'walk') { moved = this.steer(e, e.tx, e.tz, def.speed * 0.4, dt, opt); if (Math.hypot(e.tx - e.x, e.tz - e.z) < 0.5 || e.t <= 0) { e.state = 'idle'; e.t = 3 + Math.random() * 5; } }
          else if (e.t <= 0) { e.state = 'walk'; e.t = 7; e.tx = o.hx + (Math.random() - 0.5) * 16; e.tz = o.hz + (Math.random() - 0.5) * 16; }
          if (o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + dt * 2);
          e.stam = Math.min(50, e.stam + 10 * dt); e.wind = 0; e.leap = 0;
        }
      }
      e.moving = moved > 0; o.x = e.x; o.z = e.z;
    }
  }
  animalRows(): number[][] {
    return this.animals.map((e) => [e.i, r2(e.x), r2(e.z), r2(e.yaw),
      (e.moving ? AFLAG.MOVE : 0) | (e.wind > 0 ? AFLAG.WIND : 0) | (e.leap > 0 ? AFLAG.LEAP : 0) | (e.atkFlash > 0 ? AFLAG.ATK : 0) | (e.state === 'chase' ? AFLAG.CHASE : 0),
      Math.max(0, Math.round(100 * e.obj.hp / e.obj.maxHp))]);
  }

  // ---------- Combat du joueur ----------
  /** coup porté par un humain : touche jusqu'à 3 cibles dans l'arc devant lui (portée tolérante au décalage réseau) */
  playerHit(me: Player, yaw: number, tol: number): number {
    const G = this.G, wolf = me.form === 'wolf', st = R.statsOf(me), range = (wolf ? 2.9 : 2.5) + tol, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const dmg = R.baseDmg(me) * R.dmgMult(G, me) * (1 + st.force);
    const inArc = (x: number, z: number): boolean => { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > range || d < 0.01) return d < 0.01; return (dx * fx + dz * fz) / d > 0.45; };
    let hit = 0;
    for (const e of this.animals.slice()) {
      if (hit >= 3 || e.obj.dead || !inArc(e.x, e.z)) continue;
      hit++; e.obj.hp -= dmg;
      this.host.emit(this.zone.id, { k: 'ahit', i: e.i, amt: r2(dmg), by: me.id });
      if (e.def.hostile === 1) { e.prov = 12; e.provBy = me.id; } else if (e.def.hostile === 0) { e.flee = 4; e.fleeFrom = me.id; }
      if (e.obj.hp <= 0) this.killAnimal(e, me);
    }
    for (const p of G.players) {
      if (hit >= 3 || p.id === me.id || !p.alive || p.zone !== this.zone.id || p.transit > 0 || !inArc(p.x, p.z)) continue;
      if (me.camp === 'loups' && p.camp === 'loups') continue;          // on ne frappe pas sa propre meute
      if (p.human && p.iframes > 0) continue;
      hit++; R.damage(G, me, p, dmg);
    }
    if (hit && !wolf && me.weapon >= 0) { const sw = Inv.bestTool(me, 'epee'); if (sw) { Inv.wear(sw, 1); if (sw.dur === 0) Inv.refresh(me); } }
    return hit;
  }
  private killAnimal(e: AnimalEnt, by: Player): void {
    const o = e.obj; o.dead = true; o.respawnAt = this.G.time + 150 + Math.random() * 60;
    const got: string[] = [];
    for (const k in e.def.drops) {
      const n = e.def.drops[k][0] + Math.floor(Math.random() * (e.def.drops[k][1] - e.def.drops[k][0] + 1));
      if (n > 0) { const left = Inv.add(by, k, n); if (left < n) got.push('+' + (n - left) + ' ' + D.ITEMS[k].name.toLowerCase()); }
    }
    Inv.refresh(by);
    this.host.emit(this.zone.id, { k: 'adead', i: e.i, by: by.id, got: got.join(', ') });
  }

  // ---------- Récolte ----------
  private list(kind: string): any[] | null {
    const C = this.C;
    return kind === 'tree' ? C.trees : kind === 'ore' ? C.ores : kind === 'pickup' ? C.pickups : kind === 'bush' ? C.bushes : kind === 'chest' ? C.chests : null;
  }
  /** vérifie qu'un joueur peut récolter cet objet ; renvoie la durée, ou un message d'erreur */
  gatherCheck(me: Player, kind: string, i: number, tol: number): { dur: number; o: any } | string {
    if (me.form === 'wolf') return 'Impossible sous forme de loup.';
    const o = kind === 'tomb' ? this.C.tombs.find((t: any) => t.id === i) : this.list(kind)?.[i];
    if (!o) return 'Introuvable.';
    const d = Math.hypot(o.x - me.x, o.z - me.z);
    let dur: number, reach: number;
    if (kind === 'tree') { if (!o.alive) return 'Déjà coupé.'; const ax = Inv.bestTool(me, 'hache'); if (!ax) return 'Il faut une hache.'; dur = D.TREE.time / D.TOOL_SPEED[D.ITEMS[ax.id].tier]; reach = 2.2 + 0.4 * o.s; }
    else if (kind === 'ore') {
      if (o.depleted) return 'Filon épuisé.';
      const pk = Inv.bestTool(me, 'pioche'); if (!pk || D.ITEMS[pk.id].tier < D.ORE[o.ore].minTool) return 'Pioche en ' + D.TOOL_LABEL[D.ORE[o.ore].minTool] + ' requise.';
      dur = D.ORE[o.ore].hard / D.TOOL_SPEED[D.ITEMS[pk.id].tier] / (me.role === 'mineur' ? D.ROLES.mineur.params.oreSpeed : 1); reach = 2.5 + 0.4 * o.s;
    } else if (kind === 'bush') { if (!o.alive) return 'Rien à cueillir.'; dur = D.BUSH.time; reach = 2.3; }
    else if (kind === 'pickup') { if (!o.alive) return 'Déjà ramassé.'; dur = D.PICK.time; reach = 2.2; }
    else if (kind === 'chest') { if (o.open) return 'Coffre vide.'; dur = 0.7; reach = 2.5; }
    else { dur = 0.8; reach = 2.5; }
    if (d > reach + tol) return 'Trop loin.';
    return { dur, o };
  }
  /** termine une récolte : modifie le monde, donne le butin, prévient les clients de la zone */
  gatherDone(me: Player, kind: string, i: number): string[] {
    const G = this.G, zid = this.zone.id, got: string[] = [];
    const o = kind === 'tomb' ? this.C.tombs.find((t: any) => t.id === i) : this.list(kind)?.[i];
    if (!o) return got;
    let full = false;
    const give = (id: string, n: number): void => { const left = Inv.add(me, id, n); if (left < n) got.push('+' + (n - left) + ' ' + D.ITEMS[id].name.toLowerCase()); if (left > 0) full = true; };
    if (kind === 'tree') {
      if (!o.alive) return got;
      const ax = Inv.bestTool(me, 'hache'); if (ax) Inv.wear(ax, 1);
      o.alive = false; o.regrowAt = G.time + D.TREE.regrow;
      give('bois', D.TREE.yield[0] + Math.floor(Math.random() * 2)); if (Math.random() < 0.25) give('branche', 1);
      this.host.emit(zid, { k: 'obj', kind, i, on: 0, by: me.id, dir: r2(Math.atan2(o.x - me.x, o.z - me.z)) });
    } else if (kind === 'ore') {
      if (o.depleted) return got;
      const pk = Inv.bestTool(me, 'pioche'); if (pk) Inv.wear(pk, 1);
      o.depleted = true; o.respawnAt = G.time + D.ORE[o.ore].respawn; give(o.ore, o.left);
      this.host.emit(zid, { k: 'obj', kind, i, on: 0, by: me.id });
    } else if (kind === 'pickup') {
      if (!o.alive) return got;
      o.alive = false; o.regrowAt = G.time + D.PICK.regrow; give(o.k, o.k === 'branche' ? 2 : 1);
      this.host.emit(zid, { k: 'obj', kind, i, on: 0, by: me.id });
    } else if (kind === 'bush') {
      if (!o.alive) return got;
      o.alive = false; o.regrowAt = G.time + D.BUSH.regrow; give('baie', D.BUSH.yield[0] + Math.floor(Math.random() * 2));
      this.host.emit(zid, { k: 'obj', kind, i, on: 0, by: me.id });
    } else if (kind === 'chest') {
      if (o.open) return got;
      o.open = true; o.respawnAt = G.time + 240 + Math.random() * 120;
      const loot = rollLoot(Math.random, D.BIOMES[this.zone.biome].danger, R.statsOf(me).luck + R.mods(G, me).luck);
      for (const id in loot.items) give(id, loot.items[id]);
      loot.gear.forEach((gid) => { if (Inv.addGear(me, D.newGear(gid))) got.push('+ ' + D.ITEMS[gid].name.toLowerCase()); else full = true; });
      this.host.emit(zid, { k: 'obj', kind, i, on: 0, by: me.id });
    } else if (kind === 'tomb') {
      const ti = this.C.tombs.indexOf(o);
      for (const id2 in o.items) give(id2, o.items[id2]);
      o.gear.forEach((gg: any) => { if (Inv.addGear(me, gg)) got.push('+ ' + D.ITEMS[gg.id].name.toLowerCase()); else full = true; });
      this.C.tombs.splice(ti, 1);
      this.host.emit(zid, { k: 'tombDel', id: o.id, by: me.id });
    }
    Inv.refresh(me);
    if (full) got.push('sac plein !');
    return got;
  }
  /** pose une structure (feu de camp, forge) devant le joueur */
  place(me: Player, kind: string, yaw: number): void {
    const x = me.x + Math.sin(yaw) * 2.2, z = me.z + Math.cos(yaw) * 2.2;
    const s = { id: STRUCT_ID++, k: kind, x: r2(x), z: r2(z), y: this.T.height(x, z), perm: kind === 'forge', until: kind === 'campfire' ? this.G.time + 240 : 0 };
    this.C.structs.push(s); this.addGrid(s, 0.95);
    this.host.emit(this.zone.id, { k: 'struct', s: { id: s.id, k: s.k, x: s.x, z: s.z, perm: s.perm, until: s.until }, by: me.id });
  }
  /** tombe laissée par un joueur mort dans la zone */
  addTomb(v: Player, x: number, z: number): void {
    const t: any = { id: STRUCT_ID++, k: 'tomb', x: r2(x), z: r2(z), y: this.T.height(x, z), from: v.name, until: this.G.time + 150, items: {}, gear: [] };
    const tiers = R.tiersOf(v);
    for (let s = 0; s < 4; s++) if (tiers[s] >= 0 && Math.random() < 0.8) { const g = D.newGear(D.SLOTS[s] + '_' + tiers[s]); g.dur = Math.ceil(g.max * 0.5); t.gear.push(g); }
    if (v.weapon >= 0) { const sw = D.newGear('epee_' + v.weapon); sw.dur = Math.ceil(sw.max * 0.5); t.gear.push(sw); }
    const ore = ['cuivre', 'fer', 'diamant', 'netherite'][Math.max(0, Math.min(3, Math.floor(R.gearScore(v)) - 1))];
    t.items[ore] = 1 + Math.floor(Math.random() * 3);
    // les potions de l'Herboriste se retrouvent dans la tombe
    for (const g of (v.inv || []) as any[]) if (g && D.ITEMS[g.id] && D.ITEMS[g.id].kind === 'potion') t.items[g.id] = (t.items[g.id] || 0) + (g.n || 1);
    this.C.tombs.push(t);
    this.host.emit(this.zone.id, { k: 'tomb', tb: { id: t.id, x: t.x, z: t.z, from: t.from, until: t.until } });
  }

  // ---------- Réapparitions ----------
  private respawns(silent: boolean): void {
    const C = this.C, t = this.G.time, zid = this.zone.id;
    const emit = (ev: GameEv): void => { if (!silent) this.host.emit(zid, ev); };
    const regrow = (arr: any[], kind: string): void => { arr.forEach((o: any, i: number) => { if (!o.alive && t >= o.regrowAt) { o.alive = true; emit({ k: 'obj', kind, i, on: 1 }); } }); };
    regrow(C.trees, 'tree'); regrow(C.pickups, 'pickup'); regrow(C.bushes, 'bush');
    C.ores.forEach((o: any, i: number) => { if (o.depleted && t >= o.respawnAt) { o.depleted = false; o.left = D.ORE[o.ore].yield[0] + Math.floor(Math.random() * (D.ORE[o.ore].yield[1] - D.ORE[o.ore].yield[0] + 1)); emit({ k: 'obj', kind: 'ore', i, on: 1 }); } });
    let regrid = false;
    C.chests.forEach((o: any, i: number) => {
      if (!(o.open && t >= o.respawnAt)) return;
      const free: number[] = []; C.chestSpots.forEach((s: any, si: number) => { if (!s.used) free.push(si); });
      if (free.length) { C.chestSpots[o.spot].used = false; const ns = free[Math.floor(Math.random() * free.length)]; o.spot = ns; C.chestSpots[ns].used = true; o.x = C.chestSpots[ns].x; o.z = C.chestSpots[ns].z; o.y = C.chestSpots[ns].y; regrid = true; }
      o.open = false; emit({ k: 'chest', i, x: r2(o.x), z: r2(o.z) });
    });
    C.animals.forEach((a: any, i: number) => { if (a.dead && t >= a.respawnAt) { a.dead = false; a.hp = a.maxHp; a.x = a.hx; a.z = a.hz; if (!silent) this.spawnAnimal(a, i); } });
    for (let i = C.structs.length - 1; i >= 0; i--) { const s = C.structs[i]; if (!s.perm && s.until && t > s.until) { C.structs.splice(i, 1); regrid = true; emit({ k: 'structDel', id: s.id }); } }
    for (let i = C.tombs.length - 1; i >= 0; i--) if (t > C.tombs[i].until) { emit({ k: 'tombDel', id: C.tombs[i].id }); C.tombs.splice(i, 1); }
    if (regrid) this.buildGrid();
  }

  step(dt: number): void {
    this.acc += dt;
    if (this.acc >= 1) { this.acc = 0; this.respawns(false); }
    this.updateAnimals(dt);
    this.updateBots(dt);
  }

  /** contenu de la zone tel qu'envoyé au client (le client ne le régénère pas lui-même) */
  snapshotContent(): any {
    const C = this.C;
    return {
      trees: C.trees.map((o: any) => ({ k: 'tree', x: r2(o.x), z: r2(o.z), s: r2(o.s), rot: r2(o.rot), conif: o.conif, snow: o.snow, b: o.b, alive: o.alive })),
      pickups: C.pickups.map((o: any) => ({ k: o.k, item: o.item, x: r2(o.x), z: r2(o.z), s: r2(o.s), rot: r2(o.rot), alive: o.alive })),
      bushes: C.bushes.map((o: any) => ({ k: 'bush', x: r2(o.x), z: r2(o.z), s: r2(o.s), alive: o.alive })),
      ores: C.ores.map((o: any) => ({ k: 'ore', ore: o.ore, x: r2(o.x), z: r2(o.z), s: r2(o.s), rot: r2(o.rot), depleted: o.depleted })),
      chests: C.chests.map((o: any) => ({ k: 'chest', x: r2(o.x), z: r2(o.z), open: o.open })),
      animals: C.animals.map((o: any) => ({ k: 'animal', kind: o.kind, x: r2(o.x), z: r2(o.z), dead: o.dead })),
      structs: C.structs.map((o: any) => ({ id: o.id, k: o.k, x: r2(o.x), z: r2(o.z), perm: o.perm, until: o.until })),
      tombs: C.tombs.map((o: any) => ({ id: o.id, k: 'tomb', x: r2(o.x), z: r2(o.z), from: o.from, until: o.until })),
      huts: C.huts.map((o: any) => { const c: any = {}; for (const k in o) if (k[0] !== '_') c[k] = typeof o[k] === 'number' ? r2(o[k]) : o[k]; return c; })
    };
  }
}
