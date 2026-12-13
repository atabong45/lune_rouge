// Dialogue des bots (docs/AI_DESIGN.md §12.2 à §12.5).
// - chaque bot a des intentions de parole (priorité, échéance, sujet) ;
// - un ordonnanceur par lieu (Conseil : tout le village ; sinon : la zone) laisse parler un bot à la fois,
//   avec un délai de réaction humain, et retire ce qui est périmé ;
// - ce qui est dit (par un bot ou un humain, analysé par parser.ts) est livré aux bots qui l'entendent
//   sous forme d'observations, puis chacun réagit selon ce qu'il sait : d'accord, pas d'accord, alibi…
import aiCfg from '../config/ai.json';
import type { AIController } from '../index';
import type { Percept, Verdict } from '../percepts';
import type { Game, Player } from '../../types';
import { stream } from '../streams';
import { SALT } from '../rng';
import { periodKey } from '../memory';
import { chooseAccusation, chooseWolfAccusation } from '../decide';
import { defaultWhen, periodOf, type SpeechAct, type When } from './acts';
import { parse } from './parser';
import { phrase, render, type Personality, type RenderCtx } from './render';
import { evidenceAgainst, evidenceFor } from './evidence';

interface Intent {
  bot: number;
  acts: SpeechAct[];
  /** phrase toute faite (rubrique de templates.json) à la place du rendu des actes */
  canned?: { path: string; o?: { t?: number; s?: number; to?: number; z?: number; when?: string } };
  prio: number; due: number; exp: number;
  topic: string;
  s?: number; to?: number;
}
interface Statement { speaker: number; act: SpeechAct; t: number }

export interface SocialStats { said: number; heard: number; acts: Record<string, number>; verdicts: Record<string, number>; covers: number }

export class Social {
  private intents: Intent[] = [];
  private nextFree = new Map<string, number>();
  private phaseKey = '';
  /** ce que chaque bot a déjà dit (sujets, par jour) : pas de radotage */
  private said = new Map<number, Set<string>>();
  /** nombre de réactions par sujet dans la phase */
  private topicCount = new Map<string, number>();
  /** indices déjà cités par chaque bot */
  private used = new Map<number, Set<string>>();
  /** dernière déclaration marquante par lieu (pour comprendre « je suis d'accord ») */
  private last = new Map<string, Statement>();
  /** on vient de demander à ce joueur où il était (instant de la question) */
  private asked = new Map<number, number>();
  /** dernières phrases d'ambiance dites */
  private recent: string[] = [];
  readonly stats: SocialStats = { said: 0, heard: 0, acts: {}, verdicts: {}, covers: 0 };

  constructor(private ctl: AIController) {}
  private get G(): Game { return this.ctl.G; }

  // ---------- outils ----------
  private place(p: Player): string { return this.G.phase === 'council' || this.G.phase === 'assembly' ? 'G' : 'z' + p.zone; }
  private listeners(speaker: number): Player[] {
    const G = this.G, sp = G.players[speaker], glob = G.phase === 'council' || G.phase === 'assembly';
    return G.players.filter((p) => p.alive && !p.human && p.transit <= 0 && p.id !== speaker && (glob || p.zone === sp.zone));
  }
  /** style de phrase tiré de la personnalité du bot (mind.ts) */
  private pers(id: number): Personality {
    const pr = this.ctl.brainOf(id).mind.profile;
    return pr === 'bavard' || pr === 'suiveur' ? 'bavard' : pr === 'bagarreur' || pr === 'solitaire' ? 'sec' : 'prudent';
  }
  private soc(id: number): number { return 0.5 + this.ctl.brainOf(id).mind.traits.sociability; }
  private bold(id: number): number { return 0.6 + 0.8 * this.ctl.brainOf(id).mind.traits.boldness; }
  private rng(id: number) { return stream(this.G, id, SALT.speech); }
  private rctx(id: number): RenderCtx {
    const G = this.G;
    return { names: G.players.map((p) => p.name), zones: G.world.zones.map((z) => z.name), pers: this.pers(id), rng: this.rng(id), dayNum: G.dayNum, night: G.phase === 'night' };
  }
  private saidSet(id: number): Set<string> { let s = this.said.get(id); if (!s) { s = new Set(); this.said.set(id, s); } return s; }
  private usedSet(id: number): Set<string> { let s = this.used.get(id); if (!s) { s = new Set(); this.used.set(id, s); } return s; }
  private alive(id: number): boolean { const p = this.G.players[id]; return !!p && p.alive; }
  private isWolf(id: number): boolean { return this.ctl.sensesOf(id).myRole === 'loup'; }
  private get pack() { return this.ctl.pack; }
  private packOf(a: number, b: number): boolean { return a !== b && this.isWolf(a) && this.ctl.sensesOf(a).packMates.includes(b); }

