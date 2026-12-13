// Indices qu'un bot peut citer (docs/AI_DESIGN.md §12.3) : on classe ce qui pèse contre (ou pour) un joueur
// par ln(LR) × confiance, et on garde les deux plus lourds pour la phrase. Tout vient de la mémoire du bot.
import type { Brain } from '../brain';
import type { Evidence } from './acts';

/** indices contre `target`, du plus lourd au plus léger ; `used` : indices déjà cités (on les relègue) */
export function evidenceAgainst(brain: Brain, target: number, used?: ReadonlySet<string>): Evidence[] {
  const m = brain.mem, out: Evidence[] = [];
  const add = (e: Evidence): void => { if (used && e.key && used.has(e.key)) e.w *= 0.4; out.push(e); };
  let rumor: Evidence | null = null;
  for (const f of m.facts.values()) {
    if (f.subj !== target) continue;
    if (f.src < 0) {
      if (f.code === 'E02' || f.code === 'E21' || f.code === 'E13' || f.code === 'E14') continue;
      if (f.cert === 1) { add({ code: f.code, subj: target, w: 5, key: f.id }); continue; }
      if (f.cert || f.lr <= 1.05) continue;
      const lr = f.refVic !== undefined && f.lrIfWolf !== undefined && m.revealed.get(f.refVic) === 'loups' ? f.lrIfWolf : f.lr;
      if (lr <= 1.05) continue;
      add({ code: f.code === 'E60' ? 'E70' : f.code, subj: target, zone: f.zone, vic: f.refVic, day: f.day, w: Math.log(lr), key: f.id });
    } else if (f.lr > 1.05 || f.cert === 1) {
      const w = (f.cert === 1 ? 1.5 : Math.log(f.lr)) * 0.5;
      if (!rumor || w > rumor.w) rumor = { code: 'R', subj: target, src: f.src, w, key: f.id };
    }
  }
  if (rumor) add(rumor);
  // comportements jugés après coup (rôles révélés)
  for (const [day, votes] of m.votes) {
    const tg = votes.get(target);
    if (tg !== undefined && tg >= 0 && m.revealed.get(tg) === 'village') add({ code: 'V40', subj: target, vic: tg, day, w: Math.log(1.4), key: 'V40:' + target + ':' + tg });
  }
  const once = new Set<string>();
  for (const s of m.said) {
    if (s.speaker !== target || s.target < 0) continue;
    const c = m.revealed.get(s.target), k = s.kind + ':' + s.target;
    if (!c || once.has(k)) continue;
    once.add(k);
    if (s.kind === 'vouch' && c === 'loups') add({ code: 'S42', subj: target, vic: s.target, w: Math.log(2.5), key: 'S42:' + target + ':' + s.target });
    else if (s.kind === 'accuse' && c === 'village') add({ code: 'S44', subj: target, vic: s.target, w: Math.log(1.3), key: 'S44:' + target + ':' + s.target });
    else if (s.kind === 'seer' && s.camp && c !== s.camp) add({ code: 'S51', subj: target, vic: s.target, w: Math.log(20), key: 'S51:' + target });
  }
  return out.sort((a, b) => b.w - a.w || (a.key || '').localeCompare(b.key || ''));
}

/** meilleure raison de croire `target` innocent (passé la nuit avec moi, alibi vérifié, attaqué par un loup) */
export function evidenceFor(brain: Brain, target: number): Evidence | null {
  let best: Evidence | null = null;
  for (const f of brain.mem.facts.values()) {
    if (f.subj !== target || f.src >= 0) continue;
    if (f.code !== 'E13' && f.code !== 'E21' && f.code !== 'E14') continue;
    const w = -Math.log(f.lr);
    if (!best || w > best.w) best = { code: f.code, subj: target, zone: f.zone, day: f.code === 'E13' ? f.day - 1 : f.day, w, key: f.id };
  }
  return best;
}
