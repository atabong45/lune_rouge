// Simulateur en ligne de commande : des parties entières entre bots, pour juger l'équilibre et la qualité de l'IA.
// Usage : npm run sim -- [parties=200] [joueurs=6,8,12,16,30] [cle=valeur ...] [--sans-ia]
//   ex. npm run sim -- 300 8,12 wolfRatio=0.3 foodHeal=1.5
// Les cerveaux de core/ai sont branchés (votes, voyante, chasseur, proies des loups) ; --sans-ia les débranche,
// --sans-survie garde l'ancien équipement par tirages au sort (sans l'étape 3).
import { Rules as R } from '../core/index';
import type { CfgInput, Council, Game } from '../core/types';
import { installAI } from '../core/ai/index';
import { gearPower } from '../core/ai/survive/econ';

const args = process.argv.slice(2), cfg: Record<string, number> = {};
let games = 200, sizes = [6, 8, 12, 16, 30], withAI = true, survive = true;
for (const a of args) {
  if (a === '--sans-ia') withAI = false;
  else if (a === '--sans-survie') survive = false;
  else if (a.includes('=')) { const [k, v] = a.split('='); cfg[k] = +v; }
  else if (a.includes(',') || (+a <= 30 && args.indexOf(a) > 0)) sizes = a.split(',').map(Number);
  else games = +a;
}
const pct = (a: number, b: number): string => (b ? (100 * a / b).toFixed(0) + ' %' : '-');
const ms = (v: number): string => (v * 1000).toFixed(v < 0.01 ? 1 : 0) + ' µs';  // v en millisecondes

/** compteurs de qualité des votes, relevés à chaque Conseil résolu */
interface VoteStats { villageVotes: number; onWolves: number; villageVotesD2: number; onWolvesD2: number; execs: number; fairExecs: number; firstWolfDay: number[]; noWolfCaught: number }
function countCouncil(G: Game, c: Council, st: VoteStats): void {
  for (const k in c.votes) {
    const voter = G.players[+k], target = c.votes[k];
    if (voter.camp !== 'village' || target < 0) continue;
    const hit = G.players[target].camp === 'loups' ? 1 : 0;
    st.villageVotes++; st.onWolves += hit;
    if (G.dayNum >= 2) { st.villageVotesD2++; st.onWolvesD2 += hit; }
  }
  if (c.result !== null && c.result >= 0) { st.execs++; if (G.players[c.result].camp === 'loups') st.fairExecs++; }
}

