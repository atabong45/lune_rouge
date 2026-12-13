// Économie des bots (docs/AI_DESIGN.md §10) : un vrai inventaire de matériaux, les recettes de
// core/config/recipes.json, des temps de récolte tirés de ores.json et balance.json, et un planificateur
// « HTN léger » (§8.3) qui décompose « fabriquer telle pièce » en trajets, récoltes et crafts.
// Rien ici ne modifie une règle : les coûts et les temps sont ceux qu'un humain paie.
import { D, LR, nextHop } from '../../index';
import type { Game, Player, Zone } from '../../types';
import aiCfg from '../config/ai.json';

export const MATS = ['branche', 'caillou', 'bois', 'cuivre', 'fer', 'diamant', 'netherite'] as const;
export type Mat = typeof MATS[number];
const ORES: readonly string[] = ['cuivre', 'fer', 'diamant', 'netherite'];

/** ce que le bot possède en plus de son armure et de son arme (portées par le Player) */
export interface Kit {
  mats: Record<string, number>;
  /** palier de la pioche et de la hache (-1 : aucune) */
  pick: number; axe: number;
  /** zone où le bot a posé sa forge de camp (-1 : aucune) */
  forgeZone: number;
}
export type ItemKind = 'armor' | 'sword' | 'pick' | 'axe';
export interface Item { kind: ItemKind; slot: number; tier: number; cost: Record<string, number>; forge: boolean }

export type Task =
  | { kind: 'go'; zone: number }
  | { kind: 'gather'; mat: Mat; n: number }
  | { kind: 'craft'; item: Item }
  | { kind: 'placeForge' };

export interface Plan { item: Item; tasks: Task[]; /** gain relatif de puissance */ gain: number; /** durée estimée totale (s) */ eta: number; /** zone où finit le plan */ endZone: number }

const S = aiCfg.survive;

export function newKit(p: Player): Kit {
  const k: Kit = { mats: {}, pick: -1, axe: -1, forgeZone: -1 };
  for (const m of MATS) k.mats[m] = 0;
  // un humain remplacé par un bot garde ce qu'il avait dans son sac
  for (const it of p.inv || []) {
    const def = D.ITEMS[it.id];
    if (!def) continue;
    if (def.kind === 'tool' && def.type === 'pioche') k.pick = Math.max(k.pick, def.tier);
    else if (def.kind === 'tool' && def.type === 'hache') k.axe = Math.max(k.axe, def.tier);
    else if (k.mats[it.id] !== undefined) k.mats[it.id] += (it as { n?: number }).n ?? 1;
  }
  return k;
}

function biomesOf(z: Zone): string[] { return z.biome2 ? [z.biome, z.biome2] : [z.biome]; }

/** Stock abstrait de minerai d'une zone (§10.3, option retenue) : ce que ses filons contiennent en moyenne,
 *  d'après la taille de la zone, son biome et ores.json, et qui repousse au rythme des filons. Partagé par tous
 *  les bots : deux bots qui minent la même montagne l'épuisent deux fois plus vite. Les vrais filons d'une zone
 *  vue ne sont pas touchés (A7) : seul ce compteur baisse. */
export class Stocks {
  private left = new Map<string, { n: number; t: number }>();
  constructor(private G: Game) {}
  /** contenance moyenne de la zone pour ce minerai (unités) */
  capacity(z: Zone, mat: string): number {
    const ore = D.ORE[mat];
    if (!ore) return Infinity;
    const vs = D.VEIN_SIZE[mat], nodes = (vs[0] + vs[1]) / 2, y = (ore.yield[0] + ore.yield[1]) / 2;
    const tab = D.ORE_TABLE[z.biome] || {}, tot = Object.values(tab as Record<string, number>).reduce((a, b) => a + b, 0) || 1;
    let veins = (D.SIZES[z.sizeIdx].veins + 0.4) * ((tab[mat] || 0) / tot) * (D.VEIN_MULT[mat] || 1);
    const forced: Record<string, string[]> = { montagne: ['diamant', 'fer'], volcan: ['diamant', 'netherite'], desert: ['fer'], neige: ['diamant'] };
    if ((forced[z.biome] || []).includes(mat)) veins += 1;
    if (z.biome2 && ((D.ORE_TABLE[z.biome2] || {})[mat] || 0) > 0) veins += 0.5;
    return veins * nodes * y;
  }
  avail(zid: number, mat: string): number {
    const z = this.G.world.zones[zid], cap = this.capacity(z, mat);
    if (!isFinite(cap)) return Infinity;
    const k = zid + ':' + mat, e = this.left.get(k);
    if (!e) return cap;
    const regen = cap / Math.max(1, D.ORE[mat].respawn);
    e.n = Math.min(cap, e.n + (this.G.time - e.t) * regen); e.t = this.G.time;
    return e.n;
  }
  take(zid: number, mat: string): boolean {
    const n = this.avail(zid, mat);
    if (!isFinite(n)) return true;
    if (n < 1) return false;
    this.left.set(zid + ':' + mat, { n: n - 1, t: this.G.time });
    return true;
  }
}