  /** ajoute une intention ; délai de réaction humain (1,5 à 4 s, un peu plus pour une longue phrase) */
  private want(bot: number, acts: SpeechAct[], prio: number, topic: string, o: { delay?: number; s?: number; to?: number; canned?: Intent['canned']; len?: number } = {}): void {
    const sc = aiCfg.social, now = this.G.time, r = this.rng(bot);
    const delay = o.delay ?? r.range(sc.react[0], sc.react[1]) + Math.min(2, (o.len || 0) * sc.perChar);
    const old = this.intents.find((i) => i.bot === bot && i.topic === topic);
    if (old) { if (old.prio >= prio) return; this.intents.splice(this.intents.indexOf(old), 1); }
    this.intents.push({ bot, acts, prio, due: now + delay, exp: now + delay + sc.expire, topic, s: o.s, to: o.to, canned: o.canned });
    if (this.intents.length > 240) this.intents.splice(0, this.intents.length - 240);
  }

  // ---------- ordonnanceur ----------
  /** un pas : au plus un bot parle par lieu libre */
  tick(): void {
    const G = this.G, now = G.time, key = G.phase + ':' + G.dayNum;
    if (key !== this.phaseKey) { this.phaseKey = key; this.intents = []; this.topicCount.clear(); this.nextFree.clear(); this.last.clear(); }
    if (!this.intents.length) return;
    // le verdict est tombé : on ne commente plus
    if (G.phase === 'council' && G.council && G.council.resolved) { this.intents = []; return; }
    this.intents = this.intents.filter((i) => i.exp > now && this.alive(i.bot) && !G.players[i.bot].human && this.valid(i));
    const best = new Map<string, Intent>();
    for (const i of this.intents) {
      const p = G.players[i.bot];
      if (i.due > now || p.transit > 0) continue;
      const pl = this.place(p);
      if ((this.nextFree.get(pl) ?? 0) > now) continue;
      const b = best.get(pl);
      if (!b || i.prio > b.prio || (i.prio === b.prio && (i.due < b.due || (i.due === b.due && i.bot < b.bot)))) best.set(pl, i);
    }
    for (const [pl, i] of best) {
      this.intents.splice(this.intents.indexOf(i), 1);
      this.emit(i);
      const sc = aiCfg.social, gap = pl === 'G' ? sc.councilGap : sc.zoneGap, r = stream(G, -1, SALT.speech);
      this.nextFree.set(pl, now + r.range(gap[0], gap[1]));
    }
  }
  private valid(i: Intent): boolean {
    for (const a of i.acts) {
      if ((a.k === 'accuse' || a.k === 'askLocation' || a.k === 'voteIntent') && a.target >= 0 && !this.alive(a.target)) return false;
      if ((a.k === 'agree' || a.k === 'disagree') && a.about >= 0 && !this.alive(a.about) && a.stance !== 'claim') return false;
    }
    if (i.topic && (this.topicCount.get(i.topic) || 0) >= this.cap(i.topic)) return false;
    return true;
  }
  private cap(topic: string): number { return topic.startsWith('r:') ? aiCfg.social.topicCap : topic.startsWith('r1:') ? 1 : 99; }

