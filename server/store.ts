// Couche d'accès aux données, isolée derrière l'interface Store : pour changer de base (Postgres, Turso, D1...),
// il suffit d'écrire une autre implémentation de Store. Par défaut : un fichier SQLite via node:sqlite (aucune dépendance native).
import type { RoomSummary } from '../core/room';
import type { CfgInput } from '../core/types';

export interface GameRow extends RoomSummary { id: number; ts: number; code: string }
export interface ReportRow { id: number; ts: number; code: string; reported: string; reporter: string; why: string; lines: string[] }
export interface Settings { defaults: CfgInput; takeoverDelay: number; maxLobbies: number }
export const DEFAULT_SETTINGS: Settings = { defaults: {}, takeoverDelay: 45, maxLobbies: 100 };

export interface Store {
  saveGame(code: string, s: RoomSummary): number;
  listGames(limit: number, offset: number): { total: number; rows: GameRow[] };
  allGames(): GameRow[];
  getSettings(): Settings;
  setSettings(s: Settings): void;
  addReport(r: Omit<ReportRow, 'id' | 'ts'>): void;
  listReports(limit: number): ReportRow[];
  close(): void;
}

export class MemoryStore implements Store {
  private games: GameRow[] = []; private reports: ReportRow[] = []; private settings: Settings = structuredClone(DEFAULT_SETTINGS);
  saveGame(code: string, s: RoomSummary): number { const id = this.games.length + 1; this.games.push({ ...structuredClone(s), id, ts: Date.now(), code }); return id; }
  listGames(limit: number, offset: number) { const all = [...this.games].reverse(); return { total: all.length, rows: all.slice(offset, offset + limit) }; }
  allGames(): GameRow[] { return this.games; }
  getSettings(): Settings { return structuredClone(this.settings); }
  setSettings(s: Settings): void { this.settings = structuredClone(s); }
  addReport(r: Omit<ReportRow, 'id' | 'ts'>): void { this.reports.push({ ...r, id: this.reports.length + 1, ts: Date.now() }); }
  listReports(limit: number): ReportRow[] { return [...this.reports].reverse().slice(0, limit); }
  close(): void { /* rien */ }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export class SqliteStore implements Store {
  private db: any;
  constructor(DatabaseSync: any, file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, code TEXT NOT NULL, n INTEGER NOT NULL, humans INTEGER NOT NULL, winner TEXT NOT NULL, days INTEGER NOT NULL, duration INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS games_ts ON games(ts);
      CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
  }
  private row(r: any): GameRow { return { ...JSON.parse(r.data), id: Number(r.id), ts: Number(r.ts), code: r.code }; }
  saveGame(code: string, s: RoomSummary): number {
    const r = this.db.prepare('INSERT INTO games (ts, code, n, humans, winner, days, duration, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(Date.now(), code, s.n, s.humans, s.winner, s.days, s.duration, JSON.stringify(s));
    return Number(r.lastInsertRowid);
  }
  listGames(limit: number, offset: number) {
    const total = Number(this.db.prepare('SELECT COUNT(*) AS c FROM games').get().c);
    return { total, rows: this.db.prepare('SELECT * FROM games ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset).map((r: any) => this.row(r)) };
  }
  allGames(): GameRow[] { return this.db.prepare('SELECT * FROM games ORDER BY id').all().map((r: any) => this.row(r)); }
  getSettings(): Settings {
    const r = this.db.prepare('SELECT v FROM settings WHERE k = ?').get('settings');
    try { return r ? { ...DEFAULT_SETTINGS, ...JSON.parse(r.v) } : structuredClone(DEFAULT_SETTINGS); } catch { return structuredClone(DEFAULT_SETTINGS); }
  }
  setSettings(s: Settings): void { this.db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run('settings', JSON.stringify(s)); }
  addReport(r: Omit<ReportRow, 'id' | 'ts'>): void { this.db.prepare('INSERT INTO reports (ts, data) VALUES (?, ?)').run(Date.now(), JSON.stringify(r)); }
  listReports(limit: number): ReportRow[] { return this.db.prepare('SELECT * FROM reports ORDER BY id DESC LIMIT ?').all(limit).map((r: any) => ({ ...JSON.parse(r.data), id: Number(r.id), ts: Number(r.ts) })); }
  close(): void { this.db.close(); }
}

/** Ouvre le fichier SQLite ; si node:sqlite n'existe pas (Node trop ancien), repli en mémoire avec un avertissement. */
export async function openStore(file: string): Promise<Store> {
  if (file === ':memory:off') return new MemoryStore();
  try {
    // getBuiltinModule évite que les outils de build ne tentent de résoudre « node:sqlite » eux-mêmes
    const mod: any = (process as any).getBuiltinModule ? (process as any).getBuiltinModule('node:sqlite') : await import('node:sqlite');
    if (!mod) throw new Error('module absent');
    return new SqliteStore(mod.DatabaseSync, file);
  } catch (e) {
    console.warn('[store] node:sqlite indisponible (Node >= 22.13 requis) : historique gardé en mémoire seulement.', (e as Error).message);
    return new MemoryStore();
  }
}

// ---------- Statistiques globales (calculées à partir de l'historique) ----------
export interface Stats {
  games: number; avgDuration: number; avgDays: number; village: number; loups: number;
  bySize: { n: number; games: number; village: number; avgDays: number }[];
  causes: Record<string, number>; killsByRole: Record<string, number>;
  roles: { role: string; played: number; survived: number; won: number }[];
  humansPlayed: number;
}
export function computeStats(rows: GameRow[]): Stats {
  const st: Stats = { games: rows.length, avgDuration: 0, avgDays: 0, village: 0, loups: 0, bySize: [], causes: {}, killsByRole: {}, roles: [], humansPlayed: 0 };
  const sizes = new Map<number, { games: number; village: number; days: number }>(), roles = new Map<string, { played: number; survived: number; won: number }>();
  for (const g of rows) {
    st.avgDuration += g.duration; st.avgDays += g.days; st.humansPlayed += g.humans;
    if (g.winner === 'village') st.village++; else if (g.winner === 'loups') st.loups++;
    const sz = sizes.get(g.n) || { games: 0, village: 0, days: 0 }; sz.games++; sz.days += g.days; if (g.winner === 'village') sz.village++; sizes.set(g.n, sz);
    for (const p of g.players) {
      const r = roles.get(p.role) || { played: 0, survived: 0, won: 0 }; r.played++; if (p.alive) r.survived++; if (p.camp === g.winner) r.won++; roles.set(p.role, r);
      if (!p.alive) { st.causes[p.deathCause || 'autre'] = (st.causes[p.deathCause || 'autre'] || 0) + 1; if (p.killerRole) st.killsByRole[p.killerRole] = (st.killsByRole[p.killerRole] || 0) + 1; }
    }
  }
  if (rows.length) { st.avgDuration = Math.round(st.avgDuration / rows.length); st.avgDays = Math.round(10 * st.avgDays / rows.length) / 10; }
  st.bySize = [...sizes.entries()].sort((a, b) => a[0] - b[0]).map(([n, v]) => ({ n, games: v.games, village: v.village, avgDays: Math.round(10 * v.days / v.games) / 10 }));
  st.roles = [...roles.entries()].map(([role, v]) => ({ role, ...v })).sort((a, b) => b.played - a.played);
  return st;
}
export function gamesCsv(rows: GameRow[]): string {
  const q = (v: unknown): string => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ['id', 'date', 'salon', 'joueurs', 'humains', 'loups', 'vainqueur', 'raison', 'jours', 'duree_s', 'meurtres', 'executions', 'ratio_loups', 'zones_par_joueur', 'roles', 'morts'];
  const lines = rows.map((g) => [g.id, new Date(g.ts).toISOString(), g.code, g.n, g.humans, g.players.filter((p) => p.camp === 'loups').length, g.winner, g.reason, g.days, g.duration, g.stats.kills, g.stats.executed,
    g.cfg?.wolfRatio, g.cfg?.zonesPerPlayer, g.players.map((p) => p.name + ':' + p.role).join(' | '), g.players.filter((p) => !p.alive).map((p) => p.name + ':J' + p.deathDay + ':' + p.deathCause).join(' | ')].map(q).join(','));
  return [head.join(','), ...lines].join('\n') + '\n';
}