console.log('parties par taille :', games, '· règles modifiées :', JSON.stringify(cfg), '· IA :', withAI ? 'branchée' : 'débranchée', withAI && !survive ? '(sans survie)' : '');
const survLines: string[] = [];
console.log('joueurs | loups | village gagne | durée (jours) | bloquées | votes sur loups (dès J2) | exécutions justes | 1er loup exécuté | loups morts : vote · chasseur · rixe | victimes/nuit | coût IA/pas p50 · p99');
for (const n of sizes) {
  let village = 0, days = 0, stuck = 0, wolves = 0;
  const st: VoteStats = { villageVotes: 0, onWolves: 0, villageVotesD2: 0, onWolvesD2: 0, execs: 0, fairExecs: 0, firstWolfDay: [], noWolfCaught: 0 };
  const p50: number[] = [], p99: number[] = [], wolfDeaths: Record<string, number> = {};
  let nightKills = 0, nights = 0;
  const gearAt = [0, 0, 0], gearN = [0, 0, 0], wpnAt = [0, 0, 0], powAt = [0, 0, 0], sv = { crafts: 0, home: 0, away: 0, osc: 0, sw: 0, engaged: 0, fled: 0, stood: 0, joined: 0, failed: 0 };
  for (let s = 1; s <= games; s++) {
    const G = R.newGame({ seed: s * 7919 + n, n, autoplay: true, headless: true, cfg: cfg as CfgInput });
    const ai = withAI ? installAI(G, { survive }) : null;
    G.collect = true;
    wolves = G.players.filter((p) => p.camp === 'loups').length;
    let guard = 0, last: Council | null = null, firstWolf = 0;
    while (!G.over && guard++ < 60000) {
      const ph = G.phase;
      R.step(G, 0.25);
      for (const e of G.events) if (e.t === 'death' && G.players[e.id as number].camp === 'loups') { const c = String(e.cause); wolfDeaths[c] = (wolfDeaths[c] || 0) + 1; }
      if (ph === 'night' && G.phase !== 'night') nights++;
      if (ph !== 'night' && G.phase === 'night' && G.dayNum <= 3) {     // équipement moyen des bots à la tombée des nuits 1 à 3
        for (const p of G.players) if (p.alive && !p.human) { gearAt[G.dayNum - 1] += R.gearScore(p); wpnAt[G.dayNum - 1] += p.weapon + 1; powAt[G.dayNum - 1] += gearPower(p.gear, p.weapon); gearN[G.dayNum - 1]++; }
      }
      G.events.length = 0;
      const c = G.council;
      if (c && c.resolved && c !== last) {
        last = c; countCouncil(G, c, st);
        if (!firstWolf && c.result !== null && c.result >= 0 && G.players[c.result].camp === 'loups') firstWolf = G.dayNum;
      }
    }
    nightKills += G.stats.kills;
    if (ai) {
      const k = ai.cost(); p50.push(k.p50); p99.push(k.p99);
      const t = ai.survive.stats;
      sv.crafts += t.crafts; sv.home += t.home; sv.away += t.away; sv.osc += t.oscillations; sv.sw += t.switches;
      sv.engaged += t.engaged; sv.fled += t.fled; sv.stood += t.stood; sv.joined += t.joined; sv.failed += t.failed;
    }
    if (!G.over) { stuck++; continue; }
    if (firstWolf) st.firstWolfDay.push(firstWolf); else st.noWolfCaught++;
    if (G.over.winner === 'village') village++;
    days += G.dayNum;
  }
  const done = games - stuck, avg = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const first = st.firstWolfDay.length ? 'jour ' + avg(st.firstWolfDay).toFixed(1) + ' (' + pct(st.firstWolfDay.length, done) + ')' : 'jamais';
  const cost = p50.length ? ms(avg(p50)) + ' · ' + ms(Math.max(...p99)) : '-';
  console.log(String(n).padStart(7), '|', String(wolves).padStart(5), '|', (done ? pct(village, done) : '-').padStart(13), '|', (done ? (days / done).toFixed(1) : '-').padStart(13), '|', String(stuck).padStart(8),
    '|', (pct(st.onWolves, st.villageVotes) + ' (' + pct(st.onWolvesD2, st.villageVotesD2) + ')').padStart(23), '|', pct(st.fairExecs, st.execs).padStart(17), '|', first.padStart(16),
    '|', ((wolfDeaths.vote || 0) + ' · ' + (wolfDeaths.hunter || 0) + ' · ' + ((wolfDeaths.murder || 0) + (wolfDeaths.other || 0))).padStart(36), '|', (nights ? (nightKills / nights).toFixed(2) : '-').padStart(13), '|', cost);
  survLines.push(String(n).padStart(7) + ' | ' + gearAt.map((g, i) => (gearN[i] ? (g / gearN[i]).toFixed(1) + '/' + (wpnAt[i] / gearN[i]).toFixed(1) + '/' + (powAt[i] / gearN[i]).toFixed(0) : '-')).join(' · ').padStart(22) + ' | ' + (sv.crafts / games).toFixed(1).padStart(14)
    + ' | ' + pct(sv.home, sv.home + sv.away).padStart(16) + ' | ' + ((sv.sw / games).toFixed(0) + ' / ' + sv.osc).padStart(20) + ' | ' + (sv.failed / games).toFixed(1).padStart(12)
    + ' | ' + [sv.engaged, sv.stood, sv.fled, sv.joined].map((v) => (v / games).toFixed(1)).join(' · '));
  if (stuck) process.exitCode = 1;
}
console.log('\njoueurs | armure/arme/puissance N1 · N2 · N3 | crafts/partie | rentrés à temps | bascules / oscillations | échecs/partie | combats/partie : engagés · ripostes · fuites · renforts');
survLines.forEach((l) => console.log(l));
console.log('(coût IA mesuré par pas de simulation de 0,25 s, soit 5 pas du serveur ; p99 = le pire des p99 des parties)');
