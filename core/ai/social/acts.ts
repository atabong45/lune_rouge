// Actes de parole (docs/AI_DESIGN.md §12.1) : bots et humains passent par le même canal.
// Les bots produisent des actes à partir de leurs croyances puis les rendent en texte (render.ts) ;
// le texte libre des humains est analysé en actes (parser.ts).
import type { AccuseBasis } from '../percepts';

/** moment dont parle une phrase ; converti en période (jour, nuit) au moment où on l'entend */
export type When = 'lastNight' | 'tonight' | 'today' | 'yesterday';
export type RoleWord = 'voyante' | 'chasseur' | 'villageois' | 'loup';

/** indice cité dans une phrase (code de l'Annexe A), avec ce qu'il faut pour le dire */
export interface Evidence {
  code: string;
  /** joueur sur qui porte l'indice */
  subj: number;
  zone?: number;
  /** victime (meurtre, agression, vote contre…) */
  vic?: number;
  /** pour une rumeur (code R) : qui l'a dit */
  src?: number;
  /** jour de l'indice (pour dire « cette nuit » ou « hier ») */
  day?: number;
  /** poids pour le classement : ln(LR) × confiance */
  w: number;
  /** clé de l'indice en mémoire (pour ne pas radoter) */
  key?: string;
}

export type SpeechAct =
  | { k: 'accuse'; target: number; basis: AccuseBasis; evidence: Evidence[]; strength: number }
  | { k: 'defend'; target: number; reason?: Evidence }
  | { k: 'claimRole'; role: RoleWord }
  | { k: 'claimLocation'; zone: number; when: When }
  | { k: 'askLocation'; target: number; when: When }
  | { k: 'reportSeen'; who: number; zone: number; when: When }
  | { k: 'revealVision'; target: number; camp: 'village' | 'loups' }
  /** d'accord / pas d'accord avec ce que `with` vient de dire sur `about` (stance : ce qu'il disait) */
  | { k: 'agree' | 'disagree'; with: number; about: number; stance: 'accuse' | 'defend' | 'claim' | 'report' | ''; reason?: Evidence; zone?: number; when?: When }
  | { k: 'voteIntent'; target: number }
  | { k: 'callHelp' }
  | { k: 'greet'; to: number }
  | { k: 'askInfo' }
  /** « Tu peux préciser ? » (seulement quand on est interpellé par son nom sans être compris) */
  | { k: 'clarify'; to: number }
  | { k: 'ambient' };

export type ActKind = SpeechAct['k'];

/** période (jour, nuit) dont parle `when`, vue depuis le jour `dayNum` (de nuit si `night`) */
export function periodOf(when: When, dayNum: number, night: boolean): { day: number; night: boolean } {
  switch (when) {
    case 'tonight': return night ? { day: dayNum, night: true } : { day: dayNum - 1, night: true };
    case 'lastNight': return { day: dayNum - 1, night: true };
    case 'yesterday': return { day: dayNum - 1, night: false };
    default: return { day: dayNum, night: false };
  }
}
/** `when` par défaut d'un alibi : de jour, on parle de la nuit passée ; la nuit, de la nuit en cours */
export function defaultWhen(night: boolean): When { return night ? 'tonight' : 'lastNight'; }
