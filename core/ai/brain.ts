// Cerveau d'un bot (docs/AI_DESIGN.md §4 à §6).
// Étape 1 : il perçoit (façade + observations envoyées par core/rules.ts), se souvient (memory.ts)
// et croit (beliefs.ts). Les décisions sont prises dans decide.ts à partir de ces croyances.
import type { Oracle } from './oracle';
import type { Senses } from './senses';
import type { Percept, Verdict } from './percepts';
import aiCfg from './config/ai.json';
import { TraceRing } from './debug/trace';
import { Memory, periodKey } from './memory';
import { Beliefs } from './beliefs';
import { levelCfg, PROFILES, type Mind } from './mind';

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
  /** pour un loup : villageois flairés par zone pendant une nuit (A3), le plus haut relevé ; sert à choisir un faux alibi */
  readonly scent = new Map<number, Map<number, number>>();
  noteScent(night: number, readings: readonly { zone: number; villagers: number }[]): void {
    let m = this.scent.get(night);
    if (!m) { m = new Map(); this.scent.set(night, m); if (this.scent.size > 3) this.scent.delete(this.scent.keys().next().value as number); }
    for (const r of readings) m.set(r.zone, Math.max(m.get(r.zone) ?? 0, r.villagers));
  }
  /** pour un loup : ceux qui l'ont vu sous sa forme de loup (il les voyait aussi) */
  readonly exposedTo = new Set<number>();

  /** personnalité et niveau (mind.ts) ; par défaut, Normal et un profil moyen */
  mind: Mind = { level: 1, L: levelCfg(1, 12), profile: 'prudent', traits: PROFILES.prudent };

  constructor(readonly id: number, traceSize: number) { this.trace = new TraceRing(traceSize); }

  /** une observation transmise par les règles du jeu ; on ne garde que ce qui sert au raisonnement */
  observe(pc: Percept, ctx: { t: number; day: number; night: boolean; selfIsWolf: boolean; oracle?: Oracle }): Verdict | void {
    const m = this.mem, me = this.id, { t, day } = ctx;
    const fact = (id: string, subj: number, lr: number, code: string, src = -1, cert: -1 | 0 | 1 = 0, extra: { refVic?: number; lrIfWolf?: number; zone?: number } = {}): void => {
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
        for (const [id] of m.seen) if (id !== pc.subj && m.seenInZoneAtNight(id, pc.zone, pc.day)) fact('E10:' + id + ':' + pc.day, id, 1.8, 'E10', -1, 0, { refVic: pc.subj, zone: pc.zone });
        for (const d of m.departures) if (d.night && d.day === pc.day && d.to === pc.zone && d.subj !== pc.subj) fact('E11:' + d.subj + ':' + pc.day, d.subj, 1.6, 'E11', -1, 0, { refVic: pc.subj, zone: pc.zone });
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
      case 'vision': fact('E02:' + pc.subj, pc.subj, pc.camp === 'loups' ? aiCfg.visionLR : 1 / aiCfg.visionLR, 'E02'); break;     // indice fort, plus une certitude (fausse vision possible)
      case 'cry':
        m.cries.push({ zone: pc.zone, t, day }); if (m.cries.length > 10) m.cries.shift();
        this.pendingCry = { zone: pc.zone, t };
        this.trace.push(t, 'cri', 'entendu en zone ' + pc.zone);
        break;
      case 'locClaim': return this.checkClaim(pc.speaker, pc.speaker, pc.zone, pc.day, pc.night, t, ctx.oracle);
      case 'seenReport': return this.checkClaim(pc.speaker, pc.who, pc.zone, pc.day, pc.night, t, ctx.oracle);
    }
  }

  /** vérifie « `who` était en zone `zone` pendant la période », dit par `speaker` (§12.5) :
   *  confirmé si j'y étais et l'y ai vu, contredit si j'y étais longtemps sans l'y voir (ou si je l'ai vu ailleurs),
   *  sinon invérifiable ; l'avantage A5 tranche alors une fois sur deux. */
  private checkClaim(speaker: number, who: number, zone: number, day: number, night: boolean, t: number, oracle?: Oracle): Verdict {
    const m = this.mem, me = this.id, P = periodKey(day, night), report = speaker !== who;
    if (speaker === me) return '?';
    const mine = m.ticks(P, me), here = m.ticks(P, me, zone);
    let v: Verdict = '?';
    if (who === me) v = mine >= 2 ? (here > 0 ? 'confirmé' : 'contredit') : '?';
    else if (mine >= 3) {
      const sawThere = m.ticks(P, who, zone), sawElse = m.ticks(P, who) - sawThere;
      if (sawThere > 0) v = 'confirmé';
      else if (here >= 3 && here >= 0.6 * mine) v = 'contredit';
      else if (sawElse >= 3 && sawElse >= 0.6 * mine) v = 'contredit';
    }
    let a5 = 0;
    if (v === '?' && who !== me && oracle && oracle.enabled('A5')) {
      a5 = oracle.claimCheck(me, who, { zone, day, night });
      if (a5 < 1) v = 'confirmé'; else if (a5 > 1) v = 'contredit';
    }
    m.noteLocClaim({ speaker, zone, period: P, t, verdict: v, who });
    const tag = (report ? 'témoignage de ' + speaker + ' sur ' + who : 'alibi de ' + speaker) + ' en zone ' + zone + ' : ' + v;
    this.trace.push(t, 'alibi', tag);
    if (report) {
      // témoignage : faux, c'est l'orateur qui ment ; vrai et sur le lieu d'un meurtre, c'est un indice contre `who`
      if (v === 'contredit') { if (m.addFact({ id: 'E53:' + speaker + ':' + who + ':' + P, subj: speaker, lr: who === me ? 3.0 : 2.0, cert: 0, src: -1, code: 'E53', t, day, zone })) return v; }
      else if (night && who !== me && m.nightDeaths.some((d) => d.day === day && d.zone === zone && d.subj !== who)) {
        const vic = m.nightDeaths.find((d) => d.day === day && d.zone === zone)?.subj;
        m.addFact({ id: 'E10:' + who + ':' + day + (v === 'confirmé' ? '' : ':' + speaker), subj: who, lr: 1.8, cert: 0, src: v === 'confirmé' ? -1 : speaker, code: 'E10', t, day, zone, refVic: vic });
      }
      return v;
    }
    if (v === 'contredit') m.addFact({ id: 'E20:' + speaker + ':' + P, subj: speaker, lr: a5 > 1 ? a5 : 4.0, cert: 0, src: -1, code: 'E20', t, day, zone });
    else if (v === 'confirmé') m.addFact({ id: 'E21:' + speaker + ':' + P, subj: speaker, lr: 0.7, cert: 0, src: -1, code: 'E21', t, day, zone });
    return v;
  }

  /** remet les croyances à jour (paresseux : ne recalcule que si la mémoire ou les vivants ont changé) */
  sync(s: Senses): Beliefs {
    const pub = s.publicInfo;
    if (!this.beliefs) this.beliefs = new Beliefs(pub.playersTotal);
    this.beliefs.update(this.mem, { selfId: this.id, selfIsWolf: s.myRole === 'loup', n: pub.playersTotal, alive: pub.alive, wolvesTotal: pub.wolvesTotal, packMates: s.packMates, day: s.dayNum, mind: this.mind });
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
    // attention : un bot distrait ne remarque pas tout le monde à chaque coup d'œil
    const att = this.mind.L.attention, ar = att < 1 ? oracle.attentionOf(this.id) : null;
    const noticed = ar ? here.filter(() => ar() < att) : here;
    for (const id of noticed) this.mem.noteSeen(id, me.zone, t, s.dayNum, night);
    // présences de la période (pour vérifier les alibis) : soi-même compris
    const P = periodKey(s.dayNum, night);
    this.mem.notePresence(P, this.id, me.zone);
    for (const id of noticed) this.mem.notePresence(P, id, me.zone);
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
    for (const id of stayed) this.mem.addFact({ id: 'E13:' + id + ':' + night, subj: id, lr: 0.6, cert: 0, src: -1, code: 'E13', t: 0, day: night + 1, zone: myZone });
  }
}