  private emit(i: Intent): void {
    const G = this.G, ctx = this.rctx(i.bot);
    let text = i.canned ? phrase(i.canned.path, ctx, i.canned.o) : i.acts.map((a) => render(a, ctx, { s: i.s, to: i.to, self: i.bot })).filter(Boolean).join(' ');
    // phrases d'ambiance : pas deux fois la même de suite dans la partie
    if (i.acts.length === 1 && i.acts[0].k === 'ambient') {
      for (let k = 0; k < 4 && this.recent.includes(text); k++) text = render(i.acts[0], ctx);
      if (this.recent.includes(text)) return;
      this.recent.push(text); if (this.recent.length > 8) this.recent.shift();
    }
    if (!text) return;
    G.say(i.bot, text, 'chat');
    this.stats.said++;
    if (i.topic) this.topicCount.set(i.topic, (this.topicCount.get(i.topic) || 0) + 1);
    const u = this.usedSet(i.bot);
    for (const a of i.acts) if (a.k === 'accuse') for (const e of a.evidence.slice(0, 2)) if (e.key) u.add(e.key);
    this.ctl.brainOf(i.bot).trace.push(G.time, 'parole', text.slice(0, 80));
    this.deliver(i.bot, i.acts);
  }

  // ---------- ce qu'on entend ----------
  /** livre des actes de parole aux bots qui les entendent, puis prépare leurs réactions */
  deliver(speaker: number, acts: SpeechAct[]): void {
    const G = this.G, sp = G.players[speaker], L = this.listeners(speaker), pl = this.place(sp), night = G.phase === 'night';
    const all = (pc: Percept): Map<number, Verdict | void> => { const m = new Map<number, Verdict | void>(); for (const p of L) m.set(p.id, this.ctl.percept(p.id, pc)); return m; };
    const seer = !!G.claims[speaker];
    for (const a of acts) {
      this.stats.acts[a.k] = (this.stats.acts[a.k] || 0) + 1;
      if (a.k === 'agree' && a.stance === 'claim' && a.about !== speaker && this.packOf(speaker, a.about)) this.stats.covers++;
      switch (a.k) {
        case 'accuse': {
          if (seer && sp.human) all({ kind: 'seerClaim', speaker, target: a.target, camp: 'loups' });
          else all({ kind: 'accuse', speaker, target: a.target, basis: a.basis });
          // un indice de lieu cité (« je l'ai vu au Lac la nuit du meurtre ») peut être vérifié par ceux qui y étaient
          for (const e of a.evidence) if ((e.code === 'E10' || e.code === 'E11') && e.zone !== undefined && e.day !== undefined) all({ kind: 'seenReport', speaker, who: a.target, zone: e.zone, day: e.day, night: true });
          this.last.set(pl, { speaker, act: a, t: G.time });
          this.reactAccuse(speaker, a.target, a.basis, L);
          break;
        }
        case 'defend':
          if (a.target !== speaker) { all({ kind: 'vouch', speaker, target: a.target }); this.last.set(pl, { speaker, act: a, t: G.time }); this.reactDefend(speaker, a.target, L); }
          break;
        case 'claimRole':
          if (a.role === 'voyante') {
            const twice = Object.keys(G.claims).some((k) => +k !== speaker && G.claims[+k]);
            if (!sp.human) G.claims[speaker] = true;
            all({ kind: 'seerClaim', speaker, target: -1, camp: '' });
            this.one(L.filter((p) => !this.isWolf(p.id)), speaker, twice ? 'role.twoSeers' : 'role.seer', 3, 'r1:seer:' + speaker);
          }
          else if (a.role === 'loup') { all({ kind: 'confess', speaker }); this.one(L, speaker, 'role.confess', 6, 'r1:conf:' + speaker); }
          else if (sp.human && this.rng(speaker).chance(0.4)) this.one(L, speaker, 'role.doubt', 2, 'r1:role:' + speaker);
          break;
        case 'revealVision':
          if (!sp.human) G.claims[speaker] = true;
          all({ kind: 'seerClaim', speaker, target: a.target, camp: a.camp });
          if (a.camp === 'loups') { this.last.set(pl, { speaker, act: { k: 'accuse', target: a.target, basis: 'saw', evidence: [], strength: 1 }, t: G.time }); this.reactAccuse(speaker, a.target, 'saw', L); }
          break;
        case 'claimLocation': {
          const P = periodOf(a.when, G.dayNum, night);
          this.asked.delete(speaker);
          const v = all({ kind: 'locClaim', speaker, zone: a.zone, day: P.day, night: P.night });
          this.last.set(pl, { speaker, act: a, t: G.time });
          for (const [id, r] of v) {
            this.count(r);
            if (r === 'contredit') this.want(id, [{ k: 'disagree', with: speaker, about: speaker, stance: 'claim', zone: a.zone, when: a.when }], this.isWolf(id) ? 4 : 7, 'r:claim:' + speaker, { s: speaker });
            else if (r === 'confirmé' && !this.isWolf(id)) this.want(id, [{ k: 'agree', with: speaker, about: speaker, stance: 'claim', zone: a.zone, when: a.when }], 3.5, 'r1:claimok:' + speaker, { s: speaker });
          }
          // un coéquipier couvre l'alibi (inventé ou non) : « c'est vrai, il était avec moi »
          for (const p of L) {
            if (this.pack.level < 2 || !this.packOf(p.id, speaker) || !this.rng(p.id).chance(aiCfg.pack.coverChance)) continue;
            const pk = periodKey(P.day, P.night), mine = this.alibis.get(p.id + ':' + pk) ?? this.ctl.brainOf(p.id).mem.mainZone(pk, p.id).zone;
            if (mine === a.zone || this.pack.lieZone(pk) === a.zone) this.want(p.id, [{ k: 'agree', with: speaker, about: speaker, stance: 'claim', zone: a.zone, when: a.when }], 5, 'r1:cover:' + speaker, { s: speaker });
          }
          break;
        }
        case 'askLocation': {
          this.last.set(pl, { speaker, act: a, t: G.time });
          if (a.target >= 0) {
            this.asked.set(a.target, G.time);
            const t = L.find((p) => p.id === a.target);
            if (t) this.answerWhere(t.id, a.when, speaker, 12);
          } else {
            const r = this.rng(speaker);
            for (const p of L) if (r.chance(0.4)) this.answerWhere(p.id, a.when, speaker, 5, 'r:all:' + speaker);
          }
          break;
        }
        case 'reportSeen': {
          const P = periodOf(a.when, G.dayNum, night);
          const v = all({ kind: 'seenReport', speaker, who: a.who, zone: a.zone, day: P.day, night: P.night });
          this.last.set(pl, { speaker, act: a, t: G.time });
          for (const [id, r] of v) {
            this.count(r);
            if (r !== 'contredit') continue;
            this.want(id, [{ k: 'disagree', with: speaker, about: a.who, stance: 'report', zone: a.zone, when: a.when }], id === a.who ? 8 : 6, 'r:rep:' + speaker + ':' + a.who, { s: speaker });
          }
          break;
        }
        case 'agree': case 'disagree': {
          let { with: w, about, stance } = a;
          if (w < 0 || about < 0 || !stance) {
            const st = this.last.get(pl);
            if (!st || st.speaker === speaker || G.time - st.t > 30) break;
            w = st.speaker;
            const k = st.act.k;
            stance = k === 'accuse' || k === 'revealVision' ? 'accuse' : k === 'defend' ? 'defend' : k === 'claimLocation' ? 'claim' : k === 'reportSeen' ? 'report' : '';
            about = k === 'accuse' || k === 'defend' || k === 'revealVision' ? (st.act as { target: number }).target : k === 'reportSeen' ? st.act.who : w;
            if (!stance) break;
          }
          // ce qu'on approuve ou conteste se traduit en accusation ou en défense
          const pos = a.k === 'agree';
          if (stance === 'accuse') all(pos ? { kind: 'accuse', speaker, target: about, basis: 'vague' } : { kind: 'vouch', speaker, target: about });
          else if (stance === 'defend') all(pos ? { kind: 'vouch', speaker, target: about } : { kind: 'accuse', speaker, target: about, basis: 'vague' });
          else if (stance === 'claim' && pos && about !== speaker) all({ kind: 'vouch', speaker, target: about });
          else if (!pos && w !== speaker) all({ kind: 'accuse', speaker, target: w, basis: 'vague' });
          break;
        }
        case 'callHelp': {
          const helpers = L.filter((p) => p.zone === sp.zone && !this.isWolf(p.id));
          if (helpers.length) this.want(helpers[0].id, [], 9, 'r1:help:' + speaker, { delay: 0.8, canned: { path: 'help.come', o: { to: speaker } } });
          else if (L.length) this.want(L[0].id, [], 3, 'r1:help:' + speaker, { delay: 1.5, canned: { path: 'help.far' } });
          break;
        }
        case 'greet': {
          if (!sp.human || !L.length) break;
          const r = this.rng(speaker), to = L.find((p) => p.id === a.to) ?? r.pick(L);
          this.want(to.id, [{ k: 'greet', to: speaker }], 2.5, 'r1:hi:' + speaker);
          break;
        }
        case 'askInfo': {
          let n = 0;
          for (const p of L) if (n < 2 && !this.isWolf(p.id) && this.planAccusation(p.id, 6)) n++;
          if (!n && L.length) this.want(this.rng(speaker).pick(L).id, [{ k: 'askInfo' }], 1.5, 'r1:info:' + speaker);
          break;
        }
        case 'clarify': { const to = L.find((p) => p.id === a.to); if (to) this.want(to.id, [{ k: 'clarify', to: speaker }], 4, 'r1:clar:' + speaker); break; }
        default: break;
      }
    }
  }
  private count(v: Verdict | void): void { if (v && v !== '?') this.stats.verdicts[v] = (this.stats.verdicts[v] || 0) + 1; }
  /** un seul bot (au hasard) répond par une phrase toute faite */
  private one(L: Player[], speaker: number, path: string, prio: number, topic: string): void {
    if (!L.length) return;
    const b = this.rng(speaker).pick(L);
    this.want(b.id, [], prio, topic, { canned: { path, o: { to: speaker, s: speaker } } });
  }

