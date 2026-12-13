// Trace des décisions : un petit anneau par bot, lisible par un humain (docs/AI_DESIGN.md §17.5).
// Ne coûte presque rien : on écrit une ligne seulement quand quelque chose change.

export interface TraceLine { t: number; kind: string; text: string }

export class TraceRing {
  private lines: TraceLine[] = [];
  private head = 0;
  constructor(readonly size: number) {}
  push(t: number, kind: string, text: string): void {
    const l = { t: Math.round(t * 100) / 100, kind, text };
    if (this.lines.length < this.size) this.lines.push(l);
    else { this.lines[this.head] = l; this.head = (this.head + 1) % this.size; }
  }
  /** les lignes, de la plus ancienne à la plus récente */
  all(): TraceLine[] { return this.lines.length < this.size ? this.lines.slice() : this.lines.slice(this.head).concat(this.lines.slice(0, this.head)); }
  get length(): number { return this.lines.length; }
}

export function formatTrace(id: number, lines: readonly TraceLine[]): string {
  return lines.map((l) => '[bot ' + id + ' · ' + l.t.toFixed(2) + ' s] ' + l.kind + ' : ' + l.text).join('\n');
}
