// Analyseur du tchat humain (docs/AI_DESIGN.md §12.4), sans IA, en trois passes :
// 1. normalisation (minuscules, accents, abréviations courantes du tchat) ;
// 2. entités : joueurs (correspondance floue), zones, rôles, moments (« cette nuit », « hier »…) ;
// 3. classification par mots-clés pondérés en actes de parole. Une phrase peut donner plusieurs actes.
// Ce qui n'est pas compris donne `ambient` (ou `clarify` si on a interpellé un bot par son nom).
import type { AccuseBasis } from '../percepts';
import type { RoleWord, SpeechAct, When } from './acts';

export interface ParseCtx {
  /** noms des joueurs, par identifiant */
  names: readonly string[];
  /** noms des zones, par identifiant */
  zones: readonly string[];
  /** qui parle (ne se désigne pas lui-même) */
  speaker: number;
  /** joueurs vivants qu'on peut désigner */
  alive: readonly number[];
  /** l'orateur s'est déjà annoncé Voyante */
  seerClaimed?: boolean;
  /** on vient de demander à l'orateur où il était (une réponse « au Lac » suffit alors) */
  askedWhere?: boolean;
  /** de nuit (pour le moment par défaut d'un alibi) */
  night?: boolean;
}

export interface ParseResult {
  acts: SpeechAct[];
  /** joueurs cités, dans l'ordre */
  mentions: number[];
  question: boolean;
  /** texte normalisé (pour les tests et la trace) */
  norm: string;
}

const ABBREV: Record<string, string> = {
  jsuis: 'je suis', chuis: 'je suis', chui: 'je suis', jsui: 'je suis', jpense: 'je pense', jcrois: 'je crois', jai: 'j ai', g: 'j ai',
  jetais: 'j etais', jetai: 'j etais', tetais: 't etais', tetai: 't etais', cest: 'c est', c: 'c est', tkt: 't inquiete pas',
  slt: 'salut', bjr: 'bonjour', bsr: 'bonsoir', pk: 'pourquoi', pq: 'pourquoi', pourkoi: 'pourquoi', vs: 'vous', ds: 'dans', pr: 'pour',
  bcp: 'beaucoup', qq1: 'quelqu un', qqn: 'quelqu un', kelkun: 'quelqu un', tt: 'tout', tjrs: 'toujours', tjr: 'toujours',
  jsp: 'je sais pas', jvois: 'je vois', ya: 'il y a', mwa: 'moi', twa: 'toi', ki: 'qui', ke: 'que', koi: 'quoi', kwa: 'quoi',
  nn: 'non', ui: 'oui', wi: 'oui', ouai: 'ouais', dacc: 'd accord', dac: 'd accord', dak: 'd accord', daccord: 'd accord',
  louve: 'loup', loups: 'loup', louves: 'loup', garou: 'garou', lg: 'loup', mtn: 'maintenant', stp: 's il te plait', svp: 's il vous plait',
  menteuse: 'menteur', menteurs: 'menteur', suspecte: 'suspect', innocente: 'innocent', coupables: 'coupable', jvote: 'je vote',
  jlai: 'je l ai', jle: 'je le', jla: 'je la', jdis: 'je dis', ptet: 'peut etre', pt: 'peut etre', auj: 'aujourd hui', ajd: 'aujourd hui'
};

/** mots courants qui ne doivent jamais passer pour un prénom par correspondance floue */
const STOP = new Set(('le la les un une des de du d l au aux a et ou est es suis sont etait etais etre ete avec pour par sur sous dans '
  + 'pas plus moins tres trop tout tous toute toutes rien qui que quoi quand comment pourquoi oui non ouais moi toi lui elle eux nous '
  + 'vous ils elles mon ma mes ton ta tes son sa ses ce cet cette ces car mais donc ni ne n se sa si il on j je tu t m me te '
  + 'loup garou voyante chasseur villageois village nuit jour hier soir matin vu vue voir vote votez voter accuse suspect louche bien '
  + 'vrai faux dit dis fait fais sais peux veux vas va vais aller alle allee reste passe passer parti partie mort morte tue tuer attaque '
  + 'menteur ment mens chez entre vers pres loin aussi encore deja jamais toujours alors puis peut etre lac bois foret mont monts '
  + 'plaine savane prairie sylve desert dunes erg pics roches toundra glacier neiges volcan cratere brasier marais etang lune echos '
  + 'cendres silence argile hibou crepuscule pierres pas mille sept vieux chene corbeau brumes ancetres griot ').split(/\s+/).filter(Boolean));
