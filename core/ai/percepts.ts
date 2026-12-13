// Observations (percepts) : ce qu'un bot a perçu, livré par le moteur au moment où il le perçoit
// (docs/AI_DESIGN.md §4.2). Le moteur décide qui est témoin (règles de vue existantes) ;
// un percept ne contient jamais que ce que ce bot a pu voir ou entendre.

/** sur quoi repose une accusation entendue */
export type AccuseBasis = 'saw' | 'attack' | 'vague';

export type Percept =
  /** a vu X sous sa forme de loup (transformation ou croisement) : certitude (E01) */
  | { kind: 'wolfSeen'; subj: number }
  /** a vu X attaquer Y ; unprovoked = sans provocation ; wolf = X était transformé */
  | { kind: 'attack'; att: number; vic: number; unprovoked: boolean; wolf: boolean }
  /** a vu X tuer Y de jour */
  | { kind: 'murder'; killer: number; vic: number }
  /** mort annoncée publiquement, avec le rôle révélé (E03) ; night = mort de la nuit passée */
  | { kind: 'death'; subj: number; zone: number; camp: 'village' | 'loups'; role: string; night: boolean; day: number }
  /** X quitte la zone où se trouve le bot, vers la zone voisine `to` */
  | { kind: 'left'; subj: number; from: number; to: number }
  /** X accuse Y dans le tchat (entendu) */
  | { kind: 'accuse'; speaker: number; target: number; basis: AccuseBasis }
  /** X défend Y dans le tchat */
  | { kind: 'vouch'; speaker: number; target: number }
  /** X se déclare voyante ; s'il annonce une vision, target et camp sont renseignés */
  | { kind: 'seerClaim'; speaker: number; target: number; camp: 'village' | 'loups' | '' }
  /** X avoue être un loup (ça arrive avec les humains) */
  | { kind: 'confess'; speaker: number }
  /** vote public au Conseil */
  | { kind: 'vote'; voter: number; target: number; day: number }
  /** vision de la voyante (pour elle seule) : indice fort (E02), une vision pouvant être fausse */
  | { kind: 'vision'; subj: number; camp: 'village' | 'loups' }
  /** cri de mort entendu la nuit dans une zone voisine (avantage A6) */
  | { kind: 'cry'; zone: number }
  /** alibi entendu : X dit avoir été en zone Z pendant la période (jour `day`, de nuit ou non) */
  | { kind: 'locClaim'; speaker: number; zone: number; day: number; night: boolean }
  /** X dit avoir vu Y en zone Z pendant la période */
  | { kind: 'seenReport'; speaker: number; who: number; zone: number; day: number; night: boolean };

/** résultat de la vérification d'un alibi ou d'un témoignage contre sa propre mémoire */
export type Verdict = 'confirmé' | 'contredit' | '?';
