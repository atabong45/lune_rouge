/* eslint-disable @typescript-eslint/no-explicit-any -- partie de test manipulée à la main */
// IA des bots, étape 2 : le tchat (actes de parole, analyseur, rendu, file de parole, alibis et A5).
import { describe, expect, it } from 'vitest';
import { Rules as R } from '../core/index';
import { installAI, normalize, parse } from '../core/ai/index';
import { aZone, toneOf } from '../core/ai/social/render';

const names = ['Toi', 'Inès', 'Achille', 'Chantal', 'Rodrigue', 'Jean Paul'];
const zones = ['Village', 'Lac de la Louve', 'Bois de Bafia', 'Erg des Échos'];
const ctx = { names, zones, speaker: 0, alive: [0, 1, 2, 3, 4, 5] };
const acts = (t: string, extra: object = {}) => parse(t, { ...ctx, ...extra }).acts;

describe('IA : analyseur du tchat', () => {
  it('normalise accents, ponctuation et abréviations', () => {
    expect(normalize("J'suis sûr, c'est Inès !")).toBe('j suis sur c est ines !');
    expect(normalize('jsuis sur')).toBe('je suis sur');
    expect(normalize('Lac de la Louve', false)).toBe('lac de la louve');
  });
  it('reconnaît les noms malgré les fautes, débuts de nom et noms en deux mots', () => {
    expect(acts('achile ment')).toEqual([{ k: 'accuse', target: 2, basis: 'vague', evidence: [], strength: 1 }]);
    expect(parse('rodri est louche', ctx).mentions).toEqual([4]);
    expect(parse('jean paul est louche', ctx).mentions).toEqual([5]);
    expect(parse('Chantal, tu fais quoi ?', ctx).acts).toEqual([{ k: 'clarify', to: 3 }]);
  });
  it('ne prend jamais un mot courant pour un prénom', () => {
    for (const t of ['je suis sur la route', 'on va au lac', 'qui est le loup', 'tout le monde au village', 'rien vu cette nuit'])
      expect(parse(t, ctx).mentions).toEqual([]);
  });
  it('accusations, défenses et intentions de vote', () => {
    expect(acts('jsuis sur que Inès est un loup')).toEqual([{ k: 'accuse', target: 1, basis: 'vague', evidence: [], strength: 1 }]);
    expect(acts('rodrigue c est pas un loup')).toEqual([{ k: 'defend', target: 4 }]);
    const v = acts('je vote contre Achille');
    expect(v.map((a) => a.k)).toEqual(['accuse', 'voteIntent']);
  });
  it('alibis, questions et témoignages avec la zone et le moment', () => {
    expect(acts('j etais au lac cette nuit')).toEqual([{ k: 'claimLocation', zone: 1, when: 'tonight' }]);
    expect(acts('au bois', { askedWhere: true })).toEqual([{ k: 'claimLocation', zone: 2, when: 'lastNight' }]);
    expect(acts('ines etait au bois hier soir')).toEqual([{ k: 'reportSeen', who: 1, zone: 2, when: 'lastNight' }]);
    expect(acts('achille t etais ou cette nuit ?')).toEqual([{ k: 'askLocation', target: 2, when: 'tonight' }]);
    expect(acts('j ai vu Inès attaquer Chantal')[0]).toMatchObject({ k: 'accuse', target: 1, basis: 'attack' });
  });
  it('« loup » ne désigne pas la zone du Lac de la Louve', () => {
    expect(acts('jsuis sur que Inès est un loup').some((a) => a.k === 'claimLocation')).toBe(false);
    expect(parse('je suis le loup ?', ctx).acts.some((a) => a.k === 'claimLocation')).toBe(false);
  });
  it('salutations, appel à l\'aide, rôle annoncé et phrases non comprises', () => {
    expect(acts('salut tout le monde')).toEqual([{ k: 'greet', to: -1 }]);
    expect(acts('au secours !')[0]).toEqual({ k: 'callHelp' });
    expect(acts('je suis la voyante')[0]).toMatchObject({ k: 'claimRole' });
    expect(acts('il fait beau')).toEqual([{ k: 'ambient' }]);
  });
});

