// Croyances : probabilité que chaque joueur soit un loup (docs/AI_DESIGN.md §6).
// - log-odds : chaque indice ajoute ln(LR) ; un indice n'est compté qu'une fois (id du fait) ;
// - les indices rapportés par un autre joueur pèsent selon sa crédibilité : LR_eff = 1 + (LR − 1) × cred_eff ;
// - normalisation : les probabilités des inconnus somment au nombre de loups restants W.
// On recalcule tout à partir de la mémoire quand elle a changé : ça permet de revenir sur un indice
// (une source qui se révèle menteuse perd son poids après coup) et ça reste très bon marché (N ≤ 30).
import type { Memory } from './memory';
import type { Mind } from './mind';

export interface BeliefInput {
  selfId: number; selfIsWolf: boolean; n: number;
  alive: readonly number[]; wolvesTotal: number; packMates: readonly number[];
  /** jour en cours (pour l'oubli) et personnalité/niveau du bot ; sans eux, raisonnement parfait */
  day?: number; mind?: Mind;
}

/** indices de recoupement des lieux, ignorés au niveau Facile */
const CROSS = new Set(['E10', 'E11', 'E13', 'E20', 'E21', 'E53']);

const P_MIN = 0.02, P_MAX = 0.98;
const sig = (x: number): number => 1 / (1 + Math.exp(-x));

export class Beliefs {
  readonly p: Float64Array;
  readonly L: Float64Array;
  readonly cert: Int8Array;
  readonly cred: Float64Array;
  /** suspicion publique : accusations entendues et votes (pour suivre la table) */
  readonly pub: Float64Array;
  private ver = -1;
  private aliveKey = '';

  constructor(readonly n: number) {
    this.p = new Float64Array(n); this.L = new Float64Array(n); this.cert = new Int8Array(n);
    this.cred = new Float64Array(n).fill(0.5); this.pub = new Float64Array(n);
  }

