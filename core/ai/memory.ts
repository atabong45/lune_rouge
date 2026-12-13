// Mémoire d'un bot : faits datés et ligne de temps des positions observées (docs/AI_DESIGN.md §5).
// Bornée en taille : on garde les faits utiles au raisonnement, pas un journal complet.

/** indice retenu pour les croyances ; un même indice (même id) n'est compté qu'une fois */
export interface Fact {
  id: string;
  /** joueur sur qui porte l'indice */
  subj: number;
  /** rapport de vraisemblance sur « subj est loup » (Annexe A) ; ignoré pour une certitude */
  lr: number;
  /** certitude : +1 loup, -1 villageois, 0 simple indice */
  cert: -1 | 0 | 1;
  /** -1 : vu soi-même ; sinon le joueur qui l'a dit (le poids dépend alors de sa crédibilité) */
  src: number;
  code: string; t: number; day: number;
  /** pour une agression ou un meurtre : la victime ; si on apprend qu'elle était loup, le LR devient lrIfWolf */
  refVic?: number; lrIfWolf?: number;
  /** zone dont parle l'indice (lieu du meurtre, alibi…), pour pouvoir le citer en argument */
  zone?: number;
}

export interface Sighting { t: number; zone: number; day: number; night: boolean }
export interface Departure { subj: number; from: number; to: number; t: number; day: number; night: boolean }
/** clé d'une période : « 3n » pour la nuit du jour 3, « 3d » pour la journée du jour 3 */
export const periodKey = (day: number, night: boolean): string => day + (night ? 'n' : 'd');
/** alibi entendu : X dit avoir été en zone Z pendant une période */
export interface LocClaim { speaker: number; zone: number; period: string; t: number; verdict: 'confirmé' | 'contredit' | '?'; /** de qui parle-t-on (l'orateur lui-même pour un alibi) */ who: number }

export interface Said { speaker: number; target: number; kind: 'accuse' | 'vouch' | 'seer'; camp?: string; day: number; t: number }

const TIMELINE = 12;
const SAID_MAX = 240;

export class Memory {
  readonly facts = new Map<string, Fact>();
  readonly seen = new Map<number, Sighting[]>();
  readonly departures: Departure[] = [];
  readonly said: Said[] = [];
  /** votes du Conseil : jour → (votant → cible) */
  readonly votes = new Map<number, Map<number, number>>();
  /** camps révélés à la mort (public) */
  readonly revealed = new Map<number, 'village' | 'loups'>();
  /** morts de nuit connues : zone et nuit */
  readonly nightDeaths: { subj: number; zone: number; day: number }[] = [];
  /** cris de mort entendus (avantage A6) */
  readonly cries: { zone: number; t: number; day: number }[] = [];
  /** présences : période → joueur (soi compris) → zone → nombre de délibérations où on l'y a vu */
  readonly presence = new Map<string, Map<number, Map<number, number>>>();
  /** alibis entendus */
  readonly locClaims: LocClaim[] = [];
  version = 0;

  /** compte une présence (une délibération) ; on garde les 6 dernières périodes */
  notePresence(period: string, id: number, zone: number): void {
    let p = this.presence.get(period);
    if (!p) {
      p = new Map(); this.presence.set(period, p);
      if (this.presence.size > 6) this.presence.delete(this.presence.keys().next().value as string);
    }
    let z = p.get(id);
    if (!z) { z = new Map(); p.set(id, z); }
    z.set(zone, (z.get(zone) || 0) + 1);
  }
  /** nombre de délibérations où `id` a été vu en zone `zone` (toutes zones si zone < 0) pendant la période */
  ticks(period: string, id: number, zone = -1): number {
    const z = this.presence.get(period)?.get(id);
    if (!z) return 0;
    if (zone >= 0) return z.get(zone) || 0;
    let n = 0; for (const [, c] of z) n += c;
    return n;
  }
  /** zone où l'on a le plus vu `id` pendant la période, avec la part du temps observé ; zone -1 si jamais vu */
  mainZone(period: string, id: number): { zone: number; share: number } {
    const z = this.presence.get(period)?.get(id);
    if (!z) return { zone: -1, share: 0 };
    let best = -1, bc = 0, tot = 0;
    for (const [zone, c] of z) { tot += c; if (c > bc || (c === bc && zone < best)) { bc = c; best = zone; } }
    return { zone: best, share: tot ? bc / tot : 0 };
  }
  noteLocClaim(c: LocClaim): void { this.locClaims.push(c); if (this.locClaims.length > 60) this.locClaims.shift(); this.version++; }

  addFact(f: Fact): boolean {
    if (this.facts.has(f.id)) return false;
    this.facts.set(f.id, f); this.version++;
    return true;
  }
  /** note une observation de position ; on n'empile une entrée que si la zone change ou toutes les 20 s */
  noteSeen(id: number, zone: number, t: number, day: number, night: boolean): void {
    let l = this.seen.get(id);
    if (!l) { l = []; this.seen.set(id, l); }
    const last = l[l.length - 1];
    if (last && last.zone === zone && last.night === night && last.day === day && t - last.t < 20) { last.t = t; return; }
    l.push({ t, zone, day, night });
    if (l.length > TIMELINE) l.shift();
  }
  /** X a-t-il été vu dans la zone pendant la nuit `day` ? */
  seenInZoneAtNight(id: number, zone: number, day: number): boolean {
    return (this.seen.get(id) || []).some((s) => s.night && s.day === day && s.zone === zone);
  }
  lastSeen(id: number): Sighting | undefined { const l = this.seen.get(id); return l && l[l.length - 1]; }
  noteDeparture(d: Departure): void { this.departures.push(d); if (this.departures.length > 60) this.departures.shift(); }
  noteSaid(s: Said): void { this.said.push(s); if (this.said.length > SAID_MAX) this.said.shift(); this.version++; }
  noteVote(day: number, voter: number, target: number): void {
    let m = this.votes.get(day);
    if (!m) { m = new Map(); this.votes.set(day, m); }
    m.set(voter, target); this.version++;
  }
}
