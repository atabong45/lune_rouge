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
}

export interface Sighting { t: number; zone: number; day: number; night: boolean }
export interface Departure { subj: number; from: number; to: number; t: number; day: number; night: boolean }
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
  version = 0;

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