  /** réactions à une accusation : droit de réponse de l'accusé, puis approbations ou objections argumentées */
  private reactAccuse(speaker: number, target: number, basis: string, L: Player[]): void {
    const t = L.find((p) => p.id === target), rk = 'reply:' + speaker + ':' + this.G.dayNum;
    if (t && !this.saidSet(t.id).has(rk)) {
      this.saidSet(t.id).add(rk);
      const wolf = this.isWolf(t.id), acts: SpeechAct[] = [];
      // « je t'ai vu en loup » contre un villageois : c'est forcément un mensonge, il le dit
      if (!wolf && basis === 'saw') this.want(t.id, [{ k: 'accuse', target: speaker, basis: 'vague', evidence: [], strength: 0.9 }], 9, 'reply:' + speaker, { s: speaker, canned: { path: 'liar', o: { s: speaker } }, delay: this.rng(t.id).range(1.2, 2.5) });
      else {
        acts.push({ k: 'defend', target: t.id });
        const alibi = this.alibi(t.id, defaultWhen(this.G.phase === 'night')), ak = 'gave:' + this.phaseKey;
        if (alibi && this.G.dayNum > 1 && !this.saidSet(t.id).has(ak)) { acts.push(alibi); this.saidSet(t.id).add(ak); }
        this.want(t.id, acts, 9, 'reply:' + speaker, { s: speaker });
      }
    }
    for (const p of L) {
      if (p.id === target) continue;
      const B = this.ctl.brainOf(p.id), b = B.sync(this.ctl.sensesOf(p.id)), P = b.p[target];
      if (this.isWolf(p.id)) {
        // un loup ne défend pas trop visiblement un coéquipier déjà très soupçonné ; il appuie le bouc émissaire
        const pack = this.ctl.sensesOf(p.id).packMates.includes(target), r = this.rng(p.id), hot = b.pub[target] >= 2.5;
        if (pack && !hot && r.chance(0.3)) this.want(p.id, [{ k: 'disagree', with: speaker, about: target, stance: 'accuse' }], 3.5, 'r:acc:' + speaker + ':' + target, { s: speaker });
        else if (!pack && r.chance(target === this.pack.scapegoat() ? 0.6 : 0.3)) this.want(p.id, [{ k: 'agree', with: speaker, about: target, stance: 'accuse' }], 2.5, 'r:acc:' + speaker + ':' + target, { s: speaker });
        continue;
      }
      const ex = evidenceFor(B, target), ev = evidenceAgainst(B, target).find((e) => e.code !== 'R' && e.w >= Math.log(1.8));
      const topic = 'r:acc:' + speaker + ':' + target;
      if ((ex && P < 0.5) || b.cert[target] === -1) this.want(p.id, [{ k: 'disagree', with: speaker, about: target, stance: 'accuse', reason: ex ?? undefined }], 7, topic, { s: speaker });
      else if (ev) this.want(p.id, [{ k: 'agree', with: speaker, about: target, stance: 'accuse', reason: ev }], 6, topic, { s: speaker });
      else if (P >= 0.7) this.want(p.id, [{ k: 'agree', with: speaker, about: target, stance: 'accuse' }], 3, topic, { s: speaker });
    }
  }
  /** réactions à une défense : celui qui a un indice fort contre le défendu proteste */
  private reactDefend(speaker: number, target: number, L: Player[]): void {
    for (const p of L) {
      if (p.id === target || this.isWolf(p.id)) continue;
      const ev = evidenceAgainst(this.ctl.brainOf(p.id), target).find((e) => e.code !== 'R' && e.w >= Math.log(2.5));
      if (ev) this.want(p.id, [{ k: 'disagree', with: speaker, about: target, stance: 'defend', reason: ev }], 5, 'r:def:' + speaker + ':' + target, { s: speaker });
    }
  }