/** secondes pour récolter une unité de `mat` dans la zone, avec les outils du kit (Infinity : impossible ici) */
export function secPerUnit(mat: Mat, kit: Kit, z: Zone): number {
  if (z.brume) return Infinity;
  if (mat === 'branche') return (D.PICK.time + S.searchLow) / 2;
  if (mat === 'caillou') return D.PICK.time + S.searchLow;
  const bs = biomesOf(z);
  if (mat === 'bois') {
    if (kit.axe < 0) return Infinity;
    const dens = Math.max(...bs.map((b) => D.TREE_DENS[b] || 0));
    if (dens <= 0) return Infinity;
    const y = (D.TREE.yield[0] + D.TREE.yield[1]) / 2;
    return (D.TREE.time / D.TOOL_SPEED[kit.axe] + S.searchNode / Math.min(2, Math.sqrt(dens))) / y;
  }
  const ore = D.ORE[mat];
  if (!ore || kit.pick < Math.max(0, ore.minTool)) return Infinity;
  const w = Math.max(...bs.map((b) => (D.ORE_TABLE[b] || {})[mat] || 0));
  if (w <= 0) return Infinity;
  const y = (ore.yield[0] + ore.yield[1]) / 2;
  return (ore.hard / D.TOOL_SPEED[kit.pick] + S.searchNode / Math.sqrt(w)) / y;
}

/** distances en sauts depuis `from`, en évitant la Brume et les zones qu'elle avalera à l'aube (annoncées à tous) */
export function hops(G: Game, from: number, maxD = 6): Map<number, number> {
  const out = new Map<number, number>([[from, 0]]), q = [from], doomed = new Set(G.brumeNext || []);
  while (q.length) {
    const c = q.shift() as number, d = out.get(c) as number;
    if (d >= maxD) continue;
    for (const nb of G.world.zones[c].neighbors) {
      const z = G.world.zones[nb];
      if (out.has(nb) || z.brume || doomed.has(nb)) continue;
      out.set(nb, d + 1); q.push(nb);
    }
  }
  return out;
}
export function hopDist(G: Game, from: number, to: number): number { if (from === to) return 0; const d = hops(G, from, 12).get(to); return d === undefined ? Infinity : d; }
export function firstHop(G: Game, from: number, to: number): number { return nextHop(G.world, from, to, true); }

/** puissance d'un équipement (même formule que R.power, sans les effets temporaires) */
export function gearPower(tiers: readonly number[], weapon: number): number {
  const st = LR.statsFromTiers(tiers), dmg = weapon < 0 ? D.FIST_DMG : D.SWORD_DMG[weapon];
  return dmg * (1 + st.force) * st.hp / (1 - Math.min(0.8, st.def));
}

function toolItem(kind: 'pick' | 'axe' | 'sword', tier: number): Item {
  const type = kind === 'pick' ? 'pioche' : kind === 'axe' ? 'hache' : 'epee';
  const r = D.recipeById('craft_' + type + '_' + tier);
  return { kind, slot: -1, tier, cost: { ...r.cost }, forge: !!r.forge };
}
function armorItem(slot: number, tier: number, owned: boolean): Item {
  const cost: Record<string, number> = {};
  cost[D.TIER_MAT[tier]] = owned ? D.upgradeUnits(slot, tier) : D.armorUnits(slot, tier);     // améliorer une pièce coûte moitié moins, comme pour un humain
  return { kind: 'armor', slot, tier, cost, forge: tier >= 1 };
}

/** prochaines pièces possibles (au plus 5 : 4 pièces d'armure et l'épée), avec leur gain relatif de puissance */
export function candidates(p: Player): { item: Item; gain: number }[] {
  const tiers = p.gear.slice(), base = gearPower(tiers, p.weapon), out: { item: Item; gain: number }[] = [];
  for (let s = 0; s < 4; s++) {
    const t = tiers[s] + 1;
    if (t > 3) continue;
    const nt = tiers.slice(); nt[s] = t;
    out.push({ item: armorItem(s, t, tiers[s] >= 0), gain: gearPower(nt, p.weapon) / base - 1 });
  }
  if (p.weapon < 2) out.push({ item: toolItem('sword', p.weapon + 1), gain: gearPower(tiers, p.weapon + 1) / base - 1 });
  return out;
}

/** palier de pioche requis pour un matériau */
function pickFor(mat: Mat): number { return ORES.includes(mat) ? Math.max(0, D.ORE[mat].minTool) : -1; }

interface PState { kit: Kit; zone: number; tasks: Task[]; eta: number; nodes: number; stocks?: Stocks }
const cloneKit = (k: Kit): Kit => ({ mats: { ...k.mats }, pick: k.pick, axe: k.axe, forgeZone: k.forgeZone });

