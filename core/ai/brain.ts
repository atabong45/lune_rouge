// Cerveau d'un bot (docs/AI_DESIGN.md §4 à §6).
// Étape 1 : il perçoit (façade + observations envoyées par core/rules.ts), se souvient (memory.ts)
// et croit (beliefs.ts). Les décisions sont prises dans decide.ts à partir de ces croyances.
import type { Oracle } from './oracle';
import type { Senses } from './senses';
import type { Percept } from './percepts';
import aiCfg from './config/ai.json';
import { TraceRing } from './debug/trace';
import { Memory } from './memory';
import { Beliefs } from './beliefs';

export type BrainMode = 'observe' | 'believe';

/** LR des accusations rapportées, selon ce que l'orateur dit avoir vu */
const ACCUSE_LR = { saw: 3.0, attack: 2.0, vague: 1.1 } as const;
/** LR d'une accusation contre soi qu'on sait fausse : l'orateur ment */
const LIE_LR = { saw: 4.0, attack: 3.0, vague: 1.3 } as const;

export class Brain {
  readonly trace: TraceRing;
  readonly mem = new Memory();
  beliefs: Beliefs | null = null;
  mode: BrainMode = 'believe';
  deliberations = 0;
  /** dernier cri de mort entendu (A6), en attente de réaction */
  pendingCry: { zone: number; t: number } | null = null;
  private lastZone = -2;
  private lastPhase = '';
  private lastSeen = '';
  private nightObs = new Map<number, number>();
  private nightTicks = 0;
  private hunchDay = -1;
  private hunchesToday = 0;
  private hunched = new Set<number>();
  /** pour un loup : ceux qui l'ont vu sous sa forme de loup (il les voyait aussi) */
  readonly exposedTo = new Set<number>();

  constructor(readonly id: number, traceSize: number) { this.trace = new TraceRing(traceSize); }

  /** une observation transmise par les règles du jeu ; on ne garde que ce qui sert au raisonnement */
  observe(pc: Percept, ctx: { t: number; day: number; night: boolean; selfIsWolf: boolean }): void {
    const m = this.mem, me = this.id, { t, day } = ctx;
    const fact = (id: string, subj: number, lr: number, code: string, src = -1, cert: -1 | 0 | 1 = 0, extra: { refVic?: number; lrIfWolf?: number } = {}): void => {
      if (subj === me && src < 0) return;
      if (m.addFact({ id, subj, lr, cert, src, code, t, day, ...extra })) this.trace.push(t, 'indice', code + ' sur ' + subj + (src >= 0 ? ' (dit par ' + src + ')' : ''));
    };
    switch (pc.kind) {
      case 'wolfSeen': fact('E01:' + pc.subj, pc.subj, 1, 'E01', -1, 1); break;
      case 'attack':
        if (pc.wolf) { fact('E01:' + pc.att, pc.att, 1, 'E01', -1, 1); if (pc.vic !== me) fact('E14:' + pc.vic + ':' + day, pc.vic, 0.3, 'E14'); }
        else if (pc.unprovoked && pc.att !== me) fact('E30:' + pc.att, pc.att, 3.0, 'E30', -1, 0, { refVic: pc.vic, lrIfWolf: 0.5 });
        break;
      case 'murder': fact('E31:' + pc.killer + ':' + pc.vic, pc.killer, 8, 'E31', -1, 0, { refVic: pc.vic, lrIfWolf: 0.3 }); break;
      case 'death': {
        if (m.revealed.has(pc.subj)) break;
        m.revealed.set(pc.subj, pc.camp === 'loups' ? 'loups' : 'village'); m.version++;
        this.trace.push(t, 'mort', pc.subj + ' (' + pc.camp + ')');
        if (!pc.night) break;
        m.nightDeaths.push({ subj: pc.subj, zone: pc.zone, day: pc.day });
        // E10 : vu dans la zone du meurtre cette nuit-là ; E11 : parti vers cette zone cette nuit-là
        for (const [id] of m.seen) if (id !== pc.subj && m.seenInZoneAtNight(id, pc.zone, pc.day)) fact('E10:' + id + ':' + pc.day, id, 1.8, 'E10');
        for (const d of m.departures) if (d.night && d.day === pc.day && d.to === pc.zone && d.subj !== pc.subj) fact('E11:' + d.subj + ':' + pc.day, d.subj, 1.6, 'E11');
        break;
      }
      case 'left': m.noteDeparture({ subj: pc.subj, from: pc.from, to: pc.to, t, day, night: ctx.night }); break;
      case 'accuse':
        m.noteSaid({ speaker: pc.speaker, target: pc.target, kind: 'accuse', day, t });
        if (pc.target === me && !ctx.selfIsWolf) fact('lie:' + pc.speaker, pc.speaker, LIE_LR[pc.basis], 'E52');
        else fact('acc:' + pc.speaker + ':' + pc.target, pc.target, ACCUSE_LR[pc.basis], pc.basis === 'vague' ? 'E60' : 'E30', pc.speaker);
        break;
      case 'vouch':
        m.noteSaid({ speaker: pc.speaker, target: pc.target, kind: 'vouch', day, t });
        fact('vouch:' + pc.speaker + ':' + pc.target, pc.target, 0.8, 'vouch', pc.speaker);
        break;
      case 'seerClaim':
        m.noteSaid({ speaker: pc.speaker, target: pc.target, kind: 'seer', camp: pc.camp, day, t });
        fact('E50:' + pc.speaker, pc.speaker, 0.6, 'E50');
        if (pc.target >= 0 && pc.camp) {
          if (pc.target === me && pc.camp === 'loups' && !ctx.selfIsWolf) fact('E52:' + pc.speaker, pc.speaker, 20, 'E52');
          else fact('seer:' + pc.speaker + ':' + pc.target, pc.target, 1, 'E50', pc.speaker, pc.camp === 'loups' ? 1 : -1);
        }
        break;
      case 'confess': fact('conf:' + pc.speaker, pc.speaker, 20, 'aveu'); break;
      case 'vote': m.noteVote(pc.day, pc.voter, pc.target); break;
      case 'vision': fact('E02:' + pc.subj, pc.subj, 1, 'E02', -1, pc.camp === 'loups' ? 1 : -1); break;
      case 'cry':
        m.cries.push({ zone: pc.zone, t, day }); if (m.cries.length > 10) m.cries.shift();
        this.pendingCry = { zone: pc.zone, t };
        this.trace.push(t, 'cri', 'entendu en zone ' + pc.zone);
        break;
    }
  }

