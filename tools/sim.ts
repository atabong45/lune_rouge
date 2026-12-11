// Simulateur en ligne de commande : des parties entières entre bots, pour juger l'équilibre.
// Usage : npm run sim -- [parties=200] [joueurs=6,8,12,16,30] [cle=valeur ...]   ex. npm run sim -- 300 8,12 wolfRatio=0.3 foodHeal=1.5
import { Rules as R } from '../core/index';
import type { CfgInput } from '../core/types';

const args = process.argv.slice(2), cfg: Record<string, number> = {};
let games = 200, sizes = [6, 8, 12, 16, 30];
for (const a of args) {
  if (a.includes('=')) { const [k, v] = a.split('='); cfg[k] = +v; }
  else if (a.includes(',') || (+a <= 30 && args.indexOf(a) > 0)) sizes = a.split(',').map(Number);
  else games = +a;
}
console.log('parties par taille :', games, '· règles modifiées :', JSON.stringify(cfg));
console.log('joueurs | loups | village gagne | durée moy. (jours) | bloquées');
for (const n of sizes) {
  let village = 0, days = 0, stuck = 0, wolves = 0;
  for (let s = 1; s <= games; s++) {
    const G = R.newGame({ seed: s * 7919 + n, n, autoplay: true, headless: true, cfg: cfg as CfgInput });
    wolves = G.players.filter((p) => p.role === 'loup').length;
    let guard = 0; while (!G.over && guard++ < 60000) { R.step(G, 0.25); G.events.length = 0; }
    if (!G.over) { stuck++; continue; }
    if (G.over.winner === 'village') village++;
    days += G.dayNum;
  }
  const done = games - stuck;
  console.log(String(n).padStart(7), '|', String(wolves).padStart(5), '|', (done ? (100 * village / done).toFixed(0) + ' %' : '-').padStart(13), '|', (done ? (days / done).toFixed(1) : '-').padStart(18), '|', stuck);
  if (stuck) process.exitCode = 1;
}
