// Registre des rôles : point d'extension pour ajouter un rôle sans toucher au moteur.
// Un rôle = une fiche (nom, camp, icône, description), un quota (combien par partie), des effets passifs
// conditionnels (voir core/effects.ts) et, si besoin, des crochets appelés par le moteur.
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

const QUOTAS: Record<string, RoleQuota> = { loup: { ratio: 'wolfRatio', min: 1 }, voyante: { fixed: 1 }, chasseur: { fixed: 1, minPlayers: 6 } };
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
  LR.D.ROLES[def.id] = { id: def.id, name: def.name, camp: def.camp, icon: def.icon, desc: def.desc };
  if (def.quota) QUOTAS[def.id] = def.quota;
  if (def.hooks) HOOKS[def.id] = def.hooks;
  (def.passives || []).forEach((p) => LR.Effects.addPassive(p));
}

// Les rôles de base viennent de core/config/roles.json ; leur comportement historique reste dans rules.ts.
void rolesCfg;

// Répartition des rôles : quotas du registre, villageois pour compléter, loups plafonnés à la minorité.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
LR.D.roleList = function (n: number, rng: any, cfg?: Cfg): string[] {
  const c = cfg || LR.makeCfg();
  const list: string[] = [];
  const wolves = Math.max(1, Math.min(Math.floor((n - 1) / 2), roleQuota('loup', n, c)));
  for (let i = 0; i < wolves; i++) list.push('loup');
  Object.keys(QUOTAS).forEach((id) => {
    if (id === 'loup' || !LR.D.ROLES[id]) return;
    const k = roleQuota(id, n, c);
    for (let i = 0; i < k && list.length < n; i++) list.push(id);
  });
  while (list.length < n) list.push('villageois');
  for (let j = list.length - 1; j > 0; j--) { const k = Math.floor(rng() * (j + 1)); const t = list[j]; list[j] = list[k]; list[k] = t; }
  return list;
};
