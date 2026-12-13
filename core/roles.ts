// Registre des rôles : point d'extension pour ajouter un rôle sans toucher au moteur.
// Un rôle = une fiche (nom, camp, icône, description, réglages), une place dans la composition (core/config/roles.json),
// des effets passifs conditionnels (core/config/effects.json) et, si besoin, des crochets appelés par le moteur.
// Les pouvoirs des rôles eux-mêmes sont dans core/powers.ts.
import { LR } from './lr';
import './data';
import './effects';
import './rules';
import rolesCfg from './config/roles.json';
import type { Camp, Cfg, Game, PassiveDef, Player } from './types';

export interface RoleQuota { fixed?: number; ratio?: keyof Cfg; min?: number; minPlayers?: number }
export interface RoleHooks {
  /** début de nuit, pour chaque porteur vivant du rôle */
  nightStart?(G: Game, p: Player): void;
  /** lever du jour */
  dayStart?(G: Game, p: Player): void;
  /** à la mort du porteur */
  death?(G: Game, p: Player, killer: Player | null, cause: string): void;
}
export interface RoleDef { id: string; name: string; camp: Camp; icon: string; desc: string; quota?: RoleQuota; passives?: PassiveDef[]; hooks?: RoleHooks }

// rôles ajoutés par du code (registerRole) : quotas fixes, en plus de la composition de roles.json
const QUOTAS: Record<string, RoleQuota> = { loup: { ratio: 'wolfRatio', min: 1 } };
const HOOKS: Record<string, RoleHooks> = {};
LR.RoleHooks = HOOKS;

export function roleQuota(id: string, n: number, cfg: Cfg): number {
  const q = QUOTAS[id]; if (!q) return 0;
  if (q.minPlayers && n < q.minPlayers) return 0;
  if (q.ratio) return Math.max(q.min ?? 0, Math.round(n * (cfg[q.ratio] as number)));
  return q.fixed ?? 0;
}

/** Ajoute (ou remplace) un rôle. Le rôle « villageois » complète toujours la liste. */
export function registerRole(def: RoleDef): void {
  LR.D.ROLES[def.id] = { id: def.id, name: def.name, camp: def.camp, icon: def.icon, desc: def.desc, wave: 0 };
  if (def.quota) QUOTAS[def.id] = def.quota;
  if (def.hooks) HOOKS[def.id] = def.hooks;
  (def.passives || []).forEach((p) => LR.Effects.addPassive(p));
}

type Rng = (() => number) & { shuffle?: <T>(a: T[]) => T[] };
function shuffle<T>(a: T[], rng: Rng): T[] { for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(rng() * (j + 1)); const t = a[j]; a[j] = a[k]; a[k] = t; } return a; }
const isSpecial = (id: string): boolean => !!LR.D.ROLES[id] && LR.D.ROLES[id].wave > 0;

/** Rôles spéciaux voulus pour n joueurs : table « auto » de roles.json, ou cases de l'hôte (composition libre). */
export function specialRoles(n: number, wolves: number, rng: Rng, cfg: Cfg): { wolf: string[]; village: string[] } {
  const R = LR.D.ROLES, lim = rolesCfg.limits;
  let wolf: string[] = [], village: string[] = [];
  if (cfg.roleMode === 1) {
    for (const id of Object.keys(R)) if (isSpecial(id) && (cfg as unknown as Record<string, number>)['role_' + id] === 1) (R[id].camp === 'loups' ? wolf : village).push(id);
    shuffle(wolf, rng); shuffle(village, rng);
    // la Voyante passe en premier (l'Apprentie n'a de sens qu'avec elle)
    village.sort((a, b) => (b === 'voyante' ? 1 : 0) - (a === 'voyante' ? 1 : 0));
  } else {
    let row = rolesCfg.auto[0];
    for (const r of rolesCfg.auto) if (r.min <= n) row = r;
    village = row.village.slice();
    village.push(...shuffle(row.pick.slice(), rng).slice(0, row.pickN));
    wolf = shuffle((row.wolfPool || []).slice(), rng).slice(0, row.wolfSpecial);
  }
  if (!village.includes('voyante')) village = village.filter((id) => id !== 'apprentie');
  // plafonds : au plus 40 % du village en rôles spéciaux, au plus la moitié des loups (et un loup simple dès 2 loups)
  const villN = n - wolves;
  village = village.slice(0, Math.max(1, Math.floor(villN * lim.villageSpecial)));
  wolf = wolf.slice(0, wolves >= 2 ? Math.min(wolves - 1, Math.floor(wolves * lim.wolfSpecial)) : 0);
  return { wolf, village };
}

// Répartition des rôles : un tiers de loups (wolfRatio), plafonnés à la minorité ; rôles spéciaux ; villageois pour compléter.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
LR.D.roleList = function (n: number, rng: any, cfg?: Cfg): string[] {
  const c = cfg || LR.makeCfg();
  const wolves = Math.max(1, Math.min(Math.floor((n - 1) / 2), roleQuota('loup', n, c)));
  const sp = specialRoles(n, wolves, rng, c);
  const list: string[] = [];
  for (let i = 0; i < wolves; i++) list.push(sp.wolf[i] || 'loup');
  sp.village.forEach((id) => { if (list.length < n) list.push(id); });
  Object.keys(QUOTAS).forEach((id) => {
    if (id === 'loup' || !LR.D.ROLES[id]) return;
    const k = roleQuota(id, n, c);
    for (let i = 0; i < k && list.length < n; i++) list.push(id);
  });
  while (list.length < n) list.push('villageois');
  return shuffle(list, rng);
};

/** Liste publique des rôles présents dans une partie (sans dire qui les a). */
export function rolesPresent(G: Game): string[] {
  const seen: Record<string, number> = {};
  G.players.forEach((p) => { seen[p.role] = (seen[p.role] || 0) + 1; });
  return Object.keys(seen).sort();
}