/** meilleure zone pour récolter `n` unités de `mat` depuis `from` : trajet + récolte */
function bestGatherZone(G: Game, kit: Kit, mat: Mat, n: number, from: number, stocks?: Stocks): { zone: number; cost: number } | null {
  let best: { zone: number; cost: number } | null = null;
  for (const [zid, d] of hops(G, from, S.maxHops)) {
    const spu = secPerUnit(mat, kit, G.world.zones[zid]);
    if (!isFinite(spu)) continue;
    // stock insuffisant : il faudra attendre que ça repousse ou aller ailleurs (pénalité par unité manquante)
    const av = stocks ? stocks.avail(zid, mat) : Infinity;
    const c = d * S.hopTime + n * spu + Math.max(0, n - av) * S.shortPenalty;
    if (!best || c < best.cost || (c === best.cost && zid < best.zone)) best = { zone: zid, cost: c };
  }
  return best;
}

function goTo(G: Game, st: PState, zone: number): boolean {
  if (zone === st.zone) return true;
  const d = hopDist(G, st.zone, zone);
  if (!isFinite(d)) return false;
  st.tasks.push({ kind: 'go', zone }); st.eta += d * S.hopTime; st.zone = zone;
  return true;
}

/** décompose « fabriquer `item` » ; false si impossible (outil hors de portée, minerai introuvable) */
function expand(G: Game, st: PState, item: Item, depth: number): boolean {
  if (++st.nodes > S.maxPlanNodes || depth > 3) return false;
  // matériaux, du moins cher au plus cher (on ramasse d'abord, on mine ensuite)
  const mats = Object.keys(item.cost).sort((a, b) => MATS.indexOf(a as Mat) - MATS.indexOf(b as Mat)) as Mat[];
  // deux passes : un outil fabriqué en route (pioche de fer) peut consommer un matériau déjà réuni (bois)
  for (let pass = 0; pass < 2; pass++) for (const mat of mats) {
    const miss = item.cost[mat] - (st.kit.mats[mat] || 0);
    if (miss <= 0) continue;
    // précondition : l'outil qui permet de récolter ce matériau
    if (mat === 'bois' && st.kit.axe < 0 && !expand(G, st, toolItem('axe', 0), depth + 1)) return false;
    const need = pickFor(mat);
    if (need >= 0 && st.kit.pick < need && !expand(G, st, toolItem('pick', need), depth + 1)) return false;
    const miss2 = item.cost[mat] - (st.kit.mats[mat] || 0);     // la fabrication de l'outil a pu consommer du stock
    if (miss2 <= 0) continue;
    const z = bestGatherZone(G, st.kit, mat, miss2, st.zone, st.stocks);
    if (!z || !goTo(G, st, z.zone)) return false;
    st.tasks.push({ kind: 'gather', mat, n: miss2 });
    st.eta += miss2 * secPerUnit(mat, st.kit, G.world.zones[z.zone]);
    st.kit.mats[mat] = item.cost[mat];
  }
  if (!canPay(st.kit, item.cost)) return false;
  // station : forge du village, ou forge de camp si on a déjà de quoi la poser et que le village est loin
  if (item.forge && st.zone !== 0 && st.kit.forgeZone !== st.zone) {
    const camp = D.recipeById('place_forge').cost as Record<string, number>;
    const canCamp = Object.keys(camp).every((m) => (st.kit.mats[m] || 0) - (item.cost[m] || 0) >= camp[m]);
    const far = hopDist(G, st.zone, 0);
    if (canCamp && far >= S.campForgeHops) {
      for (const m of Object.keys(camp)) st.kit.mats[m] -= camp[m];
      st.tasks.push({ kind: 'placeForge' }); st.eta += 1.5; st.kit.forgeZone = st.zone;
    } else if (st.kit.forgeZone >= 0 && hopDist(G, st.zone, st.kit.forgeZone) < far) { if (!goTo(G, st, st.kit.forgeZone)) return false; }
    else if (!goTo(G, st, 0)) return false;
  }
  for (const m of Object.keys(item.cost)) st.kit.mats[m] -= item.cost[m];
  st.tasks.push({ kind: 'craft', item }); st.eta += 1;
  if (item.kind === 'pick') st.kit.pick = item.tier;
  if (item.kind === 'axe') st.kit.axe = item.tier;
  return true;
}

export function planFor(G: Game, kit: Kit, zone: number, item: Item, gain: number, stocks?: Stocks): Plan | null {
  const st: PState = { kit: cloneKit(kit), zone, tasks: [], eta: 0, nodes: 0, stocks };
  if (!expand(G, st, item, 0)) return null;
  return { item, tasks: st.tasks, gain, eta: st.eta, endZone: st.zone };
}

/** le kit peut-il payer ce coût ? */
export function canPay(kit: Kit, cost: Record<string, number>): boolean { return Object.keys(cost).every((m) => (kit.mats[m] || 0) >= cost[m]); }