/** petits mots ignorés dans les noms de zones */
const ZSTOP = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'd', 'l', 'a', 'au', 'aux']);
/** mots du loup : ne désignent jamais une zone (« Lac de la Louve ») dans une accusation */
const ZWOLF = new Set(['loup', 'loups', 'louve', 'louves', 'garou', 'garous', 'lg']);

/** minuscules, sans accents ni ponctuation ; `abbrev` : développe aussi les abréviations du tchat */
export function normalize(text: string, abbrev = true): string {
  let s = String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/[’`´]/g, "'").replace(/[^a-z0-9'?!\s-]/g, ' ').replace(/['-]/g, ' ');
  const w = s.split(/\s+/).filter(Boolean);
  return (abbrev ? w.map((x, i) => (x === 'c' && w[i + 1] === 'est' ? x : ABBREV[x] ?? x)) : w).join(' ').replace(/\s+/g, ' ').trim();
}

/** distance d'édition bornée (on ne s'intéresse qu'à ≤ 1) */
function lev1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}

interface Hit { id: number; pos: number }

/** joueurs cités : nom exact, début de nom (≥ 3 lettres) ou une faute de frappe (≥ 4 lettres) */
export function findPlayers(tokens: readonly string[], names: readonly string[], skip: number, alive?: readonly number[]): Hit[] {
  const cand = (alive ?? names.map((_, i) => i)).filter((i) => i !== skip);
  const norms = new Map<number, string>(cand.map((i) => [i, normalize(names[i]).replace(/\s+/g, '')]));
  const hits: Hit[] = [], seen = new Set<number>();
  for (let pos = 0; pos < tokens.length; pos++) {
    const one = tokens[pos], two = pos + 1 < tokens.length ? one + tokens[pos + 1] : '';
    let exact = -1;
    for (const [id, nm] of norms) if (nm === one || (two && nm === two)) { exact = id; break; }
    let id = exact;
    if (id < 0 && !STOP.has(one)) {
      const pre = [...norms].filter(([, nm]) => one.length >= 3 && nm.length >= 4 && nm.startsWith(one));
      const fz = [...norms].filter(([, nm]) => one.length >= 4 && nm.length >= 4 && lev1(one, nm));
      if (pre.length === 1) id = pre[0][0]; else if (!pre.length && fz.length === 1) id = fz[0][0];
    }
    if (id >= 0 && !seen.has(id)) { seen.add(id); hits.push({ id, pos }); }
  }
  return hits;
}

/** zone citée : celle dont on retrouve le plus de mots (sans ambiguïté) ; « village » désigne la zone 0 */
export function findZone(tokens: readonly string[], zones: readonly string[]): Hit | null {
  let best = -1, bestS = 0, tie = false, bestPos = -1;
  zones.forEach((nm, id) => {
    const words = normalize(nm, false).split(' ').filter((w) => !ZSTOP.has(w));
    let s = 0, pos = -1;
    for (const w of words) {
      const p = tokens.findIndex((t) => t === w || (w.length >= 5 && t.length >= 5 && lev1(t, w)));
      if (p >= 0) { s++; if (pos < 0) pos = p; }
    }
    if (!s) return;
    const sc = s + (s === words.length ? 0.5 : 0);
    if (sc > bestS) { bestS = sc; best = id; tie = false; bestPos = pos; } else if (sc === bestS) tie = true;
  });
  return best >= 0 && !tie ? { id: best, pos: bestPos } : null;
}

function findWhen(s: string): When | null {
  if (/\b(la nuit derniere|hier soir|hier nuit|l autre nuit)\b/.test(s)) return 'lastNight';
  if (/\b(cette nuit|la nuit|cette nuit la|pendant la nuit|de nuit)\b/.test(s)) return 'tonight';
  if (/\bhier\b/.test(s)) return 'yesterday';
  if (/\b(aujourd hui|ce matin|tout a l heure|cet apres midi|tantot|ce jour)\b/.test(s)) return 'today';
  return null;
}

const has = (s: string, re: RegExp): boolean => re.test(s);
const RX = {
  help: /\b(a l aide|au secours|aidez moi|aidez nous|aide moi|help|venez vite|a moi)\b/,
  greet: /\b(salut|bonjour|bonsoir|hello|coucou|yo|cc|hey|salam|wesh)\b/,
  claimRole: /\bje suis (?:la |le |un |une )?(voyante|chasseur|villageois|innocent|loup)\b/,
  notWolfSelf: /\bje (?:ne )?suis pas (?:un |une |le |la )?loup\b/,
  askWhere: /\b(ou (?:etais|etiez|etait|es|etes) (?:tu|vous|il|elle)|(?:tu|t|vous|il|elle) (?:etais|etiez|etait|es alle|as passe|traines|traînais) ou|ou (?:tu|t) (?:etais|es alle|as passe|traines)|ou (?:etait|etais) \w+|t etais ou|vous etiez ou|tu etais ou|ou ca)\b/,
  claimLoc: /\b(j etais|je suis reste|je suis alle|je suis passe|j ai passe|j ai dormi|je dormais|je traine|je trainais|moi au|moi a|moi j etais|on etait|nous etions|j y etais|je suis (?:au|a|aux|dans|vers|pres|chez))\b/,
  sawSomeone: /\bj ai vu\b|\bje l ai vu\b|\bje les ai vu\b/,
  wolfWord: /\b(loup|transform\w*|garou)\b/,
  attackWord: /\b(attaqu\w*|tuer|tue|tuee|frapp\w*|egorg\w*|assassin\w*|tueur)\b/,
  accuse: /\b(accuse|suspect|louche|coupable|menteur|ment|mens|assassin|tueur|mefie|mefiez|vote contre|votez contre|votez|je vote|c est lui|c est elle|c est le loup|sus|chelou|bizarre|cache quelque chose)\b/,
  vote: /\b(?:je vote|votez|on vote|vote)\b(?: (?:contre|pour))?/,
  defend: /\b(innocent|confiance|garant|gentil|honnete|laissez|je le crois|je la crois|clean|il dit vrai|elle dit vrai|pas lui|pas elle|il est cool|elle est cool|j etais avec|etait avec moi|il etait avec moi|elle etait avec moi)\b/,
  negWolf: /\b(?:pas|jamais) (?:un |une |le |la )?loup\b|\bn est pas (?:un |une |le |la )?loup\b/,
  agree: /^(oui|ouais|exact|exactement|d accord|je confirme|pareil|moi aussi|c est vrai|grave|carrement|tout a fait|bien vu|ok|okay|valide|je suis d accord|vrai)\b/,
  disagree: /^(non|faux|n importe quoi|pas d accord|c est faux|mensonge|tu mens|il ment|elle ment|n imp|je suis pas d accord|pas du tout|absolument pas|arrete)\b/,
  askInfo: /\b(qui|quelqu un|des infos|vu quelque chose|vous avez vu|un avis|qu en pensez|une idee|des idees|on fait quoi|on vote qui)\b/,
  vision: /\b(vision|sonde|inspecte|ma boule|j ai vu que|j ai vu dans)\b/,
  village: /\b(villageois|innocent|gentil|clean|du village|pas un loup|pas loup)\b/
};

export function parse(text: string, ctx: ParseCtx): ParseResult {
  const n = normalize(text), tokens = n.split(' ').filter(Boolean), acts: SpeechAct[] = [];
  const question = /\?/.test(text) || /^(est ce que|qui|ou|pourquoi|comment|quand)\b/.test(n);
  const players = findPlayers(tokens, ctx.names, ctx.speaker, ctx.alive);
  const mentions = players.map((h) => h.id), first = mentions[0] ?? -1;
  // zones : texte sans abréviations (« louve » ≠ « loup »), et jamais sur les mots du loup
  const ztok = normalize(text, false).split(' ').filter((t) => !ZWOLF.has(t));
  const zone = findZone(ztok, ctx.zones), when = findWhen(n);
  const w: When = when ?? (ctx.night ? 'tonight' : 'lastNight');
  const push = (a: SpeechAct): void => { acts.push(a); };

  if (has(n, RX.help)) push({ k: 'callHelp' });

  // rôles
  let role: RoleWord | null = null;
  const rm = RX.claimRole.exec(n);
  if (has(n, RX.notWolfSelf)) role = 'villageois';
  else if (rm) role = rm[1] === 'innocent' ? 'villageois' : (rm[1] as RoleWord);
  const seer = ctx.seerClaimed || role === 'voyante';
  if (role) push({ k: 'claimRole', role });

  // vision de la voyante : « Paul est un loup » après s'être annoncée (ou avec « ma vision »)
  if (first >= 0 && (seer || has(n, RX.vision)) && (has(n, RX.wolfWord) || has(n, RX.village))) {
    if (!seer) push({ k: 'claimRole', role: 'voyante' });
    const camp = has(n, RX.negWolf) || (has(n, RX.village) && !/\b(?:est|c est) (?:un |une |le |la )?loup\b/.test(n)) ? 'village' : 'loups';
    push({ k: 'revealVision', target: first, camp });
    return { acts, mentions, question, norm: n };
  }

  // où étais-tu ?
  if (has(n, RX.askWhere)) {
    push({ k: 'askLocation', target: first, when: w });
    return { acts, mentions, question: true, norm: n };
  }

  // j'ai vu X (au Lac / en loup / attaquer)
  const saw = has(n, RX.sawSomeone);
  if (saw && first >= 0) {
    if (has(n, RX.wolfWord) && !has(n, RX.negWolf)) push({ k: 'accuse', target: first, basis: 'saw', evidence: [], strength: 1 });
    else if (has(n, RX.attackWord)) push({ k: 'accuse', target: first, basis: 'attack', evidence: [], strength: 1 });
    if (zone) push({ k: 'reportSeen', who: first, zone: zone.id, when: w });
  } else if (first >= 0 && zone && new RegExp('\\b(etait|etais|traine|trainait|rodait|allait|partait|est alle|est allee|est parti)\\b').test(n) && !has(n, RX.claimLoc)) {
    push({ k: 'reportSeen', who: first, zone: zone.id, when: w });
  }

  // alibi : « j'étais au Lac » (ou « au Lac » quand on vient de me le demander)
  if (zone && (has(n, RX.claimLoc) || (ctx.askedWhere && !saw && (first < 0 || has(n, /\bavec\b/))))) push({ k: 'claimLocation', zone: zone.id, when: w });

  // accusation, défense, vote
  if (first >= 0 && !acts.some((a) => a.k === 'accuse')) {
    const neg = has(n, RX.negWolf) || /\b(c est pas|ce n est pas|n est pas) (lui|elle|\w+)\b/.test(n);
    const accScore = (has(n, RX.accuse) ? 2 : 0) + (has(n, RX.wolfWord) ? 1.5 : 0) + (has(n, RX.attackWord) ? 1 : 0) + (has(n, RX.vote) ? 1.5 : 0);
    const defScore = (has(n, RX.defend) ? 2 : 0) + (neg ? 2 : 0);
    if (defScore > 0 && defScore >= accScore) push({ k: 'defend', target: first });
    else if (accScore >= 1.5) {
      const basis: AccuseBasis = has(n, RX.attackWord) && saw ? 'attack' : 'vague';
      push({ k: 'accuse', target: first, basis, evidence: [], strength: 1 });
      if (has(n, RX.vote)) push({ k: 'voteIntent', target: first });
      // « menteur » visant deux personnes : la seconde est souvent celle qu'on défend
    }
  }

  // réactions courtes
  if (!acts.length || acts.every((a) => a.k === 'callHelp')) {
    if (has(n, RX.disagree)) push({ k: 'disagree', with: first, about: -1, stance: '' });
    else if (has(n, RX.agree)) push({ k: 'agree', with: first, about: -1, stance: '' });
  }
  if (!acts.length && has(n, RX.greet)) push({ k: 'greet', to: first });
  if (!acts.length && (question || has(n, RX.askInfo)) && has(n, RX.askInfo)) push({ k: 'askInfo' });
  if (!acts.length) push(first >= 0 ? { k: 'clarify', to: first } : { k: 'ambient' });
  return { acts, mentions, question, norm: n };
}