  /** alibi d'un bot pour une période : la zone où il a passé le plus de temps. Un loup qui était sur les lieux
   *  d'un meurtre ment : il cite une zone voisine tranquille, de préférence une où son flair (A3) ne sentait personne,
   *  pour que nul ne puisse le contredire. Une fois choisi, l'alibi ne change plus. */
  private alibis = new Map<string, number>();
  private alibi(id: number, when: When): SpeechAct | null {
    const G = this.G, B = this.ctl.brainOf(id), P = periodOf(when, G.dayNum, G.phase === 'night'), key = id + ':' + periodKey(P.day, P.night);
    const known = this.alibis.get(key);
    if (known !== undefined) return { k: 'claimLocation', zone: known, when };
    const mz = B.mem.mainZone(periodKey(P.day, P.night), id);
    if (mz.zone < 0) return null;
    let zone = mz.zone;
    if (this.isWolf(id) && P.night) {
      const deaths = new Set(B.mem.nightDeaths.filter((d) => d.day === P.day).map((d) => d.zone));
      const myZones = B.mem.presence.get(periodKey(P.day, true))?.get(id);
      const risky = deaths.has(zone) || (myZones && [...myZones.keys()].some((z) => deaths.has(z)));
      if (risky) {
        const sc = B.scent.get(P.day), r = this.rng(id);
        const cand = [...new Set([zone, ...(myZones ? myZones.keys() : [])].flatMap((z) => G.world.zones[z].neighbors as number[]))].filter((z) => !deaths.has(z));
        const pk = periodKey(P.day, true), shared = this.pack.lieZone(pk);
        if (shared !== undefined && !deaths.has(shared)) zone = shared;
        else if (cand.length) {
          cand.sort((a, b) => (sc?.get(a) ?? 1.5) - (sc?.get(b) ?? 1.5) || a - b);
          const quiet = cand.filter((z) => (sc?.get(z) ?? 1.5) === (sc?.get(cand[0]) ?? 1.5));
          zone = r.pick(quiet);
        } else zone = 0;
        this.pack.setLie(pk, zone);
      }
    }
    this.alibis.set(key, zone);
    return { k: 'claimLocation', zone, when };
  }
  private answerWhere(id: number, when: When, asker: number, prio: number, topic = 'ans:' + asker): void {
    const ak = 'gave:' + this.phaseKey;
    if (this.saidSet(id).has(ak)) return;
    this.saidSet(id).add(ak);
    const a = this.alibi(id, when);
    if (a) this.want(id, [a], prio, topic, { s: asker, delay: this.rng(id).range(1.2, 2.8) });
    else this.want(id, [], prio - 4, topic, { s: asker, canned: { path: 'noInfo' } });
  }

