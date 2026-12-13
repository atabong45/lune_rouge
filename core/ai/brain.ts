// Cerveau d'un bot. Étape 0 : il observe seulement (perception par la façade, trace des changements)
// et ne décide encore rien ; les décisions restent celles de core/rules.ts et de ZoneSim.
// Les couches suivantes (mémoire, croyances, décision…) s'y brancheront aux étapes 1 à 5.
import type { Oracle } from './oracle';
import type { Senses } from './senses';
import { TraceRing } from './debug/trace';

export type BrainMode = 'observe';

export class Brain {
  readonly trace: TraceRing;
  mode: BrainMode = 'observe';
  deliberations = 0;
  private lastZone = -2;
  private lastPhase = '';
  private lastSeen = '';

  constructor(readonly id: number, traceSize: number) { this.trace = new TraceRing(traceSize); }

  /** une délibération : en mode observation, on lit ce que le bot perçoit et on note ce qui a changé */
  deliberate(s: Senses, oracle: Oracle): null {
    this.deliberations++;
    const me = s.self(), t = s.now;
    if (s.phase !== this.lastPhase) { this.trace.push(t, 'phase', s.phase + ' (jour ' + s.dayNum + ')'); this.lastPhase = s.phase; }
    if (me.inTransit) {
      if (this.lastZone !== -1) { this.trace.push(t, 'trajet', 'vers la zone ' + me.dest); this.lastZone = -1; this.lastSeen = ''; }
      return null;
    }
    if (me.zone !== this.lastZone) { this.trace.push(t, 'zone', 'arrive en zone ' + me.zone); this.lastZone = me.zone; }
    const seen = s.visiblePlayers().map((p) => p.id), roster = oracle.zoneRoster(this.id, me.zone);
    const key = (roster.length ? roster : seen).join(',');
    if (key !== this.lastSeen) {
      const names = s.publicInfo.names;
      this.trace.push(t, 'présences', key ? key.split(',').map((i) => names[+i]).join(', ') : 'personne');
      this.lastSeen = key;
    }
    return null;
  }
}
