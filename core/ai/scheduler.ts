// Ordonnanceur de l'IA (docs/AI_DESIGN.md §15.3).
// - décalage : chaque bot délibère à une phase qui dépend de son identifiant, pour lisser la charge ;
// - budget en unités de travail déterministes (nombre de délibérations par pas), jamais en millisecondes :
//   le déroulement d'une partie ne dépend donc pas de la vitesse de la machine ;
// - un bot retardé par le budget passe en tête au pas suivant (on sert d'abord les plus en retard).

export class AIScheduler {
  private due = new Map<number, number>();
  /** délibérations reportées au pas suivant faute de budget (pour la simulation) */
  deferred = 0;

  constructor(readonly period: number, readonly maxPerStep: number) {}

  /** décalage propre au bot, entre 0 et la période (suite de Weyl : bien réparti quel que soit le nombre de bots) */
  offset(id: number): number { return ((id * 0.6180339887) % 1) * this.period; }

  forget(id: number): void { this.due.delete(id); }

  /** bots qui délibèrent à ce pas, dans un ordre fixe (retard d'abord, puis identifiant) */
  pick(now: number, ids: readonly number[]): number[] {
    const ready: [number, number][] = [];
    for (const id of ids) {
      let d = this.due.get(id);
      if (d === undefined) { d = now + this.offset(id); this.due.set(id, d); }
      if (d <= now) ready.push([d, id]);
    }
    ready.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out: number[] = [];
    for (let i = 0; i < ready.length; i++) {
      const [d, id] = ready[i];
      if (out.length >= this.maxPerStep) { this.deferred++; continue; }
      out.push(id);
      // prochaine échéance : on garde la phase du bot, sans accumuler de retard
      let next = d + this.period;
      if (next <= now) next += Math.ceil((now - next) / this.period + 1e-9) * this.period;
      this.due.set(id, next);
    }
    return out;
  }
}