  // ---------- parole spontanée ----------
  /** un bot prend la parole de lui-même (appelé par les règles : bavardage, Conseil) */
  speak(id: number): boolean {
    const G = this.G, r = this.rng(id), sc = aiCfg.social, said = this.saidSet(id), day = G.dayNum;
    if (this.planAccusation(id, 0)) return true;
    const s = this.ctl.sensesOf(id), wolf = s.myRole === 'loup';
    const glob = G.phase === 'council';
    // la fausse Voyante annonce chaque jour une « vision » : le bouc émissaire, ou un coéquipier blanchi
    if (wolf && glob && this.pack.counterClaimer === id && day > this.pack.counterDay && !said.has('vision:' + day) && r.chance(aiCfg.pack.fakeVisionChance)) {
      said.add('vision:' + day);
      const sg = this.pack.scapegoat(), mates = s.packMates.filter((m) => this.alive(m));
      const clear = mates.length && r.chance(0.35);
      const t = clear ? r.pick(mates) : sg;
      if (t >= 0) { this.want(id, [{ k: 'revealVision', target: t, camp: clear ? 'village' : 'loups' }], 8, 'vision:' + id, { delay: r.range(0.5, 2) }); return true; }
    }
    // demander à un suspect où il était cette nuit
    if (day > 1 && r.chance((wolf ? sc.askChance * 0.5 : sc.askChance) * this.soc(id))) {
      const B = this.ctl.brainOf(id), b = B.sync(s), prior = s.publicInfo.wolvesTotal / Math.max(1, s.publicInfo.playersTotal);
      const cand = this.listeners(id).filter((p) => !said.has('ask:' + p.id + ':' + day) && (wolf ? !s.packMates.includes(p.id) : b.p[p.id] >= Math.max(0.25, 1.4 * prior)));
      if (cand.length) {
        const t = wolf ? r.pick(cand) : cand.reduce((a, c) => (b.p[c.id] > b.p[a.id] ? c : a));
        said.add('ask:' + t.id + ':' + day);
        this.want(id, [{ k: 'askLocation', target: t.id, when: defaultWhen(G.phase === 'night') }], 4, 'ask:' + t.id, { delay: r.range(0.5, 2) });
        return true;
      }
    }
    // donner son alibi de lui-même, le lendemain d'une nuit meurtrière
    if (day > 1 && glob && !said.has('alibi:' + day) && r.chance((wolf ? sc.alibiChance * 0.3 : sc.alibiChance) * this.soc(id))) {
      const a = this.alibi(id, 'lastNight');
      if (a && !said.has('gave:' + this.phaseKey)) { said.add('alibi:' + day); said.add('gave:' + this.phaseKey); this.want(id, [a], 3, 'alibi:' + id, { delay: r.range(0.5, 2) }); return true; }
    }
    this.want(id, [{ k: 'ambient' }], 1, 'amb:' + id, { delay: r.range(0.3, 1.5) });
    return true;
  }
  /** accusation argumentée, si le bot est assez sûr et ne l'a pas déjà dite aujourd'hui */
  private planAccusation(id: number, bonus: number): boolean {
    const G = this.G, s = this.ctl.sensesOf(id), B = this.ctl.brainOf(id), wolf = s.myRole === 'loup', r = this.rng(id);
    const acc = wolf ? chooseWolfAccusation(B, s, r, this.pack) : chooseAccusation(B, s);
    if (!acc || !this.alive(acc.target)) return false;
    const key = 'acc:' + acc.target + ':' + G.dayNum, said = this.saidSet(id);
    if (said.has(key)) return false;
    // un loup ne cite pas un indice qui accuse… la meute
    const ev = evidenceAgainst(B, acc.target, this.usedSet(id)).filter((e) => !wolf || e.code !== 'R').slice(0, 2).filter((e, k) => k === 0 || e.w >= Math.log(1.5));
    const b = B.sync(s), P = wolf ? Math.min(0.84, 0.5 + ev.reduce((x, e) => x + e.w, 0) * 0.15) : b.p[acc.target];
    if (wolf && acc.target !== this.pack.scapegoat() && r.chance(0.5) && !ev.length) return false;
    said.add(key);
    const basis = ev.some((e) => e.code === 'E01') ? 'saw' : ev.some((e) => e.code === 'E30' || e.code === 'E31') ? 'attack' : acc.basis;
    const acts: SpeechAct[] = [];
    // un loup invente un témoin : « j'ai vu X au Lac cette nuit », là où quelqu'un est mort
    if (wolf && this.pack.level >= 2 && acc.target === this.pack.scapegoat() && r.chance(aiCfg.pack.frameChance * this.bold(id))) {
      const dz = B.mem.nightDeaths.filter((d) => d.day === G.dayNum - 1 && d.subj !== acc.target);
      if (dz.length && this.pack.mayFrame(id)) acts.push({ k: 'reportSeen', who: acc.target, zone: dz[0].zone, when: 'lastNight' });
    }
    // le témoin inventé va jusqu'au bout : « je l'ai vu attaquer » (seul l'accusé sait que c'est faux)
    const lie = acts.length > 0 && r.chance(aiCfg.pack.attackLie);
    acts.push({ k: 'accuse', target: acc.target, basis: lie ? 'attack' : basis, evidence: ev, strength: acts.length ? Math.max(P, 0.75) : P });
    this.want(id, acts, 5 + 4 * P + bonus + (ev[0] && ev[0].w >= Math.log(3) ? 2 : 0), 'acc:' + id + ':' + acc.target, { delay: r.range(0.5, 2) });
    return true;
  }