  /** remet les croyances à jour si la mémoire ou la liste des vivants a changé */
  update(mem: Memory, inp: BeliefInput): void {
    const key = inp.alive.join(',') + '|' + (inp.day ?? 0);
    if (mem.version === this.ver && key === this.aliveKey) return;
    this.ver = mem.version; this.aliveKey = key;
    const { n, L, cert, cred, pub } = this;
    const md = inp.mind, lv = md?.L, today = inp.day ?? 0;
    // oubli : un indice perd la moitié de son poids tous les `memoryDays` jours
    const half = lv && lv.memoryDays > 0 ? lv.memoryDays : 0;
    const w = (day: number): number => (half ? Math.pow(0.5, Math.max(0, today - day) / half) : 1);
    const cross = lv ? lv.cross : 1, judge = lv ? lv.judge : 1;
    // méfiance : les indices à charge qu'on a vus soi-même pèsent plus ou moins lourd
    const susp = md ? 0.7 + 0.6 * md.traits.suspicion : 1;
    L.fill(0); cert.fill(0); pub.fill(0); cred.fill(md ? 0.3 + 0.4 * md.traits.credulity : 0.5);
    for (const [id, camp] of mem.revealed) cert[id] = camp === 'loups' ? 1 : -1;
    for (const s of mem.said) if (s.kind === 'accuse') pub[s.target] += 1; else if (s.kind === 'vouch') pub[s.target] -= 0.5;
    if (inp.selfIsWolf) {
      // un loup connaît sa meute ; les autres sont des villageois (son modèle « persona » viendra à l'étape 4)
      for (let j = 0; j < n; j++) if (!cert[j]) cert[j] = -1;
      cert[inp.selfId] = 1; for (const m of inp.packMates) cert[m] = 1;
      this.finish(inp); return;
    }
    cert[inp.selfId] = -1;
    // crédibilité : un alibi ou un témoignage vérifié rassure, un mensonge démasqué ruine la parole de l'orateur
    if (cross >= 0.5) for (const c of mem.locClaims) if (c.verdict === 'confirmé') cred[c.speaker] = Math.max(cred[c.speaker], 0.65);
    if (cross >= 0.5) for (const c of mem.locClaims) if (c.verdict === 'contredit') cred[c.speaker] = 0.15;
    // deux Voyantes annoncées : l'une ment, la parole de chacune vaut moins tant qu'une vision n'est pas vérifiée
    const seers = new Set<number>();
    for (const s of mem.said) if (s.kind === 'seer') seers.add(s.speaker);
    if (seers.size >= 2) for (const id of seers) cred[id] = Math.min(cred[id], 0.3);
    // crédibilité des sources : visions de voyante vérifiées ou démenties par les rôles révélés
    for (const s of mem.said) {
      if (s.kind !== 'seer' || s.target < 0 || !s.camp) continue;
      const truth = mem.revealed.get(s.target);
      if (!truth) continue;
      cred[s.speaker] = truth === s.camp ? Math.max(cred[s.speaker], 0.95) : 0;
    }
    // 1er passage : ses propres observations
    for (const f of mem.facts.values()) {
      if (f.src >= 0) continue;
      const cw = CROSS.has(f.code) ? cross : 1;
      if (!cw) continue;
      if (f.cert) { if (!cert[f.subj] || f.cert === 1) cert[f.subj] = f.cert; continue; }
      const lr = f.refVic !== undefined && f.lrIfWolf !== undefined && mem.revealed.get(f.refVic) === 'loups' ? f.lrIfWolf : f.lr;
      L[f.subj] += Math.log(lr) * w(f.day) * cw * (lr > 1 ? susp : 1);
    }
    // comportements jugés après coup, quand les rôles se révèlent (E40 à E44, E51, E52)
    if (judge) for (const [d, m] of mem.votes) for (const [voter, target] of m) {
      const c = mem.revealed.get(target);
      if (c) L[voter] += Math.log(c === 'village' ? 1.4 : 0.7) * w(d) * judge;
    }
    const once = new Set<string>();
    for (const s of judge ? mem.said : []) {
      const jw = judge * w(s.day);
      const c = s.target >= 0 ? mem.revealed.get(s.target) : undefined;
      if (!c) continue;
      const k = s.kind + ':' + s.speaker + ':' + s.target;
      if (once.has(k)) continue;
      once.add(k);
      if (s.kind === 'accuse') L[s.speaker] += Math.log(c === 'loups' ? 0.5 : 1.3) * jw;
      else if (s.kind === 'vouch') L[s.speaker] += Math.log(c === 'loups' ? 2.5 : 0.85) * jw;
      else if (s.kind === 'seer' && s.camp) L[s.speaker] += Math.log(c === s.camp ? 0.3 : 20);
    }
    this.finish(inp);
    // 2e passage : ce que disent les autres, pondéré par la crédibilité (et par le soupçon sur la source)
    for (const f of mem.facts.values()) {
      const cw = CROSS.has(f.code) ? cross : 1;
      if (f.src < 0 || !cw) continue;
      const ce = cert[f.src] === 1 ? 0 : cert[f.src] === -1 ? cred[f.src] : cred[f.src] * (1 - this.p[f.src]);
      if (f.cert) { if (ce >= 0.9 && !cert[f.subj]) cert[f.subj] = f.cert; else L[f.subj] += f.cert * Math.log(1 + 19 * ce); continue; }
      const lr = f.lr >= 1 ? 1 + (f.lr - 1) * ce : 1 - (1 - f.lr) * ce;
      L[f.subj] += Math.log(Math.max(0.05, lr)) * w(f.day) * cw;
    }
    this.finish(inp);
  }

  /** normalisation : fixe les certitudes, puis ajuste les cotes des inconnus pour que la somme fasse W */
  private finish(inp: BeliefInput): void {
    const { p, L, cert } = this, alive = new Set(inp.alive);
    let wolvesLeft = inp.wolvesTotal, known = 0;
    const unknown: number[] = [];
    for (let j = 0; j < this.n; j++) {
      if (cert[j] === 1 && !alive.has(j)) wolvesLeft--;
      if (!alive.has(j)) { p[j] = 0; continue; }
      if (cert[j] === 1) { p[j] = 1; known++; } else if (cert[j] === -1) p[j] = 0; else unknown.push(j);
    }
    const target = Math.max(0, wolvesLeft - known);
    if (!unknown.length) return;
    if (target <= 0) { for (const j of unknown) p[j] = P_MIN; return; }
    if (target >= unknown.length) { for (const j of unknown) p[j] = P_MAX; return; }
    let lo = -30, hi = 30;
    for (let it = 0; it < 40; it++) {
      const c = (lo + hi) / 2;
      let s = 0; for (const j of unknown) s += sig(L[j] + c);
      if (s > target) hi = c; else lo = c;
    }
    const c = (lo + hi) / 2;
    for (const j of unknown) p[j] = Math.min(P_MAX, Math.max(P_MIN, sig(L[j] + c)));
  }

  /** les k joueurs les plus suspects (hors certitudes d'innocence) */
  top(k: number, alive: readonly number[], except: number): { id: number; p: number }[] {
    return alive.filter((j) => j !== except && this.cert[j] !== -1).map((j) => ({ id: j, p: this.p[j] })).sort((a, b) => b.p - a.p || a.id - b.id).slice(0, k);
  }
}