describe('IA : rendu des phrases', () => {
  it('accorde « au », « à la », « aux », « à l\' »', () => {
    expect(aZone('Village')).toBe('au Village');
    expect(aZone('Erg des Échos')).toBe("à l'Erg des Échos");
    expect(aZone('Bois de Bafia')).toBe('au Bois de Bafia');
  });
  it('le ton suit la certitude', () => {
    expect(toneOf(0.95)).toBe('sure'); expect(toneOf(0.6)).toBe('louche'); expect(toneOf(0.2)).toBe('faible');
  });
});

type Line = { t: number; from: number; text: string; kind: string; zone: number; phase: string };
function botGame(seed: number, n = 10, survive = true) {
  const G: any = R.newGame({ seed, n, autoplay: true, headless: true });
  const ai = installAI(G, { survive });
  const lines: Line[] = [], say = G.say;
  G.say = (from: number, text: string, kind?: string, zone?: number) => { say(from, text, kind, zone); const m = G.log[G.log.length - 1]; lines.push({ ...m, phase: G.phase }); };
  let g = 0; while (!G.over && g++ < 60000) { R.step(G, 0.25); G.events.length = 0; }
  return { G, ai, lines };
}

describe('IA : la file de parole des bots', () => {
  it('les bots discutent, vérifient des alibis et en tirent des indices', () => {
    let contra = 0, conf = 0, e20 = 0, said = 0;
    // la couche de dialogue seule (sans l'étape 3) : avec le regroupement de nuit, il y a moins de meurtres,
    // donc moins de mensonges à démasquer, et une contradiction devient rare sur trois parties
    for (const seed of [5, 11, 23, 37, 41, 53, 67, 71]) {
      const { ai } = botGame(seed, 10, false);
      said += ai.social.stats.said;
      contra += ai.social.stats.verdicts['contredit'] || 0; conf += ai.social.stats.verdicts['confirmé'] || 0;
      for (const b of ai.brains.values()) for (const f of b.mem.facts.values()) if (f.code === 'E20') e20++;
    }
    expect(said).toBeGreaterThan(60);
    expect(conf).toBeGreaterThan(0);
    expect(contra).toBeGreaterThan(0);
    expect(e20).toBeGreaterThan(0);
  });
  it('avec l\'étape 3 (survie), les bots discutent toujours et vérifient les alibis', () => {
    let said = 0, conf = 0;
    for (const seed of [5, 11]) { const { ai } = botGame(seed); said += ai.social.stats.said; conf += ai.social.stats.verdicts['confirmé'] || 0; }
    expect(said).toBeGreaterThan(60);
    expect(conf).toBeGreaterThan(0);
  });
  it('au Conseil, les bots ne se coupent pas la parole (au moins 2 s entre deux messages)', () => {
    const { lines } = botGame(7, 12);
    const council = lines.filter((l) => l.phase === 'council' && l.from >= 0 && l.kind === 'chat');
    expect(council.length).toBeGreaterThan(5);
    let close = 0;
    for (let i = 1; i < council.length; i++) if (council[i].t - council[i - 1].t < 1.99) close++;
    expect(close / council.length).toBeLessThan(0.1);
  });
  it('une même graine donne exactement le même tchat', () => {
    const a = botGame(31, 8).lines.map((l) => l.from + ':' + l.text).join('\n');
    const b = botGame(31, 8).lines.map((l) => l.from + ':' + l.text).join('\n');
    expect(a).toBe(b);
  });
  it('un humain qui demande un alibi reçoit une réponse', () => {
    const G: any = R.newGame({ seed: 3, n: 10, headless: true });
    installAI(G);
    while (!(G.dayNum === 2 && G.phase === 'council') && !G.over) R.step(G, 0.05);
    // un bot qui n'a pas encore donné son alibi pendant ce Conseil (sinon il ne le répète pas)
    const target = G.players.find((p: any) => p.alive && !p.human && p.transit <= 0);     // un bot présent (pas encore en chemin)
    const from = G.seq;
    R.humanSay(G, `${target.name} t etais ou cette nuit ?`);
    for (let i = 0; i < 20 * 8 && !G.over; i++) R.step(G, 0.05);
    const answers = G.log.filter((m: any) => m.id > from && m.from === target.id);
    expect(answers.length).toBeGreaterThan(0);
  });
});