  // ---------- la Voyante s'est révélée ----------
  /** une Voyante (bot) vient d'annoncer que `target` est un loup : la meute répond. Une fois par partie, un loup
   *  se déclare Voyante à son tour et accuse la vraie ; sinon l'accusé se défend. Dans les deux cas, le village réagit. */
  onSeerClaim(seer: number, target: number): void {
    const G = this.G, L = this.listeners(seer), pk = this.pack;
    this.last.set(this.place(G.players[seer]), { speaker: seer, act: { k: 'accuse', target, basis: 'saw', evidence: [], strength: 1 }, t: G.time });
    const wolves = L.filter((p) => this.isWolf(p.id));
    const r = stream(G, -2, SALT.pack);
    if (pk.level >= 2 && pk.counterClaimer < 0 && wolves.length && r.chance(aiCfg.pack.counterChance)) {
      const others = wolves.filter((p) => p.id !== target);
      const w = others.length && r.chance(0.7) ? r.pick(others) : wolves.find((p) => p.id === target) ?? wolves[0];
      pk.counterClaimer = w.id; pk.counterDay = G.dayNum;
      pk.spare.set(seer, G.dayNum);     // la tuer cette nuit démentirait la fausse Voyante
      this.want(w.id, [{ k: 'claimRole', role: 'voyante' }, { k: 'revealVision', target: seer, camp: 'loups' }], 10, 'counter:' + w.id, { s: seer, delay: r.range(2, 4), canned: { path: 'seer.counter', o: { s: seer } } });
      return;
    }
    this.reactAccuse(seer, target, 'saw', L);
  }

  // ---------- le tchat humain ----------
  /** un humain parle : on analyse sa phrase en actes, on les livre aux bots qui l'entendent */
  hear(id: number, text: string): SpeechAct[] {
    const G = this.G, sp = G.players[id], now = G.time;
    const askedT = this.asked.get(id);
    const res = parse(text, {
      names: G.players.map((p) => p.name), zones: G.world.zones.map((z) => z.name), speaker: id,
      alive: G.players.filter((p) => p.alive).map((p) => p.id), seerClaimed: !!G.claims[id],
      askedWhere: askedT !== undefined && now - askedT < 40, night: G.phase === 'night'
    });
    this.stats.heard++;
    const pl = this.place(sp);
    this.nextFree.set(pl, Math.max(this.nextFree.get(pl) ?? 0, now + aiCfg.social.humanHold));
    // une phrase longue laisse un peu plus de temps avant les réponses
    const len = text.length;
    for (const i of this.intents) if (this.place(G.players[i.bot]) === pl && i.due < now + 1) i.due = now + 1 + Math.min(1.5, len * 0.01);
    this.deliver(id, res.acts);
    return res.acts;
  }
}