  /** remet les croyances à jour (paresseux : ne recalcule que si la mémoire ou les vivants ont changé) */
  sync(s: Senses): Beliefs {
    const pub = s.publicInfo;
    if (!this.beliefs) this.beliefs = new Beliefs(pub.playersTotal);
    this.beliefs.update(this.mem, { selfId: this.id, selfIsWolf: s.myRole === 'loup', n: pub.playersTotal, alive: pub.alive, wolvesTotal: pub.wolvesTotal, packMates: s.packMates });
    return this.beliefs;
  }

  /** une délibération : on regarde autour de soi, on note qui est où, on écoute son intuition (A4) */
  deliberate(s: Senses, oracle: Oracle): null {
    this.deliberations++;
    const me = s.self(), t = s.now, night = s.phase === 'night';
    if (s.phase !== this.lastPhase) {
      this.trace.push(t, 'phase', s.phase + ' (jour ' + s.dayNum + ')');
      if (this.lastPhase === 'night') this.endOfNight(s.dayNum - 1);
      if (night) { this.nightObs.clear(); this.nightTicks = 0; }
      this.lastPhase = s.phase;
    }
    if (me.inTransit) {
      if (this.lastZone !== -1) { this.trace.push(t, 'trajet', 'vers la zone ' + me.dest); this.lastZone = -1; this.lastSeen = ''; }
      return null;
    }
    if (me.zone !== this.lastZone) { this.trace.push(t, 'zone', 'arrive en zone ' + me.zone); this.lastZone = me.zone; }
    const seen = s.visiblePlayers().map((p) => p.id), roster = oracle.zoneRoster(this.id, me.zone);
    const here = roster.length ? roster : seen;
    const key = here.join(',');
    if (key !== this.lastSeen) {
      const names = s.publicInfo.names;
      this.trace.push(t, 'présences', key ? key.split(',').map((i) => names[+i]).join(', ') : 'personne');
      this.lastSeen = key;
    }
    for (const id of here) this.mem.noteSeen(id, me.zone, t, s.dayNum, night);
    if (me.form === 'wolf') { const pack = s.packMates; for (const id of here) if (!pack.includes(id)) this.exposedTo.add(id); }
    if (night) { this.nightTicks++; for (const id of here) this.nightObs.set(id, (this.nightObs.get(id) || 0) + 1); }
    // A4 : intuition, au plus quelques fois par jour, sur les gens qu'on croise
    if (s.myRole !== 'loup' && oracle.enabled('A4')) {
      if (this.hunchDay !== s.dayNum) { this.hunchDay = s.dayNum; this.hunchesToday = 0; this.hunched.clear(); }
      const h = aiCfg.hunch;
      for (const id of here) {
        if (this.hunchesToday >= h.perDay || this.hunched.has(id)) continue;
        this.hunched.add(id);
        if (!oracle.rngOf(this.id).chance(h.chance)) continue;
        const lr = oracle.hunch(this.id, id);
        this.hunchesToday++;
        this.mem.addFact({ id: 'E70:' + id + ':' + s.dayNum, subj: id, lr, cert: 0, src: -1, code: 'E70', t, day: s.dayNum });
        this.trace.push(t, 'intuition', id + (lr > 1 ? ' louche' : ' rassurant'));
      }
    }
    return null;
  }

  /** E13 : ceux qui ont passé presque toute la nuit avec moi, en groupe, alors qu'un meurtre a eu lieu ailleurs */
  private endOfNight(night: number): void {
    if (this.nightTicks < 5) return;
    const deaths = this.mem.nightDeaths.filter((d) => d.day === night);
    const myZone = this.lastZone;
    if (!deaths.length || deaths.some((d) => d.zone === myZone)) return;
    const stayed = [...this.nightObs].filter(([, c]) => c >= 0.75 * this.nightTicks).map(([id]) => id);
    if (stayed.length < 2) return;
    for (const id of stayed) this.mem.addFact({ id: 'E13:' + id + ':' + night, subj: id, lr: 0.6, cert: 0, src: -1, code: 'E13', t: 0, day: night + 1 });
  }
}
