// Rendu des actes de parole en phrases (docs/AI_DESIGN.md §12.3), à partir de templates.json.
// Le ton dépend de la certitude (« aucun doute » au-delà de 0,85, « louche » de 0,5 à 0,85, « rien de solide » sinon)
// et la tournure de la personnalité du bot (bavard, sec, prudent).
import T from './templates.json';
import type { Rng } from '../rng';
import type { Evidence, SpeechAct, When } from './acts';

export type Personality = 'bavard' | 'sec' | 'prudent';
export const PERSONALITIES: readonly Personality[] = ['bavard', 'sec', 'prudent'];

export interface RenderCtx {
  names: readonly string[];
  zones: readonly string[];
  pers: Personality;
  rng: Rng;
  /** jour et moment où l'on parle (pour dire « cette nuit » ou « la nuit dernière ») */
  dayNum: number;
  night: boolean;
}
/** à qui on répond, à qui on parle */
export interface RenderExtra { s?: number; to?: number; self?: number }

type Node = string[] | { [k: string]: Node };
const TPL = T as unknown as { [k: string]: Node };

const FEM = new Set(['plaine', 'savane', 'prairie', 'forêt', 'sylve', 'toundra']);
const PLU = new Set(['dunes', 'roches', 'neiges', 'monts', 'pics']);
/** « au Lac de Kribi », « à la Forêt de Ndé », « aux Dunes d'Ekang », « au Village » */
export function aZone(name: string): string {
  if (/^le /i.test(name)) return 'au ' + name.slice(3);
  if (/^la /i.test(name)) return 'à la ' + name.slice(3);
  const w = name.split(' ')[0].toLowerCase();
  if (PLU.has(w)) return 'aux ' + name;
  if (/^[aeiouyéèêh]/i.test(w)) return 'à l\'' + name;
  return FEM.has(w) ? 'à la ' + name : 'au ' + name;
}
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** « cette nuit » / « la nuit dernière »… pour une nuit donnée (jour `day`), vue d'aujourd'hui */
export function nightWord(day: number, ctx: { dayNum: number; night: boolean }): string {
  const back = ctx.dayNum - day - (ctx.night ? 0 : 1);
  return back <= 0 ? 'cette nuit' : back === 1 ? 'la nuit d\'avant' : 'l\'autre nuit';
}
export function whenWord(w: When): string { return (T.when as Record<string, string>)[w]; }

function pick(node: Node | undefined, ctx: RenderCtx): string {
  if (!node) return '';
  if (Array.isArray(node)) return node.length ? ctx.rng.pick(node) : '';
  const sub = node[ctx.pers] ?? node.all ?? Object.values(node)[0];
  return pick(sub, ctx);
}

