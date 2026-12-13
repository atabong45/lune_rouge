// La meute (docs/AI_DESIGN.md §13.1) : un tableau partagé par les loups, légitime puisqu'ils se parlent
// sur le canal meute. Il ne lit que ce que les loups savent : leurs propres mémoires, leur meute
// et l'information publique. Il décide :
// - du bouc émissaire du jour (un villageois déjà soupçonné, dont personne ne peut prouver où il était) ;
// - des alibis inventés, partagés à deux quand c'est possible (« j'étais avec lui au Lac ») ;
// - de qui fait la contre-déclaration de Voyante (une fois par partie) et de qui on épargne une nuit ;
// - du sacrifice d'un coéquipier perdu d'avance (« bus »).
import type { AIController } from './index';
import { periodKey } from './memory';
import { stream } from './streams';
import { SALT } from './rng';
import { gameLevel } from './mind';

export class Pack {
  private sgDay = -1;
  private sg = -1;
  /** qui a déjà fait la contre-déclaration de Voyante (−1 : personne) */
  counterClaimer = -1;
  counterDay = -1;
  /** joueur épargné par la meute jusqu'à ce jour inclus (pour ne pas démentir la fausse Voyante) */
  readonly spare = new Map<number, number>();
  /** alibis inventés : période → zone commune */
  private lies = new Map<string, number>();
  /** qui a déjà « vu » le bouc émissaire sur les lieux du meurtre, par jour */
  private framed = new Map<number, number>();

  /** coordination de la meute selon le niveau de la partie (mind.ts) : 0 aucune, 1 bouc émissaire, 2 tout */
  readonly level: number;
  constructor(private ctl: AIController) { this.level = gameLevel(ctl.G, 'loups', ctl.focusCamp).pack; }

  private get G() { return this.ctl.G; }
  /** les loups vivants (bots ou humain) */
  wolves(): number[] { return this.G.players.filter((p) => p.alive && p.camp === 'loups').map((p) => p.id); }
  private botWolves(): number[] { return this.G.players.filter((p) => p.alive && p.camp === 'loups' && !p.human).map((p) => p.id); }
  isWolf(id: number): boolean { const p = this.G.players[id]; return !!p && p.camp === 'loups'; }

  /** le bouc émissaire du jour : soupçonné en public, invérifiable cette nuit, pas une Voyante annoncée */
  scapegoat(): number {
    const G = this.G;
    if (this.sgDay === G.dayNum && this.sg >= 0 && G.players[this.sg].alive) return this.sg;
    const bots = this.botWolves();
    if (!bots.length || this.level < 1) return -1;
    const prev = this.sg, r = stream(G, -2, SALT.pack), night = periodKey(G.dayNum - 1, true);
    let best = -1, bestV = -Infinity;
    for (const p of G.players) {
      if (!p.alive || p.camp === 'loups' || G.claims[p.id]) continue;
      let v = r.range(0, 0.8);
      for (const w of bots) {
        const B = this.ctl.brainOf(w), b = B.sync(this.ctl.sensesOf(w));
        // soupçon public (accusations entendues, moins les défenses)
        v += Math.max(0, b.pub[p.id]) * 0.5 / bots.length;
        // une vision de Voyante l'a blanchi : inutile de l'accuser
        if (B.mem.said.some((s) => s.kind === 'seer' && s.target === p.id && s.camp === 'village')) v -= 3;
        // vu cette nuit en compagnie : ses compagnons le défendront
        const seen = B.mem.ticks(night, p.id);
        if (seen > 0) { const mz = B.mem.mainZone(night, p.id).zone; v -= this.othersSeen(w, night, mz, p.id) >= 1 ? 1.5 : -0.3; }
        // il accuse la meute : on fait d'une pierre deux coups
        if (B.mem.said.some((s) => s.kind === 'accuse' && s.speaker === p.id && this.isWolf(s.target))) v += 0.8 / bots.length;
      }
      if (p.id === prev) v += 1;
      if (v > bestV) { bestV = v; best = p.id; }
    }
    this.sg = best; this.sgDay = G.dayNum;
    return best;
  }
  private othersSeen(w: number, night: string, zone: number, except: number): number {
    const per = this.ctl.brainOf(w).mem.presence.get(night);
    if (!per) return 0;
    let n = 0;
    for (const [id, zs] of per) if (id !== except && id !== w && !this.isWolf(id) && (zs.get(zone) || 0) > 0) n++;
    return n;
  }

  /** un seul loup par jour invente un témoignage contre le bouc émissaire ; renvoie vrai si c'est à `w` de le faire */
  mayFrame(w: number): boolean {
    const d = this.G.dayNum, f = this.framed.get(d);
    if (f !== undefined) return f === w;
    this.framed.set(d, w);
    return true;
  }

  /** zone de l'alibi inventé pour une nuit : la même pour toute la meute, pour pouvoir se couvrir l'un l'autre */
  lieZone(period: string): number | undefined { return this.lies.get(period); }
  setLie(period: string, zone: number): void { if (!this.lies.has(period)) this.lies.set(period, zone); }

  /** sacrifice : le coéquipier `m` va être exécuté de toute façon ; voter contre lui rend la confiance du village */
  doomed(m: number, votes: Map<number, number>, aliveCount: number): boolean {
    if (this.level < 2 || this.wolves().length < 2) return false;
    const c = votes.get(m) || 0;
    let other = 0;
    for (const [t, k] of votes) if (t !== m) other = Math.max(other, k);
    return c >= Math.max(2, Math.ceil(0.4 * aliveCount)) && c > other + 1;
  }

  /** la meute épargne-t-elle ce joueur cette nuit ? */
  spared(id: number): boolean { const d = this.spare.get(id); return d !== undefined && this.G.dayNum <= d; }
}
