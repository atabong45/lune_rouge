// Combat réfléchi (docs/AI_DESIGN.md §11) : avant d'engager, de riposter ou de venir en aide, le bot compare
// les forces en présence (Lanchester simplifiée : le nombre compte plus que la somme) et tient compte de son
// courage et de sa confiance envers chacun. Il ne lit que ce qui se voit : équipement, santé, forme.
// Les règles du combat (dégâts, témoins, quota) ne changent pas : seules les décisions sont prises ici.
import { Rules as R } from '../../index';
import type { Player } from '../../types';
import aiCfg from '../config/ai.json';
import type { Survival } from './agent';
import { hopDist } from './econ';

const S = aiCfg.survive;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** valeurs de retour de reply() pour core/rules.ts */
export const FIGHT = -2, FLEE_HERE = -1;

export class Combat {
  constructor(private sv: Survival) {}
  private get G() { return this.sv.G; }

  /** force d'un groupe : somme des puissances, avec un bonus pour le nombre */
  force(ps: readonly Player[]): number {
    let s = 0;
    for (const p of ps) s += R.power(this.G, p);
    return s * (1 + S.numberBonus * Math.max(0, ps.length - 1));
  }
  /** joueurs de la zone de `id` qu'il voit et à qui il fait assez confiance pour compter sur eux */
  private allies(id: number, except: number[]): Player[] {
    const out: Player[] = [];
    for (const v of this.sv.ctl.sensesOf(id).visiblePlayers()) {
      if (except.includes(v.id) || v.form === 'wolf') continue;
      if (this.sv.trust(id, v.id) >= S.allyTrust) out.push(this.G.players[v.id]);
    }
    return out;
  }
  private engageThr(id: number): number { return lerp(S.engage[0], S.engage[1], this.sv.boldness(id)); }

  /** zone voisine la plus sûre pour fuir (-1 : aucune) */
  safestNeighbor(id: number, from: number): number {
    const G = this.G, me = G.players[id];
    let best = -1, bv = -Infinity;
    for (const nb of G.world.zones[me.zone].neighbors) {
      if (G.world.zones[nb].brume || (G.brumeNext || []).includes(nb)) continue;
      const fz = G.players[from]?.dest === nb ? -2 : 0;     // pas dans les pattes de l'agresseur
      const v = this.sv.zoneSafety(id, nb, 1) + fz + (hopDist(G, nb, 0) < hopDist(G, me.zone, 0) ? 0.3 : 0);
      if (v > bv || (v === bv && nb < best)) { bv = v; best = nb; }
    }
    return best;
  }

  /** `t` est attaqué par `a` : riposter (FIGHT), fuir sur place (FLEE_HERE) ou vers une zone */
  reply(t: number, a: number): number {
    const G = this.G, me = G.players[t], att = G.players[a];
    const ratio = this.force([me, ...this.allies(t, [a])]) / Math.max(1e-6, this.force([att]));
    const thr = lerp(S.flee[0], S.flee[1], this.sv.boldness(t));
    if (ratio >= thr) { this.sv.stats.stood++; return FIGHT; }
    this.sv.stats.fled++;
    const z = this.safestNeighbor(t, a);
    this.sv.ctl.brainOf(t).trace.push(G.time, 'fuite', 'devant ' + a + ' (rapport ' + ratio.toFixed(2) + ')');
    return z >= 0 ? z : FLEE_HERE;
  }

  /** `d` a vu `w` attaquer `t` : vient-il en aide ? (décidé une fois par combat, comme avant) */
  join(d: number, w: number, t: number): boolean {
    const G = this.G, att = G.players[w], vic = G.players[t];
    const sus = att.form === 'wolf' ? 1 : 1 - this.sv.trust(d, w), tv = this.sv.trust(d, t);
    if (sus < tv - 0.3) return false;     // il croit plutôt l'agresseur que la victime
    const ratio = this.force([G.players[d], vic, ...this.allies(d, [w, t])]) / Math.max(1e-6, this.force([att]));
    const courage = this.sv.boldness(d);
    const ok = ratio >= this.engageThr(d) - S.joinEase && this.sv.rng(d).chance(S.joinBase + S.joinBold * courage);
    if (ok) this.sv.stats.joined++;
    return ok;
  }

  /** décision de jour d'un villageois : attaquer un loup dont il est sûr, s'il a le rapport de force (justice) ;
   *  les loups gardent la règle du meurtre discret (false : core/rules.ts s'en charge) */
  brawl(id: number): boolean {
    const G = this.G, me = G.players[id], s = this.sv.ctl.sensesOf(id);
    if (s.myRole === 'loup') return false;
    const b = this.sv.ctl.brainOf(id).sync(s);
    let k: Player | null = null, kp = S.justiceP;
    for (const v of s.visiblePlayers()) { const p = b.p[v.id] ?? 0; if (p >= kp || v.form === 'wolf') { kp = p; k = G.players[v.id]; if (v.form === 'wolf') break; } }
    if (!k) return true;
    const allies = this.allies(id, [k.id]);
    const ratio = this.force([me, ...allies]) / Math.max(1e-6, this.force([k]));
    if (ratio < this.engageThr(id) || !this.sv.rng(id).chance(S.brawlChance)) return true;
    G.say(id, k.form === 'wolf' ? 'Le loup est affaibli, tous sur ' + k.name + ' !' : 'Je sais ce que tu es, ' + k.name + ' !', 'chat');
    R.startFight(G, me, k, true);
    this.sv.stats.engaged++;
    this.sv.ctl.brainOf(id).trace.push(G.time, 'justice', 'attaque ' + k.id + ' (rapport ' + ratio.toFixed(2) + ')');
    // concentration : ceux qui le croient aussi suivent l'appel (§11)
    for (const al of allies) {
      if (al.human || al.transit > 0 || R.inFight(G, al.id) || this.sv.ctl.sensesOf(al.id).myRole === 'loup') continue;
      const ab = this.sv.ctl.brainOf(al.id).sync(this.sv.ctl.sensesOf(al.id));
      if ((ab.p[k.id] ?? 0) >= S.followP || k.form === 'wolf') { R.startFight(G, al, k, true); this.sv.stats.engaged++; }
    }
    return true;
  }
}