function fill(tpl: string, v: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (v[k] !== undefined) return v[k];
    const low = k[0].toLowerCase() + k.slice(1);
    if (v[low] !== undefined) return cap(v[low]);
    return m;
  }).replace(/\s+([,.])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

function vars(ctx: RenderCtx, o: { t?: number; s?: number; to?: number; v?: number; z?: number; src?: number; when?: string }): Record<string, string> {
  const n = (i?: number): string | undefined => (i !== undefined && i >= 0 ? ctx.names[i] : undefined);
  const out: Record<string, string> = {};
  const put = (k: string, val: string | undefined): void => { if (val !== undefined) out[k] = val; };
  put('t', n(o.t)); put('s', n(o.s)); put('to', n(o.to)); put('v', n(o.v)); put('src', n(o.src));
  if (o.z !== undefined && o.z >= 0) { put('z', ctx.zones[o.z]); put('az', aZone(ctx.zones[o.z])); }
  put('when', o.when ?? '');
  return out;
}

/** une phrase pour un indice (évidence de l'accusation, ou raison d'un désaccord) */
export function evidenceText(e: Evidence, ctx: RenderCtx, group: 'evidence' | 'reason' = 'evidence'): string {
  const node = (TPL[group] as { [k: string]: Node })[e.code];
  if (!node) return '';
  const when = e.day !== undefined ? nightWord(e.day, ctx) : '';
  return cap(fill(pick(node, ctx), vars(ctx, { t: e.subj, v: e.vic, z: e.zone, src: e.src, when })));
}

/** ton d'une accusation selon la certitude */
export function toneOf(p: number): 'sure' | 'louche' | 'faible' { return p > 0.85 ? 'sure' : p >= 0.5 ? 'louche' : 'faible'; }

/** texte d'un acte de parole ; chaîne vide si rien à dire */
export function render(act: SpeechAct, ctx: RenderCtx, ex: RenderExtra = {}): string {
  const g = (k: string): Node | undefined => TPL[k];
  const sub = (k: string, kk: string): Node | undefined => (TPL[k] as { [x: string]: Node } | undefined)?.[kk];
  const F = (tpl: string, o: Parameters<typeof vars>[1]): string => cap(fill(tpl, vars(ctx, { s: ex.s, to: ex.to, ...o })));
  switch (act.k) {
    case 'accuse': {
      const open = F(pick(sub('accuse', toneOf(act.strength)), ctx), { t: act.target });
      const ev = act.evidence.slice(0, 2).map((e) => evidenceText(e, ctx)).filter(Boolean);
      return [open, ...ev].join(' ');
    }
    case 'defend': {
      if (act.target === ex.self) return F(pick(g('defend'), ctx), {}) + (act.reason ? ' ' + evidenceText(act.reason, ctx, 'reason') : '');
      const base = F(pick(g('vouch'), ctx), { t: act.target });
      return act.reason ? base + ' ' + evidenceText(act.reason, ctx, 'reason') : base;
    }
    case 'claimLocation': {
      const night = act.when === 'tonight' || act.when === 'lastNight';
      return F(pick(sub('claimLocation', night ? 'night' : 'day'), ctx), { z: act.zone, when: whenWord(act.when) });
    }
    case 'askLocation':
      return F(pick(sub('askLocation', act.target >= 0 ? 'one' : 'all'), ctx), { t: act.target, when: whenWord(act.when) });
    case 'reportSeen': return F(pick(g('reportSeen'), ctx), { t: act.who, z: act.zone, when: whenWord(act.when) });
    case 'agree': case 'disagree': {
      const st = act.stance || 'accuse', o = { s: act.with, t: act.about, z: act.zone, when: act.when ? whenWord(act.when) : '' };
      if (act.reason) {
        // la raison charge `about` quand on approuve une accusation ou qu'on conteste une défense, et le blanchit sinon
        const against = (act.k === 'agree') === (st === 'accuse');
        const lead = act.k === 'agree' ? F(pick(sub('agree', 'reason'), ctx), o) : F(pick(sub('disagree', st === 'defend' ? 'defend' : 'accuse'), ctx), o);
        return lead + ' ' + evidenceText(act.reason, ctx, against ? 'evidence' : 'reason');
      }
      if (act.k === 'disagree' && st === 'accuse') return F(pick(sub('reason', 'none'), ctx), o);
      if (act.k === 'disagree' && st === 'report' && act.about === ex.self) return F(pick(sub('disagree', 'reportMe'), ctx), o);
      return F(pick(sub(act.k, st || 'accuse'), ctx), o);
    }
    case 'revealVision': return F(pick(sub('seer', act.camp === 'loups' ? 'wolf' : 'clear'), ctx), { t: act.target });
    case 'greet': return F(pick(g('greet'), ctx), { to: act.to });
    case 'clarify': return F(pick(g('clarify'), ctx), { to: act.to });
    case 'askInfo': return F(pick(g('noInfo'), ctx), {});
    case 'ambient': return F(pick(g('ambient'), ctx), {});
    default: return '';
  }
}

/** phrase toute faite d'une rubrique (réponses courtes : aide, rôle annoncé, contradiction…) */
export function phrase(path: string, ctx: RenderCtx, o: { t?: number; s?: number; to?: number; z?: number; when?: string } = {}): string {
  let node: Node | undefined = TPL as unknown as Node;
  for (const k of path.split('.')) node = node && !Array.isArray(node) ? node[k] : undefined;
  return node ? cap(fill(pick(node, ctx), vars(ctx, o))) : '';
}
