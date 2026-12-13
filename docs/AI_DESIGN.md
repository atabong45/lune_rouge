# Lune Rouge — Conception de l'IA des bots (v1)

> Statut : **conception validée, implémentation en cours** (v1.1 : triche contrôlée, §4 bis ; v1.2 : réglages des avantages par l'hôte au lancement, §4 bis.5, et étape 0 faite ; v1.3 : étape 1 faite, voir §16). Ce document est la référence pour l'implémentation : chaque étape du plan (§16) renvoie aux sections qui la décrivent.
>
> Public visé : un développeur TypeScript avec environ un an d'expérience. Toutes les techniques retenues sont classiques en jeu vidéo, documentées, et se codent sans bibliothèque ni expert : pas de LLM, pas d'apprentissage par renforcement, pas de réseau de neurones.

## Sommaire

1. Objectifs et contraintes
2. Diagnostic de l'IA actuelle
3. Vue d'ensemble : le « cerveau » d'un bot en couches
4. Perception : ce que le bot a le droit de savoir
4 bis. Triche contrôlée : les avantages accordés aux bots
5. Mémoire : faits datés, confiance, oubli
6. Croyances : qui est loup, qui ment, qui croit quoi
7. Décision : quelle technique et pourquoi
8. Objectifs, plans et actions
9. Engagement, interruptions et réévaluation (le point clé)
10. Économie, survie et cohérence entre zones vues et non vues
11. Combat tactique
12. Social : dialogue, arguments, alibis, votes
13. Rôles : loups, voyante, chasseur, villageois
14. Personnalités et niveaux de difficulté
15. Performance, latence et déterminisme
16. Plan d'implémentation par étapes
17. Tests, métriques et réglage par simulation
18. Risques et pièges
19. Annexes (tables de valeurs, courbes, exemple de journée)

---

## 1. Objectifs et contraintes

### Ce que le joueur doit ressentir

- Les bots **jouent la même partie que lui** : ils minent, craftent, s'équipent, rentrent avant la nuit, se regroupent, se battent, et leurs objets viennent de vraies ressources.
- Les bots **raisonnent** : un villageois accuse quelqu'un *parce qu'*il l'a vu dans la zone du meurtre, ou parce que son alibi ne tient pas, et il le dit avec ces faits.
- Les loups **mentent de façon cohérente** : alibi préparé, bouc émissaire choisi, couverture mutuelle discrète, parfois sacrifice d'un coéquipier perdu.
- Les bots peuvent **soupçonner un humain pour de bonnes raisons** et **être convaincus par un bon argument**, mais pas par n'importe quelle phrase.
- Les bots **ne trichent pas gratuitement** : par défaut, un bot ne connaît que ce qu'il a vu, entendu, ou ce que son rôle lui donne. Quelques **avantages contrôlés** sont accordés là où ils remplacent un système trop coûteux ou compensent une capacité humaine qu'un bot n'a pas (lire un visage, explorer une carte d'un coup d'œil) : ils sont listés au §4 bis, bornés, réglables par niveau, et ne donnent jamais une certitude sur un rôle.

### Contraintes techniques

| Contrainte | Conséquence pour la conception |
|---|---|
| La même `Room` tourne sur le serveur (20 Hz, jusqu'à ~100 salons de 30 joueurs) et dans un téléphone (solo hors ligne) | Budget de calcul strict, réparti dans le temps ; aucune dépendance Node ; aucun thread obligatoire |
| Information cachée côté serveur (`know` ne contient que ce que CE joueur a vu) | Une façade de perception est l'accès normal d'un bot à l'état du jeu (§4) ; les seules exceptions passent par un module `Oracle` qui liste les avantages autorisés (§4 bis) |
| Déterminisme par graine (`G.rng`, `tools/sim.ts`) | Un flux aléatoire par bot, aucun `Math.random`, découpage du calcul par unités de travail et non par horloge réelle (§15) |
| Deux niveaux de simulation : zone vue (`ZoneSim`, positions réelles) et zone non vue (résolution abstraite dans `rules.ts`) | Les mêmes objectifs et les mêmes actions, avec deux exécuteurs interchangeables et une conversion propre à chaque transition (§10) |
| Code hérité en `@ts-nocheck` dans `rules.ts` | Le nouveau code vit dans `core/ai/` en TypeScript strict ; `rules.ts` l'appelle par quelques points d'entrée |
| Un développeur, pas d'expert | Des modèles simples et lisibles, des valeurs dans un fichier JSON, un outil de trace pour comprendre chaque décision |

### Hors périmètre

- Pas de génération libre de texte : les bots parlent par gabarits remplis avec leurs faits (§12.3).
- Pas d'apprentissage en ligne pendant la partie. Le seul « apprentissage » est un réglage hors ligne des poids par simulation (§17.4).

---

## 2. Diagnostic de l'IA actuelle

Lecture de `core/rules.ts` et `core/zonesim.ts` (main, décembre 2026).

| Comportement | Où | Problème |
|---|---|---|
| Équipement amélioré par tirage toutes les 26 à 46 s | `upgradeBot` | Aucun minage réel, aucune ressource consommée, aucune forge ; un bot hors vue « s'équipe » sans rien faire |
| Déplacement de jour toutes les 30 à 75 s, au hasard avec un biais vers les biomes riches | `botMoveDay` | Pas de but : le bot change de zone en plein travail, ne rentre pas avant la nuit |
| Bots visibles : marche aléatoire et drapeaux de récolte factices | `ZoneSim.wander` | Animation de minage sans minerai ; `Math.random` rend la partie non reproductible dès qu'un humain regarde |
| Soupçons à incréments fixes (`addSus(o, id, 7)`) | partout | Aucune notion de probabilité ni de nombre de loups restants ; un indice faible répété dix fois vaut une preuve |
| Choix de la victime par les loups | `pickTarget` | **Triche** : le loup connaît les occupants de toutes les zones et le nombre de témoins partout |
| Inspection de la voyante | `voyanteBot` | Trie par `sus[0]` (soupçon envers le joueur 0) puis tire au hasard dans la liste : le tri ne sert à rien |
| Votes | `botVote` | Tirage pondéré ; les loups votent selon les déclarations publiques mais sans stratégie ; le premier soir, 88 % de « personne » codé en dur |
| Paroles | `botSpeak`, `humanSay` | Phrases toutes faites, accusations des loups au hasard (« ce chapeau me dit quelque chose »), réactions au tchat humain par expressions régulières sans mémoire ni vérification |
| Nuit des villageois | `villagerNightAI` | Une chance sur deux de rentrer vers le village toutes les 20 à 45 s ; aucun regroupement |

Note : depuis ta remarque du 13/12, cette omniscience n'est plus rejetée par principe ; elle est remplacée par un avantage borné et thématique, le flair du loup (A3, §4 bis), qui couvre seulement les zones proches.

Ce qui est bon et qu'on garde : le moteur de combat abstrait (`fightsTick`, `power`), les règles de témoins (transformation vue, agression vue), la séparation zone vue / non vue, le registre des rôles, et `tools/sim.ts`.

---

## 3. Vue d'ensemble : le « cerveau » d'un bot en couches

Chaque joueur (bot **et** humain, voir §3.3) possède un `Brain`. Le cerveau est découpé en couches qui tournent à des fréquences différentes : ce qui doit réagir vite est peu coûteux, ce qui coûte cher tourne rarement.

```
                  événements du jeu (rules.ts, ZoneSim, tchat)
                                   │
                         ┌─────────▼─────────┐
   chaque événement      │  1. PERCEPTION    │  filtre : « est-ce que CE bot pouvait le voir/l'entendre ? »
                         └─────────┬─────────┘
                         ┌─────────▼─────────┐
   à chaque perception   │  2. MÉMOIRE       │  faits datés + confiance + oubli
                         └─────────┬─────────┘
                         ┌─────────▼─────────┐
   sur nouveau fait      │  3. CROYANCES     │  P(loup) par joueur, crédibilité, opinion publique
   (+ recalcul au Conseil)└────────┬─────────┘
                         ┌─────────▼─────────┐
   ~0,5 Hz + événements  │  4. DÉLIBÉRATION  │  utility : quel objectif maintenant ? (avec engagement)
                         └─────────┬─────────┘
                         ┌─────────▼─────────┐
   au changement d'obj.  │  5. PLANIFICATION │  HTN léger : objectif → suite de tâches
                         └─────────┬─────────┘
                         ┌─────────▼─────────┐
   5–20 Hz (vue)         │  6. EXÉCUTION     │  actions concrètes : exécuteur ZoneSim ou exécuteur abstrait
   1 Hz (non vue)        └─────────┬─────────┘
                         ┌─────────▼─────────┐
   chaque tick (vue)     │  0. RÉFLEXES      │  esquive, riposte, fuite immédiate : préemptent tout
                         └───────────────────┘
       en parallèle :      SOCIAL (dialogue) — intentions de parole, tours de parole, votes
```

### 3.1 Principe de séparation

- **Penser** (couches 3 à 5) ne modifie jamais le monde. Ce sont des fonctions qui lisent un instantané et produisent une décision.
- **Agir** (couches 0 et 6) applique les décisions par les mêmes voies que les humains : intentions validées, dégâts via `R.damage`, récolte via les fonctions de `ZoneSim`.
- Le **social** produit des actes de parole (§12) qui passent par `G.say`, donc par le même filtrage de tchat local/global que les humains.

### 3.2 Pourquoi des couches à fréquences différentes

Un bot qui recalcule tout à chaque tick est soit lent, soit bête (on simplifie pour tenir le budget). Ici :

- les réflexes coûtent quelques comparaisons et tournent à chaque tick, uniquement pour les bots incarnés (zone vue) ;
- la délibération coûte ~100 évaluations de courbes et tourne environ toutes les 2 s, **plus** immédiatement sur un événement important (§9.4) ;
- les croyances se mettent à jour par incréments à chaque fait, et une passe complète de normalisation ne tourne qu'aux moments clés (aube, Conseil, mort).

### 3.3 Les humains ont aussi un cerveau (perception seule)

Quand un humain s'absente, un bot reprend son personnage (`R.takeOver`). Aujourd'hui, ce bot repart sans mémoire. Avec la conception proposée, **chaque personnage humain a un cerveau en mode « perception seule »** : il enregistre ce que le personnage a vu et entendu (le même filtre que l'humain lui-même), sans décider. À la reprise, le bot a toute la mémoire du personnage. Coût : celui de la perception et de la mémoire, faible (§15).

---

## 4. Perception : ce que le bot a le droit de savoir

### 4.1 La façade `Senses`

Le cerveau ne reçoit **jamais** l'objet `G` ni les objets `Player` complets. Il reçoit une façade :

```ts
interface Senses {
  readonly selfId: number;
  readonly now: number;                       // G.time
  readonly phase: Phase; readonly dayNum: number; readonly phaseLeft: number;
  readonly myRole: RoleId;                    // son propre rôle
  readonly packMates: readonly number[];      // seulement si loup (connaissance légitime)
  readonly publicInfo: PublicInfo;            // nb de loups initial (affiché au salon), morts et rôles révélés, Brume annoncée
  self(): SelfView;                           // sa vie, son inventaire, sa forme, sa zone
  visiblePlayers(): readonly PlayerView[];    // ceux de sa zone qu'il peut voir maintenant
  visibleNodes(kind: NodeKind): readonly NodeView[];  // minerais, arbres… (zone vue seulement)
  zoneGraph(): ZoneGraphView;                 // graphe et biomes (public), Brume (publique)
}
interface PlayerView {                        // jamais de role ni de camp !
  id: number; name: string; zone: number; x?: number; z?: number; // x,z seulement en zone vue
  form: 'human' | 'wolf'; hpRatio: number; gearScore: number;     // ce qu'on voit à l'œil : armure portée, barre de vie
  inTransit: boolean;
}
```

`PlayerView` n'a ni `role`, ni `camp`, ni `knows`, ni `sus`. Il est impossible de tricher **par accident** : quand on veut donner un avantage, on passe exprès par l'`Oracle` (§4 bis), qui est la seule porte vers l'information cachée.

**Test de fuite** (§17.1) : en test, la façade enveloppe les joueurs dans un `Proxy` qui lève une erreur sur toute lecture de `role`, `camp`, `knows`, `sus`, `sawWolf` d'un autre joueur **en dehors de l'Oracle**, et on fait tourner 200 parties. Ainsi les avantages restent ceux qu'on a choisis, et pas des fuites oubliées.

### 4.2 Les observations (percepts)

Les événements du jeu existants (`ev(G, …)`, `G.say`, `markAttack`, `kill`, transitions de zone, transformation) sont convertis en percepts, puis **filtrés par bot** :

| Percept | Source actuelle | Qui le perçoit |
|---|---|---|
| `Seen(player, zone, t)` | balayage des présences | même zone, hors transit ; en zone vue : distance < 30 m le jour, < 14 m la nuit (règle existante de `commonTick`) |
| `Arrived/Left(player, zone, voisin)` | `startTransit` / arrivée | présents dans la zone de départ ou d'arrivée |
| `Transform(wolf)` | `R.transform` | témoins de la zone (règle existante, avec `WITNESS_P`) |
| `Attack(att, vic)` | `markAttack` | victime + témoins (règle existante, distance 24 m en zone vue, ~50 % hors vue) |
| `Death(victim, zone, cause, killer?)` | `kill` | tous (annonce publique) ; le tueur n'est connu que des témoins |
| `Said(speaker, text, acts[])` | `G.say` | ceux qui entendent (`R.hears`) |
| `Vote(voter, target)` | `castVote` | tous (public) |
| `Claim(speaker, role)` | tchat | ceux qui entendent |
| `Eat/Craft/Gather(player, quoi)` | ZoneSim | même zone, à portée de vue |
| `Vision(target, camp)` | voyante | la voyante seulement |
| `PackMsg(from, …)` | canal meute | loups seulement |

**Présences** : un bot connaît toujours la liste des joueurs de sa propre zone (avantage A2, §4 bis), sans test de distance.

**Attention aux deux niveaux** : pour les **actions** (attaque, transformation), en zone non vue il n'y a pas de positions. On applique alors une **probabilité de remarquer** par paire (bot, événement), tirée une fois avec le flux aléatoire du bot (comme `witRoll` aujourd'hui), pour que le résultat ne dépende pas de la fréquence des ticks.

### 4.3 L'attention (selon la difficulté)

Un humain ne remarque pas tout. Chaque percept « faible » (Seen, Arrived, Gather) passe un test d'attention `p_attention` (0,6 en Facile, 0,85 en Normal, 1,0 en Difficile). Les percepts « forts » (attaque sur soi, transformation, mort annoncée, vote) passent toujours. C'est une façon honnête de régler la difficulté sans tricher dans l'autre sens.

---

## 4 bis. Triche contrôlée : les avantages accordés aux bots

### 4 bis.1 Le principe

Le but n'est pas la pureté, c'est de **challenger le joueur**. Un avantage est accepté s'il remplit l'une de ces deux conditions :
- **il remplace un système coûteux** à coder ou à calculer, pour un résultat que le joueur ne peut pas distinguer ;
- **il compense une capacité humaine** que le bot n'a pas (voir l'écran d'un coup d'œil, sentir qu'un joueur hésite, lire un tchat mal écrit).

Et il respecte ces garde-fous :
1. **jamais de certitude** sur un rôle caché : un avantage donne au plus un indice (un rapport de vraisemblance borné, §6.1), jamais « Paul est loup » ;
2. **compréhensible et contrable** : le joueur peut deviner ce qui s'est passé (« le loup m'a trouvé parce que j'étais seul près de lui ») et s'en protéger ;
3. **réglable par niveau** (§14.2) dans `ai.json`, avec un interrupteur par avantage ;
4. **tracé** : chaque usage apparaît dans la trace de décision (§17.5), pour vérifier en simulation qu'un avantage ne déséquilibre pas tout ;
5. **une seule porte** : tout passe par le module `core/ai/oracle.ts`, et le test de fuite (§4.1) interdit tout autre accès.

```ts
interface Oracle {                                      // core/ai/oracle.ts — la liste complète des avantages
  zoneMap(botId: number): ZoneKnowledge;                // A1 : biomes, ressources, forges de toutes les zones
  zoneRoster(botId: number, zone: number): number[];    // A2 : qui est dans ma zone (sans test de vue)
  wolfScent(wolfId: number): ScentReading[];            // A3 : flair de la meute (zones proches)
  hunch(botId: number, target: number): number;         // A4 : intuition, LR borné et bruité
  claimCheck(botId: number, speaker: number, claim: LocationClaim): number; // A5 : vérification partielle des alibis
  deathCry(botId: number): DeathCry[];                  // A6 : cris de mort dans les zones voisines
}
```

### 4 bis.2 Les avantages retenus

| Code | Avantage | Pourquoi il vaut le coup | Ce qu'il remplace ou compense | Garde-fou |
|---|---|---|---|---|
| **A1** | **Carte connue** : le bot connaît les biomes, les ressources et les forges de toutes les zones dès le début | Le joueur voit le contenu d'une zone d'un coup d'œil et retient la carte ; coder l'exploration et la mémoire de carte coûte cher pour un gain invisible | Système d'exploration et mémoire spatiale | Aucun besoin : ce n'est pas une information sociale |
| **A2** | **Présences de sa zone** : un bot connaît la liste des joueurs présents dans **sa** zone, même hors vue, sans test de distance | Un humain voit tout le monde à l'écran ; en zone non vue il n'y a pas de positions, donc simuler la vue serait de toute façon approximatif | Lignes de vue et tirages de remarque pour les présences (l'attention reste pour les actions : attaques, transformations) | Seulement sa propre zone, et seulement les présences, pas les actions |
| **A3** | **Flair du loup** : la nuit, un loup sent combien de villageois se trouvent dans sa zone et dans les zones voisines (distance 1, ou 2 en Difficile), avec un léger flou | Suivre les villageois zone par zone de mémoire est l'une des choses les plus dures à coder ; un loup humain, lui, rôde et regarde. Et c'est thématique : c'est un loup | Le pistage par mémoire de la meute (§13.1 se simplifie beaucoup) ; remplace aussi l'omniscience actuelle de `pickTarget`, qui voit **toutes** les zones | Un nombre seulement (pas les noms ni les rôles) ; portée limitée ; le joueur s'en protège en restant groupé |
| **A4** | **Intuition** : de temps en temps, un villageois reçoit un petit indice bruité sur le vrai camp d'un joueur qu'il a côtoyé (LR entre 1,1 et 1,4, parfois dans le mauvais sens) | Un humain lit les hésitations, les phrases bizarres, le style d'un joueur ; un bot ne peut pas. Cela remplace aussi l'option coûteuse des mondes possibles (§6.7) pour le niveau Difficile | La lecture des signaux sociaux humains | Plafond par joueur et par jour ; 25 à 35 % des intuitions sont fausses ; jamais suffisante seule pour voter (le seuil de vote exige d'autres indices) |
| **A5** | **Vérification partielle des alibis** : quand quelqu'un affirme une position, le bot a une petite chance (selon le niveau) de « savoir » s'il dit vrai, comme si un autre villageois le lui avait glissé | Croiser les alibis de 30 joueurs exige que les bots partagent finement leurs souvenirs, ce qui est lourd ; et l'analyse du tchat humain restera imparfaite | Une partie du partage d'informations entre villageois et de la compréhension fine du tchat | Probabilité de 10 % (Facile) à 35 % (Difficile) ; produit un indice E20/E21 atténué, jamais une preuve ; ne s'applique pas aux déclarations de rôle |
| **A6** | **Cri de mort** : quand quelqu'un meurt la nuit, les joueurs des zones voisines « entendent un cri » et savent dans quelle zone | Donne une vraie réaction de groupe (fuir, se regrouper, aller voir) sans simuler le son ; on peut l'afficher aussi aux humains, ce qui le rend équitable | Simulation sonore | La zone seulement, pas le tueur |
| **A7** | **Économie simplifiée hors vue** : en zone non vue, un bot peut crafter sans marcher jusqu'à une forge (on ajoute seulement le temps de trajet estimé), et son minage ne vide pas les filons réels | La réconciliation des stocks (§10.3) et les méthodes « trouver une forge » sont parmi les morceaux les plus délicats ; l'effet est invisible pour le joueur, et plutôt à son avantage (les bots ne lui prennent pas ses filons) | Les stocks abstraits, leur réconciliation et une partie des méthodes HTN | En zone vue, les règles normales s'appliquent (le joueur voit le bot aller à la forge et miner un vrai filon) |

### 4 bis.3 Les avantages refusés (trop déloyaux ou trop visibles)

| Refusé | Pourquoi |
|---|---|
| Connaître les rôles, même d'un seul joueur | Tue le jeu : le loup humain serait démasqué sans avoir fait d'erreur |
| Savoir où est le joueur humain en permanence | Le joueur le sentirait vite (« ils me trouvent toujours ») et ne pourrait pas s'en protéger |
| Lire le canal meute ou les visions de la voyante humaine | Information privée, trahison flagrante |
| Ignorer les règles de combat (dégâts, vitesse, recharges) | Visible, frustrant, et inutile : le rapport de force suffit |
| Connaître les votes avant qu'ils soient exprimés | Peu de gain, et triche détectable |

### 4 bis.4 Effet sur le reste de la conception

- §4.2 : les présences dans sa zone viennent de A2 ; les tirages de remarque restent pour les actions.
- §6 : A4 et A5 entrent comme des indices ordinaires (codes E70 et E71 de l'annexe A) ; l'option mondes possibles (§6.7) n'est plus utile et sort du plan.
- §10 : A1 donne la carte au planificateur ; A7 supprime la réconciliation des stocks.
- §13.1 : le choix de la victime de nuit utilise A3 au lieu d'un pistage par mémoire.
- §14.2 : la force de chaque avantage dépend du niveau (nouvelles lignes du tableau).
- §16 : environ 5 jours de travail en moins, plus l'étape facultative retirée.

### 4 bis.5 Réglages au lancement d'une partie (choisis par l'hôte)

Les avantages ne sont pas figés dans le code : **l'hôte choisit au salon, avant de lancer la partie, lesquels il accorde aux bots**. En solo, c'est toi.

- **Un niveau de difficulté** (`aiLevel` : Facile, Normal, Difficile) sert de **préréglage** : il coche les avantages et règle leur force comme dans le tableau du §14.2.
- **Un interrupteur par avantage** (`advA1` … `advA7`, 0 ou 1) permet ensuite de changer ce préréglage, par exemple « Difficile, mais sans intuition ».
- Ces réglages sont des règles de partie comme les autres : ils vivent dans `core/config/balance.json` (`cfgSpec`), sont bornés par `makeCfg`, passent par le formulaire de règles du salon (`client/src/lobby.ts`, libellés dans `shared/labels.ts`) et ne peuvent plus changer une fois la partie lancée. Le serveur les transmet à `installAI` (`core/ai/index.ts`), qui les donne à l'Oracle.
- On n'affiche un réglage **que quand il fait vraiment quelque chose** : un interrupteur qui ne change rien tromperait le joueur.

| Arrive à l'étape | Réglages ajoutés au salon |
|---|---|
| 1 | interrupteurs A2 à A6 (ceux que l'étape 1 code) |
| 3 | interrupteurs A1 et A7 |
| 5 | niveau de difficulté complet comme préréglage, avec la force de chaque avantage (portée du flair, force et taux d'erreur de l'intuition, taux de vérification des alibis) |

À l'étape 0, l'Oracle et ses interrupteurs existent déjà côté moteur (`core/ai/oracle.ts`, valeurs par défaut dans `core/ai/config/ai.json`) ; il ne manque que l'affichage au salon, qui viendra avec les avantages eux-mêmes.

---

## 5. Mémoire : faits datés, confiance, oubli

### 5.1 Le fait

```ts
type FactKind =
  | 'seenAt'        // j'ai vu X dans la zone Z à t
  | 'transformed'   // j'ai vu X se transformer
  | 'attacked'      // j'ai vu X attaquer Y (provoqué ou non)
  | 'death'         // Y est mort en Z (nuit n / jour n), rôle révélé R
  | 'claimLocation' // X affirme avoir été en Z pendant la période P
  | 'claimRole'     // X affirme être R
  | 'accused'       // X a accusé Y (avec ou sans argument)
  | 'defended'      // X a défendu Y
  | 'voted'         // X a voté contre Y au Conseil n
  | 'vision'        // (voyante) X est loup / village
  | 'heard';        // fait rapporté par un tiers (enveloppe un autre fait)

interface Fact {
  id: number; kind: FactKind; t: number; day: number; phase: Phase;
  subj: number; obj?: number; zone?: number; role?: RoleId; period?: Period;
  src: 'direct' | number;     // vu soi-même, ou rapporté par le joueur n
  conf: number;               // 0..1 : certitude du souvenir
  salience: number;           // importance (pour l'oubli)
  usedInArgs: number;         // combien de fois cité (pour ne pas radoter)
}
```

### 5.2 Mémoire de localisation (la base des alibis)

Pour chaque autre joueur, le bot garde une **ligne de temps des dernières observations** : liste circulaire de 12 entrées `(t, zone, sûr|rapporté)`. C'est ce qui permet de répondre à « où était Paul quand Marie est morte ? » et de vérifier un alibi. Les morts de nuit arrivent avec la zone du corps : on croise avec les observations de **la fin du jour précédent et de la nuit**.

### 5.3 Oubli et capacité

- Capacité bornée par bot (Facile 80 faits, Normal 200, Difficile 400) : au-delà, on retire le fait de plus faible `salience × conf`.
- La confiance des faits « faibles » décroît : `conf ← conf × e^(−Δt / τ)` avec τ = 1 jour de jeu en Facile, 3 en Normal, ∞ en Difficile. Les faits forts (transformation vue, vision, mort) ne s'oublient pas.
- Un fait rapporté a `conf = crédibilité(src) × conf_du_rapport` (§6.4).

### 5.4 Mémoire de ses propres mensonges (loups)

Un loup garde une petite table `lies` : chaque alibi ou accusation inventée, avec à qui il l'a dit. Toute parole future est vérifiée contre cette table : **un loup ne se contredit jamais**, sauf en Facile où il « oublie » parfois (c'est un vrai indice pour le joueur attentif).

---

## 6. Croyances : qui est loup, qui ment, qui croit quoi

### 6.1 Modèle de base : log-odds par joueur

Pour chaque autre joueur vivant `j`, le bot tient `L[j] = log(P(loup) / P(pas loup))`. Chaque indice multiplie la cote par un **rapport de vraisemblance** (LR) : `L[j] += ln(LR)`. C'est le théorème de Bayes sous sa forme la plus simple à coder : une addition par indice.

Pourquoi c'est mieux que les incréments actuels :
- un indice faible (LR 1,3) répété ne devient pas une preuve, car on ne compte un indice qu'une fois (identifiant du fait) ;
- les indices à décharge (LR < 1) font baisser naturellement ;
- la probabilité a un sens : « 70 % » se compare au seuil de vote, et on peut afficher la confiance dans le texte (« je suis presque sûr » / « j'ai un doute »).

Table complète des LR en annexe A. Extraits :

| Indice (perçu ou cru) | LR sur « X est loup » |
|---|---|
| J'ai vu X se transformer | certitude (L = +∞) |
| Vision de la voyante (pour elle) | certitude |
| X était dans la zone d'un meurtre nocturne, la nuit même | 2,5 |
| X a quitté une zone juste avant qu'on y trouve un corps | 2,0 |
| X n'a été vu par personne pendant une nuit avec meurtre | 1,4 |
| X affirme une position contredite par ce que j'ai vu | 4,0 (et crédibilité de X effondrée) |
| X a attaqué quelqu'un de jour sans provocation | 3,0 |
| X a voté contre un villageois confirmé (exécuté, rôle révélé) | 1,4 |
| X a défendu un loup confirmé | 2,5 |
| X a accusé un loup confirmé avant qu'il soit démasqué | 0,5 |
| X a été vu toute la nuit dans un groupe de 3+ où personne n'est mort | 0,6 |
| X a été attaqué par un loup (survivant) | 0,3 |
| X se déclare voyante sans contre-déclaration | 0,6 (puis vérifié par ses visions annoncées) |

### 6.2 Contrainte « il reste exactement W loups »

Le nombre de loups initial est **public** (affiché dans le salon, `client/src/lobby.ts`), et chaque mort révèle le rôle. Le bot sait donc combien de loups restent vivants (`W`). Les probabilités doivent sommer à `W` sur les joueurs vivants inconnus.

Méthode (ajustement proportionnel, ~10 lignes) :
1. convertir `L[j]` en `p[j]` ;
2. fixer à 1 les loups certains, à 0 les innocents certains (vision, soi-même pour un villageois) ;
3. répéter 3 fois : multiplier les cotes des inconnus par un facteur `k` choisi pour que la somme fasse `W − loups certains` (recherche par dichotomie sur `k`, 12 itérations) ;
4. borner chaque `p` dans [0,02 ; 0,98] tant que ce n'est pas une certitude.

Effet : quand un loup est démasqué, la suspicion sur les autres baisse automatiquement s'il en restait peu ; quand un innocent est confirmé, elle monte sur les autres. C'est exactement le raisonnement d'un bon joueur.

### 6.3 Liens entre joueurs (le « réseau »)

Les loups se protègent. Le bot tient une matrice d'**affinité** `A[j][k]` (Float32Array N×N) alimentée par : votes identiques, défenses mutuelles, accusations jamais croisées, présences communes la nuit d'un meurtre. Quand `j` devient loup certain, chaque `k` reçoit `L[k] += α · A[j][k]` (α réglable). C'est l'indice « il a toujours défendu Paul, et Paul était un loup ».

### 6.4 Crédibilité des sources

Le bot tient `cred[j] ∈ [0,1]` pour chaque joueur : à quel point il croit ce que `j` dit.
- départ 0,5 (Normal) ;
- monte quand une affirmation de `j` est confirmée par une observation directe ;
- s'effondre quand `j` est pris en flagrant mensonge (position contredite) ;
- liée à `P(loup)` : `cred_effective = cred × (1 − p[j])`, car un loup probable n'est pas une source fiable.

Un fait rapporté par `j` entre en mémoire avec `conf = cred_effective(j)` et pèse dans les croyances avec un LR **atténué** : `LR_effectif = 1 + (LR − 1) × conf`.

### 6.5 Opinion publique (théorie de l'esprit simple)

Le bot estime aussi **ce que la table pense** : `pub[j]`, un score de suspicion publique calculé à partir des accusations entendues, des votes passés et des déclarations. Il sert :
- aux villageois, pour coordonner le vote (§12.6) : inutile de voter seul pour un suspect que personne ne suit, sauf certitude ;
- aux loups, pour choisir un bouc émissaire déjà soupçonné et pour savoir quand un coéquipier est perdu (§13.1).

### 6.6 Le loup raisonne avec deux têtes

Le loup connaît la vérité, mais il doit **parler comme un villageois**. Il fait donc tourner un second modèle de croyances, `persona`, alimenté uniquement par les informations publiques et par ses propres mensonges, avec les mêmes formules qu'un villageois. Ses accusations sont tirées de `persona` (donc plausibles et argumentées), filtrées par sa stratégie (ne pas accuser un coéquipier, sauf sacrifice). Coût : un second vecteur de N nombres, négligeable.

### 6.7 Option Difficile : mondes possibles (retirée du plan, remplacée par l'intuition A4)

Pour la difficulté maximale, on peut remplacer la normalisation simple par un échantillonnage : tirer 200 répartitions des rôles compatibles avec les certitudes, pondérer chacune par le produit des LR, et lire `P(loup)` comme la fréquence pondérée. Cela capture les corrélations (« si Paul est loup, alors Marie ne l'est pas, car il n'en reste qu'un »). Coût : 200 × N opérations, uniquement à l'aube et au Conseil, réparti sur plusieurs ticks. **Avec la triche contrôlée, l'intuition (A4) donne le même gain de difficulté pour bien moins cher : cette option n'est gardée qu'en mémoire.**

---

## 7. Décision : quelle technique et pourquoi

### 7.1 Comparaison

| Technique | Points forts | Points faibles pour Lune Rouge |
|---|---|---|
| Machine à états (FSM) | Simple | Explose en transitions dès qu'on a faim + nuit + attaque + Conseil ; c'est en gros l'état actuel |
| Arbre de comportement (BT) | Lisible, réactif | Priorités figées dans l'arbre ; mauvais pour arbitrer « miner encore 20 s ou rentrer » ; tend à osciller sans mémoire d'engagement |
| Utility AI | Arbitrage fin entre besoins concurrents, facile à régler par poids | Dit *quoi* faire, pas *comment* enchaîner des étapes ; oscille si on ne gère pas l'engagement |
| GOAP (planification par recherche) | Trouve des enchaînements tout seul | Recherche A* coûteuse et imprévisible à 2 500 bots ; plans difficiles à déboguer ; surdimensionné ici |
| HTN (réseau de tâches hiérarchiques) | Plans écrits à la main, prévisibles, très peu coûteux | Il faut écrire les méthodes (c'est un avantage pour garder le contrôle du design) |

### 7.2 Recommandation : hybride « Utility → HTN → exécution », avec réflexes

1. **Utility** choisit l'**objectif** (survivre, s'équiper, rentrer, chasser, enquêter…), en intégrant l'engagement envers l'objectif en cours (§9).
2. **HTN léger** décompose l'objectif en **tâches** par des méthodes écrites à la main, avec préconditions (« s'équiper en épée de fer » → aller en montagne → miner 3 fer → avoir du bois → forge → crafter).
3. **Exécution** joue les tâches comme des **actions** avec progression, conditions d'échec et deux exécuteurs (vue / hors vue).
4. **Réflexes** : une petite couche de règles prioritaires (riposter, fuir, esquiver le bond d'un loup) qui préempte sans passer par la délibération.

C'est la combinaison la plus courante dans les jeux qui veulent des bots crédibles (utility pour arbitrer, plans écrits pour exécuter), et chaque morceau tient en quelques centaines de lignes.

---

## 8. Objectifs, plans et actions

### 8.1 Liste des objectifs

| Objectif | Camp | Exemple de considérations (facteurs 0..1) |
|---|---|---|
| `Survive.Flee` | tous | danger perçu, rapport de force, vie |
| `Survive.Heal` | tous | vie manquante, nourriture en stock, sécurité de la zone |
| `Survive.Eat` (chercher à manger) | tous | stock de nourriture, faim, heure |
| `Equip` (progresser en équipement) | tous | gain de puissance de la prochaine pièce ÷ temps pour l'obtenir, temps restant avant la nuit |
| `Gather(matériau)` | tous | sous-objectif de `Equip`, mais aussi opportuniste |
| `ReturnSafe` (rentrer avant la nuit) | villageois | temps restant vs temps de trajet + marge, équipement, regroupement possible |
| `Regroup` (rejoindre un groupe sûr la nuit) | villageois | taille du groupe, confiance dans ses membres (1 − P(loup)), distance |
| `Evacuate` (Brume) | tous | zone annoncée par la Brume, temps avant l'aube |
| `Investigate` (aller où sont les suspects, demander des alibis) | villageois | entropie des croyances, suspects proches, temps avant le Conseil |
| `Help` (répondre à un cri, défendre) | villageois | distance, confiance dans celui qui crie, courage |
| `Justice` (attaquer un loup certain de jour) | villageois | certitude, alliés présents, rapport de force |
| `Hunt` (chasse nocturne) | loups | phase, quota de la nuit, cible choisie par la meute |
| `Stalk` (suivre une cible en attendant qu'elle s'isole) | loups | témoins, temps restant |
| `BuildAlibi` (être vu en public avant la nuit, au bon endroit) | loups | témoins crédibles disponibles, alibi prévu |
| `Blend` (faire ce que ferait un villageois) | loups | toujours un peu actif le jour |
| `DawnEscape` (loup surpris par l'aube) | loups | témoins, forme |
| `Council` (préparer et tenir le Conseil) | tous | activé par la phase, il pilote le social (§12) |

### 8.2 Calcul d'un score

```
score(objectif) = poids × personnalité × Π courbe_i(considération_i) × compensation(n)
```

- chaque considération est normalisée en 0..1 puis passée dans une **courbe de réponse** (linéaire, quadratique, logistique, palier ; annexe B) ;
- le produit veut dire « il suffit qu'un facteur soit nul pour que l'objectif soit impossible » ;
- `compensation(n)` corrige le fait qu'un produit de beaucoup de facteurs tend vers 0 (formule standard : `1 − (1 − m)·(1 − 1/n)` appliquée à chaque facteur `m`) ;
- puis on ajoute le terme d'**engagement** pour l'objectif en cours (§9.2).

Le choix final est le meilleur score en Normal/Difficile, et un tirage pondéré parmi les meilleurs (softmax à température réglable) en Facile, ce qui rend le bot moins optimal sans le rendre absurde.

### 8.3 Plans (HTN léger)

```ts
interface Method {                    // une façon de réaliser une tâche composée
  task: string;                       // ex. 'getTool:pioche:1'
  when(s: PlanState): boolean;        // précondition
  cost(s: PlanState): number;         // coût estimé (secondes), pour choisir entre méthodes
  expand(s: PlanState): TaskRef[];    // sous-tâches
}
```

Exemple : `getTool:epee:1` (épée de fer) a deux méthodes :
1. *forge du village* : aller à la zone 0, avoir 2 bois + 3 fer, crafter ;
2. *forge de camp* : si le bot a 6 cailloux + 4 bois + 3 cuivre, poser une forge sur place.
Le planificateur choisit la moins chère **selon l'état du bot**. Le plan est une simple liste de tâches primitives ; on ne fait pas de recherche, seulement une décomposition en profondeur avec choix de méthode (≤ 30 nœuds visités).

### 8.4 Actions primitives

```ts
interface Action {
  readonly kind: string;                        // 'moveToZone', 'gather', 'craft', 'eat', 'fight', 'say', 'wait', 'transform'…
  start(ctx: ExecCtx): void;
  tick(ctx: ExecCtx, dt: number): ActionStatus; // 'running' | 'done' | 'failed'
  progress(): number;                           // 0..1
  remaining(ctx: ExecCtx): number;              // secondes estimées
  interruptible(): Interruptibility;            // 'free' | 'atomic' (cf. §9.5)
  stillValid(ctx: ExecCtx): boolean;            // conditions d'invalidation (§9.3)
}
```

Chaque action a deux implémentations : `Embodied` (dans `ZoneSim`, positions réelles) et `Abstract` (temps calculé). §10 décrit le passage de l'une à l'autre.

---

## 9. Engagement, interruptions et réévaluation

C'est le cœur de ta remarque : un objectif peut devenir faux en cours de route, et une réévaluation périodique ne doit pas faire abandonner un objectif presque terminé. Six mécanismes, qui se complètent.

### 9.1 Comparer ce qui reste, pas ce qui a été fait

L'erreur classique est de comparer les scores bruts : « miner du diamant » vaut 0,62, « rentrer » vaut 0,65, donc on part, même à 80 % du minage. La bonne comparaison porte sur la **valeur restante** :

```
valeur_continuer(objectif en cours) = gain_à_la_fin − coût_restant(temps, risque)
valeur_changer(autre objectif)       = gain_autre − coût_autre − coût_de_bascule
```

À 80 % du minage, le coût restant est faible (quelques secondes) : continuer gagne presque toujours, sans aucun bonus artificiel. À 10 %, le coût restant est élevé : on bascule volontiers. C'est la règle économique « on ignore ce qui est déjà dépensé, on compare ce qu'il reste à payer », et c'est elle qui rend la décision juste et explicable.

Le `coût_de_bascule` comprend : la progression perdue si l'action n'est pas reprenable (§9.6), le trajet supplémentaire, et un petit coût fixe (le bot « hésite » sinon pour rien).

### 9.2 Hystérésis et durée minimale

Même avec la valeur restante, deux objectifs presque égaux peuvent alterner à cause du bruit. On ajoute :
- **marge d'hystérésis** : on ne bascule que si `valeur_changer > valeur_continuer × (1 + h) + δ`, avec h = 0,15 et δ = 0,05 (réglables, plus forts pour un bot « têtu ») ;
- **durée minimale d'engagement** : 4 s après avoir choisi un objectif, seules les interruptions de priorité P0/P1 (§9.4) peuvent le faire changer ;
- **refroidissement après abandon** : un objectif abandonné reçoit un malus qui décroît en 20 s, pour éviter A → B → A ;
- **détecteur d'oscillation** : si le bot fait A → B → A en moins de 30 s, `h` double pour lui pendant 60 s, et la trace le signale (c'est un bug de réglage à corriger).

### 9.3 Conditions d'invalidation (un objectif peut devenir faux)

Chaque action et chaque plan déclare ce qui le rend caduc. Ces vérifications sont des tests booléens bon marché faits à **chaque tick d'exécution**, pas à la délibération :

| Plan / action | Devient invalide si… | Réaction |
|---|---|---|
| Miner un filon | filon épuisé par un autre joueur, outil cassé, zone annoncée par la Brume | réparer le plan : autre filon de la même zone (méthode alternative), sinon replanifier |
| Aller vers une zone | zone engloutie par la Brume, chemin coupé | recalcul du chemin (BFS ≤ 90 zones) |
| Suivre une cible (loup) | cible morte, cible entrée dans un groupe de 3+ | nouvelle cible via la meute |
| Crafter | ressource volée/perdue, forge détruite | replanifier l'étape |
| Rentrer avant la nuit | la nuit est déjà tombée | basculer sur `Regroup` dans la zone actuelle |
| Aider quelqu'un | la personne est morte ou a quitté la zone | fin de l'objectif |

**Réparer avant de replanifier** : si une tâche échoue, on essaie d'abord une autre méthode pour la même tâche (autre filon, autre forge) avant de remonter à la délibération. C'est ce qui évite qu'un petit imprévu fasse tout jeter.

### 9.4 Interruptions par événement, avec priorités

Réévaluer seulement sur minuterie est la cause des comportements « en retard » (le bot continue de miner pendant qu'on le frappe). Les événements portent une priorité :

| Priorité | Exemples | Effet |
|---|---|---|
| **P0 — réflexe** | je suis frappé, loup transformé à moins de 10 m la nuit, bond d'un animal télégraphié | la couche réflexe agit **dans le même tick** ; le plan en cours est suspendu (§9.6) |
| **P1 — urgent** | changement de phase, annonce de la Brume sur ma zone, vie < 30 %, cri d'aide d'un allié proche, mort dans ma zone, j'ai vu une transformation | délibération **immédiate** (au plus au prochain tick), sans attendre la minuterie, durée minimale ignorée |
| **P2 — information** | nouveau fait de tchat, vote, arrivée d'un joueur | marque le cerveau « à revoir » ; la délibération suivante (≤ 2 s) en tiendra compte |
| **P3 — ambiant** | bruit, animal passif au loin | rien |

La minuterie (toutes les 2 s environ, décalée par bot) reste un filet de sécurité pour les changements lents (l'heure qui avance, la faim).

### 9.5 Étapes atomiques

Certaines actions ne doivent pas être coupées au milieu, sinon on perd tout ou on produit un état absurde :
- crafter (≤ 1 s), poser une forge, manger (animation), voter, la dernière demi-seconde d'un coup de pioche, une phrase en cours d'envoi ;
- elles déclarent `interruptible() = 'atomic'` : seules les interruptions **P0 mortelles** (je vais mourir dans la seconde) les coupent ; les autres attendent la fin de l'étape (≤ 1 s).

### 9.6 Suspendre et reprendre plutôt que jeter

Quand un réflexe ou une urgence coupe un plan, le plan n'est pas détruit :
- il est poussé sur une **pile de plans suspendus** (profondeur 2) avec sa progression et l'heure ;
- à la fin de l'interruption (combat gagné, loup parti), le bot vérifie `stillValid` et la valeur restante du plan suspendu ; s'il vaut encore le coup, il le **reprend là où il en était** ;
- la progression d'un minage est conservée 20 s sur le même filon (sinon elle retombe à 0, comme pour un humain qui s'éloigne) ;
- au-delà de 60 s de suspension, le plan est jeté.

### 9.7 Et si la réévaluation tombe pendant un calcul ?

C'est ton exemple : le délai de mise à jour arrive alors que le bot est en train de calculer ou d'exécuter.

1. **Penser ne bloque pas agir.** L'exécution continue avec le plan courant pendant toute la délibération. Le nouveau choix ne remplace l'ancien qu'une fois **entièrement calculé** (double tampon : `plan_actif` / `plan_candidat`).
2. **Pas de demi-décision.** Une délibération est une fonction sur un instantané figé. Si elle est découpée sur plusieurs ticks (§15.3), elle porte un **numéro de version du monde du bot** (incrémenté à chaque événement P0/P1). Si la version a changé avant la fin, le résultat est jeté et le calcul repart sur un instantané frais. Les événements P2 ne l'invalident pas (ils seront vus au calcul suivant).
3. **Une seule délibération à la fois par bot.** Si la minuterie se déclenche pendant une délibération en cours, elle est ignorée (pas d'empilement).
4. **Bascule propre.** Quand le nouveau plan est adopté, l'action en cours reçoit `onSwitch` : si elle est atomique, la bascule attend la fin de l'étape ; si elle est reprenable, elle part sur la pile des suspendus ; sinon elle est simplement arrêtée.

### 9.8 Opportunisme sans dispersion

Si le bot passe à côté d'un filon de cuivre en allant ailleurs, il peut faire un **détour opportuniste** si : le détour coûte < 10 % du temps restant de l'objectif principal, le matériau sert à un plan connu, et il n'y a pas de deadline proche (nuit dans < 45 s). Le détour est une tâche insérée dans le plan courant, pas un changement d'objectif, donc il ne compte pas comme une bascule.

### 9.9 Exemple chiffré

> Jour 2, il reste 70 s avant le Conseil. Le bot mine du diamant en montagne (2 filons nécessaires, 1 fait, le second à 80 %). Trajet vers le village : 25 s.
> - t = 0 : délibération périodique. `Equip` (valeur restante : 3 s de minage puis 25 s de trajet vers la forge, gain épée de diamant) = 0,71. `ReturnSafe` = 0,58 (il reste largement le temps). On continue.
> - t = 2 : un joueur hostile arrive en zone (P2) : à revoir, rien d'immédiat.
> - t = 3 : minage terminé (étape atomique respectée). Le plan passe à « aller au village ».
> - Variante : à t = 2 le hostile le frappe (P0). Réflexe : riposte. Le plan « miner » (80 %) est suspendu. Combat gagné à t = 9 : le filon est toujours là, la progression est conservée (< 20 s), il reprend et finit à t = 10.
> - Variante : à t = 2 la Brume est annoncée sur cette zone (P1). Délibération immédiate : `Evacuate` vaut 0,9 mais la Brume n'arrive qu'à l'aube ; la valeur restante du minage (1 s) reste meilleure : il finit, puis part. Sans la règle §9.1, il aurait jeté 80 % du travail.

---

## 10. Économie, survie et cohérence entre zones vues et non vues

### 10.1 Un vrai inventaire pour les bots

Aujourd'hui un bot a `gear` (paliers) et `weapon`, obtenus par tirage. Proposition : le bot a un **inventaire de matériaux** (comptes : branche, caillou, bois, cuivre, fer, diamant, netherite, nourriture) et des objets réels (paliers + durabilité), et il **utilise les recettes de `core/config/recipes.json`**, exactement comme un humain. Plus de dés : pour avoir une épée de fer, il faut 2 bois et 3 fer, et une forge.

### 10.2 Choisir la prochaine amélioration (plan de progression)

À chaque délibération `Equip`, le bot évalue au plus 12 candidats (4 pièces d'armure + arme + outils au palier suivant) :

```
intérêt(pièce) = Δpuissance(pièce) / temps_estimé(pièce)
temps_estimé   = trajet vers un biome qui a le minerai (graphe des zones, cap de biome)
               + temps de minage (dureté du minerai ÷ vitesse de l'outil, données ores.json et balance.json)
               + trajet vers une forge + craft
```

`Δpuissance` réutilise `R.power` (dégâts × vie ÷ (1 − défense)). Le bot respecte aussi la contrainte « l'outil d'abord » (on ne mine pas de diamant sans pioche de fer : `minTool`). Le temps restant avant la nuit est une contrainte dure : un candidat qui ne peut pas finir avant `phaseLeft − marge_de_retour` est écarté ou réduit à une étape faisable (miner seulement).

### 10.3 Deux exécuteurs, une seule vérité

| | Exécuteur incarné (zone vue) | Exécuteur abstrait (zone non vue) |
|---|---|---|
| Se déplacer dans la zone | `steer` vers un point réel | rien (pas de positions) |
| Changer de zone | marcher jusqu'au bord puis transit | transit direct (`startTransit`, même durée) |
| Miner | aller au **vrai filon** de `ZoneSim`, durée = dureté ÷ vitesse, le filon s'épuise vraiment | même durée calculée, décrément d'un **stock abstrait** de la zone |
| Crafter | près d'une forge réelle (`stationNear`) | si la zone a une forge connue |
| Combattre | positions, portée, coups | `fightsTick` actuel |

**Version retenue (A7, §4 bis)** : hors vue, le minage ne vide pas les filons réels et le craft n'exige pas de marcher jusqu'à une forge (on ajoute le temps estimé). Le paragraphe suivant décrit la version complète, gardée en option si un jour on veut une économie parfaitement partagée.

**Stock abstrait d'une zone (option)** : tant que le contenu d'une zone n'a pas été généré (personne ne l'a vue), on lui donne un stock attendu à partir de `oreTable` et du biome (calcul déterministe depuis la graine). Quand un bot mine hors vue, le stock baisse. Quand la zone devient vue et que son contenu est généré, on **réconcilie** : on marque épuisés autant de filons que le stock abstrait en a consommé (choix déterministe : les plus proches du centre). Un humain qui arrive trouve donc bien des filons vidés par les bots.

### 10.4 Transitions vue ↔ non vue

- **Non vue → vue** (un humain arrive) : chaque bot de la zone a une action en cours avec une progression. L'exécuteur incarné choisit une cible concrète compatible (le filon du bon type le plus proche) et **garde la progression** ; le bot apparaît en train de miner, pas en train d'attendre.
- **Vue → non vue** : la distance restante jusqu'à la cible est convertie en temps (distance ÷ vitesse) et ajoutée à la durée restante.
- Ces conversions sont faites dans un seul module (`core/ai/exec/bridge.ts`) pour éviter que les deux mondes divergent.

### 10.5 Survie

- **Faim et soins** : la nourriture vient de baies (buissons), de viande (animaux de la faune, chasse réelle en zone vue, probabilité de prise en abstrait) et de cuisson (feu). `Survive.Eat` monte quand le stock baisse ; `Survive.Heal` mange quand la vie est basse **et** que la zone est sûre (pas au milieu d'un combat, sauf urgence).
- **Rentrer avant la nuit** (`ReturnSafe`) : courbe de deadline : 0 tant que `phaseLeft > trajet + marge`, puis montée rapide. La marge dépend de la personnalité (prudent : 40 s, téméraire : 10 s) et de l'équipement (un bot bien armé peut rester dehors en groupe).
- **La nuit, se regrouper** (`Regroup`) : chaque villageois choisit la zone qui maximise `Σ (1 − P(loup)) des présents connus` moins la distance, avec un bonus pour la zone du village. Les loups ne se transforment qu'avec peu de témoins (règle existante) : un groupe de 4 est une vraie protection. Cela crée naturellement le dilemme de la nuit : se grouper avec des gens dont on n'est pas sûr.

---

## 11. Combat tactique

- **Évaluation** : rapport de force local à la Lanchester simplifiée : `force(camp) = Σ puissance`, avec un bonus quadratique pour le nombre (deux combattants valent plus que deux fois un). Engager si `force_nous / force_eux > seuil(courage)` (1,3 pour un prudent, 0,8 pour un téméraire).
- **Riposte et fuite** : la couche réflexe riposte si on est frappé et que le rapport est favorable, sinon elle fuit vers le voisin le plus sûr (pas au hasard). Le loup de jour (affaibli) fuit les groupes : règle actuelle gardée.
- **Concentration** : en groupe, attaquer la même cible (le loup le plus blessé) ; un message de coordination « Tous sur Paul ! » est un acte de parole qui pousse les alliés crédules ou convaincus.
- **Loups** : attaquer un isolé, se replier sous 30 % de vie (règle actuelle), se re-transformer seulement sans témoin, viser à finir avant que les défenseurs n'arrivent ; en meute, un loup bloque la fuite pendant que l'autre frappe (en zone vue : se placer du côté opposé).
- **Hors vue** : on garde `fightsTick`, mais ce sont les décisions ci-dessus qui créent et arrêtent les combats (au lieu des tirages de `dayBrawls`).

---

## 12. Social : dialogue, arguments, alibis, votes

### 12.1 Les actes de parole

Toute parole (bot ou humain) est représentée par des **actes** :

```ts
type SpeechAct =
  | { k: 'accuse'; target: number; evidence: FactRef[]; strength: number }
  | { k: 'defend'; target: number; evidence: FactRef[] }
  | { k: 'claimRole'; role: RoleId }
  | { k: 'claimLocation'; zone: number; period: Period }        // « j'étais au Lac cette nuit »
  | { k: 'askLocation'; target: number; period: Period }        // « Paul, tu étais où ? »
  | { k: 'reportSeen'; who: number; zone: number; period: Period }
  | { k: 'revealVision'; target: number; camp: Camp }
  | { k: 'agree' | 'disagree'; with: number }
  | { k: 'voteIntent'; target: number | -1 }
  | { k: 'callHelp' } | { k: 'rally'; target: number }
  | { k: 'greet' | 'ambient' };
```

Les bots **produisent** des actes à partir de leurs croyances, puis les **rendent en texte** par gabarits. Les humains écrivent du texte libre, que l'on **analyse** en actes (§12.4). Ainsi bots et humains passent par le même canal de raisonnement : une accusation d'humain est traitée exactement comme celle d'un bot.

### 12.2 Gestion des tours de parole (pas de cacophonie, pas de latence)

- Chaque bot a une **file d'intentions de parole** (priorité, échéance, pertinence).
- Un **ordonnanceur de parole** par salon et par lieu (zone, ou global au Conseil) limite le débit : au Conseil, environ un message toutes les 2 à 4 s au total, en donnant la priorité à ceux qui ont des faits forts, à ceux qu'on vient d'interroger, et à ceux qu'on accuse (droit de réponse).
- **Temps de réaction humain** : 1,5 à 4 s avant de répondre (plus court en Difficile), proportionnel à la longueur de la phrase : cela paraît naturel et évite les réponses instantanées « de robot ».
- Une intention périmée (le sujet a changé, la cible est morte) est retirée de la file.
- **Pas de radotage** : un fait cité (`usedInArgs`) perd en priorité ; un bot ne répète pas une accusation identique dans la même phase.

### 12.3 Rendre une accusation argumentée

Le bot choisit sa cible, puis les **2 indices les plus lourds** (plus grand `ln(LR) × conf`) et les met en phrase :

> « Je vote contre **Paul**. Cette nuit, **Marie** est morte au **Bois des Chênes**, et j'ai vu Paul y entrer à la tombée de la nuit. En plus, il dit qu'il était au **Lac**, mais j'y étais et je ne l'ai pas vu. »

Le niveau de certitude choisit le ton (« je suis sûr » à P > 0,85, « je trouve ça louche » à 0,5–0,7, « je n'ai rien de solide » sinon). Chaque gabarit existe en 3 à 6 variantes par personnalité (bavard, sec, prudent…). On vise ~150 gabarits au total, dans un fichier JSON pour pouvoir les enrichir sans toucher au code.

### 12.4 Comprendre le tchat humain

On remplace la série d'expressions régulières actuelle par un petit **analyseur d'intentions** en trois passes, sans IA :
1. **normalisation** (minuscules, accents, abréviations courantes : « jsuis », « tkt », « jpense ») ;
2. **extraction d'entités** : noms de joueurs (correspondance floue : préfixe ≥ 3 lettres, distance d'édition ≤ 1), noms de zones, rôles, marqueurs de temps (« cette nuit », « hier », « tout à l'heure ») ;
3. **classification** par mots-clés pondérés en actes (`accuse`, `defend`, `claimLocation`, `askLocation`, `claimRole`, `reportSeen`, `agree`, `callHelp`…). Une phrase peut produire plusieurs actes.

Ce qui n'est pas compris devient `ambient` : les bots ne réagissent pas à côté de la plaque, ils répondent au plus « Tu peux préciser ? » s'ils sont interpellés par leur nom.

### 12.5 Être convaincu (ou pas)

Quand un bot entend un acte, il l'**évalue** :
- **Vérification** contre sa mémoire : si l'humain dit « j'ai vu Paul au Lac cette nuit » et que le bot y était et a vu Paul, l'argument est confirmé (crédibilité de l'humain ↑, indice ajouté). S'il y était et ne l'a pas vu : contradiction. Sinon : invérifiable, ajouté avec la crédibilité de la source (§6.4).
- **Force de l'argument** : une accusation sans fait (« Paul est louche ») vaut LR 1,1 ; avec un fait vérifiable, le LR du fait cité ; une révélation de vision par une voyante crédible vaut beaucoup, mais une seconde déclaration de voyante déclenche le protocole de contre-déclaration (§13.2).
- **Réponse** : le bot dit s'il est d'accord et pourquoi (« Je confirme, je l'ai vu aussi »), ou objecte (« Non, Paul était avec moi au Lac toute la nuit »). C'est ce qui permet à un humain de **retourner la table avec un bon argument**, et l'empêche de le faire avec du vent.

Un humain peut donc être soupçonné pour de bonnes raisons (vu dans la zone du meurtre, alibi contredit, défense d'un loup démasqué) et se défendre en apportant des faits que les bots peuvent croiser.

### 12.6 Votes stratégiques

Le vote d'un villageois maximise une valeur attendue :

```
valeur(vote contre j) = P(loup j) × gain_loup − (1 − P(loup j)) × perte_innocent
                        × probabilité_que_le_vote_compte (opinion publique, votes déjà exprimés)
valeur(personne)      = valeur_d'attendre (dépend des jours restants avant cycleLimit)
```

Conséquences :
- au jour 1, presque rien n'est sûr : « personne » gagne souvent, **sans** le 88 % codé en dur ;
- quand `cycleLimit` approche, attendre ne vaut plus rien (les loups gagnent au bout du compte) : le village prend plus de risques, comme un vrai joueur ;
- **coordination** : un bot qui hésite entre deux suspects choisit celui que la table suit déjà (vote utile), mais un bot **certain** vote selon sa certitude et l'annonce (« Je suis sûr de Paul, suivez-moi ») ;
- **ordre de vote** : les bots qui ont des faits forts votent tôt et l'annoncent ; les indécis attendent de voir (et les loups aussi, pour suivre la majorité, voir §13.1).

---

## 13. Rôles : loups, voyante, chasseur, villageois

### 13.1 Loups : la meute

Les loups partagent un **tableau de meute** (blackboard), légitime car ils se parlent sur le canal meute :
- **Cible de la nuit** : choisie par une petite enchère au début de la nuit. Valeur d'une cible = menace (voyante déclarée ou probable, villageois qui accuse juste, chasseur probable) × faisabilité (isolée **selon le flair de la meute**, avantage A3, et ses dernières observations ; faible équipement) × **effet sur le bouc émissaire** (tuer dans une zone où un villageois soupçonné a été vu en fin de jour). La cible la plus haute est retenue ; chaque loup reçoit un rôle (chasseur principal, guetteur qui surveille l'arrivée de témoins).
- **Alibi préparé** : avant la nuit, chaque loup choisit l'alibi qu'il donnera (une zone où personne de vivant ne l'a vu cette nuit-là, de préférence avec un coéquipier qui pourra confirmer), l'enregistre dans `lies`, et `BuildAlibi` le pousse à être vu en public au bon endroit avant la nuit.
- **Le jour** : ne pas défendre un coéquipier trop visiblement (l'affinité est surveillée par les villageois, §6.3) ; accuser de façon plausible avec `persona` (§6.6) ; voter avec la majorité si elle vise un villageois.
- **Sacrifice** (« bus ») : si un coéquipier a `pub` très haut et sera exécuté de toute façon, voter contre lui et même l'accuser pour gagner la confiance du village, si les loups restants y gagnent en espérance (règle de décision simple : P(exécution du coéquipier) > 0,7 **et** il reste au moins un autre loup).
- **Contre-déclaration** : quand une vraie voyante se révèle et accuse un loup, un loup peut se déclarer voyante à son tour et accuser la vraie, si l'opinion publique est partagée et qu'il n'a pas déjà donné d'informations contradictoires. Risqué : réservé aux personnalités audacieuses et à la difficulté Normale et plus.
- **Aube** : fuite et retour à la forme humaine sans témoin (règle actuelle), et choix d'un récit pour la journée.

### 13.2 Voyante

- **Qui inspecter** : le joueur qui apporte le plus d'information, `P(loup) × (1 − P(loup))` (incertitude maximale) multiplié par son influence (il parle beaucoup, il mène les votes). On ne gaspille pas une inspection sur quelqu'un dont on est déjà sûr. Corrige le bug actuel du tri inutile.
- **Quand se révéler** : décision par valeur attendue. Se révéler donne beaucoup de poids au vote mais fait d'elle la cible de la nuit. Elle se révèle si : elle a trouvé un loup **et** (le vote du jour peut l'exécuter avec son poids **ou** elle se sait suspectée **ou** il reste peu de jours). Sinon elle **oriente sans se révéler** : défendre un innocent vérifié, pousser des soupçons sur le loup trouvé avec des arguments ordinaires.
- **Contre-déclaration** : face à une fausse voyante, elle maintient sa déclaration et cite ses visions passées ; les villageois arbitrent avec la cohérence des deux récits (les visions annoncées par chacune sont comparées aux rôles révélés à la mort).

### 13.3 Chasseur

- **Dernier tir** : le joueur de plus grand `P(loup)` (et jamais un innocent certain).
- **Dissuasion** : s'il est fortement accusé, il peut révéler son rôle (« si vous me tuez, j'emporte Paul ») quand cela change le vote ; un loup peut le bluffer.

### 13.4 Villageois

- Enquêter (`Investigate`) : aller parler aux suspects, demander des alibis (« Paul, tu étais où cette nuit ? »), comparer les réponses entre elles.
- Partager ses observations au Conseil (`reportSeen`) même sans accuser : c'est ce qui permet au groupe de croiser les alibis.
- Se méfier des déclarations de rôle non vérifiables, mais les prendre en compte.

---

## 14. Personnalités et niveaux de difficulté

### 14.1 Traits de personnalité (tirés à la création, flux aléatoire du bot)

| Trait | Effet concret |
|---|---|
| Courage | seuil d'engagement au combat, aide aux autres, marge de retour avant la nuit |
| Sociabilité | débit de parole, envie d'enquêter, envie de se grouper |
| Crédulité | crédibilité de départ des autres, atténuation des LR rapportés |
| Méfiance | poids des indices à charge, réticence à voter « personne » |
| Audace (loups) | chasse avec témoins, contre-déclaration, sacrifice |
| Ténacité | hystérésis (§9.2), durée d'engagement |
| Ambition | poids de `Equip`, distance prête à parcourir pour un biome riche |

5 à 6 profils prédéfinis (prudent, bagarreur, bavard, enquêteur, solitaire, suiveur) avec un peu de bruit autour, pour que chaque partie ait des têtes reconnaissables. Les gabarits de phrases dépendent du profil.

### 14.2 Niveaux de difficulté (sans aucune triche)

| Paramètre | Facile | Normal | Difficile |
|---|---|---|---|
| Attention aux percepts faibles | 0,6 | 0,85 | 1,0 |
| Capacité mémoire / oubli | 80 faits, τ = 1 jour | 200, τ = 3 jours | 400, pas d'oubli |
| Indices exploités (annexe A) | basiques (vu, attaque, contradiction directe) | tous sauf affinité | tous + affinité (+ mondes possibles en option) |
| Bruit de décision (softmax) | température 0,25 | 0,08 | 0,02 |
| Temps de réaction (social et réflexes) | 1,2–2,5 s / 0,5 s | 0,8–1,8 s / 0,3 s | 0,5–1,2 s / 0,2 s |
| Coordination de la meute | aucune (chacun sa cible) | cible commune | cible commune + alibis croisés + bouc émissaire |
| Mensonges des loups | se contredisent parfois | cohérents | cohérents + contre-déclaration + sacrifice |
| Économie | plans simples, sans opportunisme | complet | complet + optimisation du trajet |
| A3 Flair du loup | zone actuelle seulement, flou fort | zone + voisines, flou léger | zone + distance 2, flou léger |
| A4 Intuition | désactivée | LR ≤ 1,25, 35 % fausses | LR ≤ 1,4, 25 % fausses |
| A5 Vérification d'alibi | 10 % | 20 % | 35 % |
| A1, A2, A6, A7 | actifs | actifs | actifs |

La difficulté est un réglage de salon (borné par `makeCfg`, comme les autres règles), avec la possibilité de mélanger les niveaux. Elle sert de préréglage aux interrupteurs des avantages, que l'hôte peut ensuite changer un par un (§4 bis.5).

---

## 15. Performance, latence et déterminisme

### 15.1 Ordres de grandeur

Hypothèse haute : 100 salons × 30 joueurs ≈ 2 500 bots sur un processus Node à 20 Hz.

| Couche | Fréquence | Coût unitaire estimé | Coût par bot et par seconde |
|---|---|---|---|
| Perception + mémoire | par événement (~5–20/s par bot) | < 1 µs | ~10 µs |
| Mise à jour de croyances | par fait pertinent (~1/s) | ~1 µs (une addition + affinité) | ~2 µs |
| Normalisation complète | aube, Conseil, mort (~1/min) | ~30 µs pour N = 30 | < 1 µs |
| Délibération utility | 0,5 Hz + événements P1 | ~15 objectifs × 6 facteurs ≈ 5–10 µs | ~5 µs |
| Planification HTN | au changement d'objectif (~0,1/s) | ≤ 30 nœuds ≈ 5 µs | < 1 µs |
| Exécution | 10 Hz (vue), 1 Hz (non vue) | ~1 µs | 1–10 µs |
| Réflexes | 20 Hz, zone vue seulement | < 1 µs | ~10 µs (vue) |
| Social (Conseil) | par message entendu | ~5 µs | ~5 µs |

Total : environ **20 à 50 µs par bot et par seconde**, soit pour 2 500 bots **50 à 125 ms de calcul par seconde**, c'est-à-dire 5 à 12 % d'un cœur. Les estimations sont à confirmer par mesure (§17.3) ; elles laissent une large marge.

Sur un téléphone en solo (1 salon, ≤ 29 bots) : environ 1 ms par seconde, invisible à côté du rendu 3D.

### 15.2 Règles d'écriture pour tenir ces chiffres

- Croyances en tableaux typés (`Float32Array` de taille N, matrice d'affinité N×N) alloués une fois.
- Pas de création d'objets dans les boucles par tick (réutiliser les objets d'action, pools simples).
- Distances entre zones précalculées à la génération du monde (BFS depuis chaque zone, ≤ 90 × 90).
- Recherches de proximité en zone vue avec la grille spatiale déjà présente dans `ZoneSim`.
- Pas de `JSON.stringify` ni d'expressions régulières dans les boucles fréquentes (l'analyse du tchat ne tourne qu'à la réception d'un message).

### 15.3 Ordonnanceur et découpage du temps

Un `AIScheduler` par salon répartit le travail :
- **décalage** : chaque bot délibère à un tick qui dépend de son identifiant (`tick % période == id % période`), pour lisser la charge ;
- **budget par tick** exprimé en **unités de travail déterministes** (ex. « 40 délibérations par tick au maximum »), pas en millisecondes : ainsi le résultat d'une partie ne dépend pas de la vitesse de la machine ;
- les tâches lourdes (normalisation complète pour tous, préparation des votes du Conseil, option mondes possibles) sont **découpées** en tranches traitées sur plusieurs ticks, avec la règle de version de §9.7 ;
- **priorités** : réflexes et exécution ne sont jamais différés ; délibérations P1 avant P2 ; parole et enquête en dernier ;
- **soupape de sécurité** : on mesure aussi le temps réel par tick ; si un salon dépasse 2 ms pendant plusieurs ticks, on le journalise (et en dernier recours on allonge la période de délibération de ce salon). Ce mode dégradé est le seul endroit où le temps réel influe, et il est signalé.

### 15.4 Pas de blocage de la boucle

Toutes les opérations sont bornées (pas de boucle « jusqu'à trouver ») : HTN ≤ 30 nœuds, BFS ≤ nombre de zones, normalisation ≤ 12 itérations, analyse de tchat ≤ 140 caractères. Pas besoin de threads (`worker_threads`) : le coût total ne le justifie pas, et ils compliqueraient le solo dans le navigateur. Si un jour c'était nécessaire, le découpage en salons s'y prête (un worker par groupe de salons), sans toucher à l'IA.

### 15.5 Déterminisme

- Chaque cerveau a son flux aléatoire : `rng(seed ^ (id × 0x9e3779b1) ^ salt)`. L'ordre de mise à jour des bots est fixe (par identifiant).
- Les `Math.random` des bots de `ZoneSim` sont remplacés par ce flux (étape 0).
- Conséquence : `tools/sim.ts` rejoue exactement une partie à partir de sa graine, ce qui permet de déboguer une décision bizarre et de comparer deux réglages sur les mêmes parties.

### 15.6 Latence ressentie

- Réflexes dans le tick (50 ms) ; délibérations urgentes au tick suivant ; paroles avec un délai volontaire de 0,5 à 4 s (pour paraître humain, pas par lenteur).
- L'IA ne touche pas au réseau : elle n'ajoute rien aux messages envoyés, sauf les paroles et les instantanés qui existent déjà.

---

## 16. Plan d'implémentation par étapes

Chaque étape est livrable seule : le jeu reste jouable et `npm test` / `npm run sim` restent verts à chaque fin d'étape. Les efforts sont estimés pour toi (≈ 1 an d'expérience), en jours de travail concentré ; si c'est moi qui implémente, c'est beaucoup plus rapide.

### Structure de fichiers proposée

```
core/ai/
  index.ts              // points d'entrée appelés par rules.ts / zonesim.ts / room.ts
  brain.ts              // classe Brain : relie les couches
  scheduler.ts          // AIScheduler (§15.3)
  oracle.ts             // la seule porte vers l'information cachée : avantages A1–A7 (§4 bis)
  rng.ts                // flux aléatoire par bot
  senses.ts             // façade Senses + PlayerView (§4)
  percepts.ts           // conversion événements → percepts + filtres de visibilité
  memory.ts             // faits, ligne de temps des positions, oubli (§5)
  beliefs.ts            // log-odds, normalisation, affinité, crédibilité, opinion publique (§6)
  decide/
    curves.ts           // courbes de réponse (annexe B)
    goals.ts            // objectifs et considérations (§8.1)
    utility.ts          // choix d'objectif + engagement + hystérésis (§9)
  plan/
    htn.ts              // décomposition (§8.3)
    methods/*.ts        // méthodes par domaine : equip, survive, night, wolf, social
  exec/
    actions.ts          // interface Action + actions primitives
    embodied.ts         // exécuteur ZoneSim
    abstract.ts         // exécuteur hors vue
    bridge.ts           // conversions vue ↔ non vue, stocks abstraits (§10.3–10.4)
    reflex.ts           // couche réflexe (§9.4 P0)
  social/
    acts.ts             // actes de parole
    parser.ts           // analyse du tchat (§12.4)
    templates.json      // gabarits par profil
    render.ts           // actes → texte
    dialogue.ts         // files d'intentions, tours de parole (§12.2)
    vote.ts             // votes (§12.6)
  roles/
    wolf.ts pack.ts seer.ts hunter.ts villager.ts
  config/ai.json        // tous les poids, LR, seuils, profils, niveaux
  debug/trace.ts        // trace lisible des décisions (pour l'admin et les tests)
tools/
  sim.ts                // étendu : métriques (§17.2)
  tune.ts               // réglage des poids par recherche aléatoire (§17.4)
  scenario.ts           // rejouer une situation scriptée
```

### Étapes

| # | Contenu | Résultat visible | Effort |
|---|---|---|---|
| **0** | Fondations : `rng.ts`, `scheduler.ts`, `senses.ts` + test anti-triche, suppression des `Math.random` des bots, `trace.ts`, métriques de base dans `sim.ts`. On branche le cerveau **sans changer les décisions** (il observe seulement). | Parties reproductibles, rien ne change pour le joueur. **Fait** (voir « Étape 0 : ce qui a été livré ») | 3–4 j |
| **1** | Perception, mémoire, croyances (§4–6), module `Oracle` avec A2 à A6 (§4 bis). `botVote`, `hunterAuto`, `voyanteBot` et `pickTarget` lisent les nouvelles croyances (`pickTarget` passe au flair A3). | Votes nettement plus justes, voyante qui inspecte bien, loups qui chassent avec un avantage borné ; interrupteurs A2 à A6 au salon. **Fait** (voir « Étape 1 : ce qui a été livré ») | 5–7 j |
| **2** | Social : actes, gabarits, analyseur du tchat, accusations argumentées, alibis demandés et donnés, tours de parole (§12.1–12.5). | Les bots parlent avec des faits réels, répondent aux humains, peuvent être convaincus. **Fait** (voir « Étape 2 : ce qui a été livré ») | 7–10 j |
| **3** | Décision et exécution : utility + engagement (§7–9), HTN, inventaire réel et recettes, deux exécuteurs et stocks abstraits (§10), regroupement nocturne, combat (§11). Économie simplifiée hors vue (A7) et carte connue (A1). Remplace `upgradeBot`, `botMoveDay`, `dayBrawls`, `villagerNightAI`, `ZoneSim.wander`. | Les bots minent vraiment, rentrent à temps, ne lâchent pas un travail à 80 %, se groupent la nuit. **Fait** (voir « Étape 3 : ce qui a été livré ») | 8–12 j |
| **4** | Rôles avancés : meute (cible par le flair, alibis croisés, bouc émissaire, sacrifice, contre-déclaration), voyante (révélation), chasseur, votes stratégiques complets (§12.6, §13). | Les loups deviennent de vrais adversaires. **Fait en partie** (voir « Étape 4 : ce qui a été livré ») | 5–8 j |
| **5** | Personnalités, difficultés (§14), réglage des poids par simulation (`tune.ts`), équilibrage cible 45–55 % par camp en Normal. | Choix Facile / Normal / Difficile au salon, comme préréglage des avantages. **Fait** (voir « Étape 5 : ce qui a été livré ») | 5–7 j |

Total : **environ 33 à 48 jours de travail** (la triche contrôlée en fait gagner environ 5, et l'étape facultative est retirée) pour les étapes 0 à 5, soit 2 à 3 mois à temps partiel. Les étapes 1 et 2 seules donnent déjà l'essentiel du « je me sens challengé » côté social ; l'étape 3 apporte le côté survie crédible.

### Étape 0 : ce qui a été livré

- `core/ai/rng.ts` et `core/ai/streams.ts` : un flux aléatoire par bot et par usage, rangé sur la partie, qui ne consomme jamais `G.rng`.
- `core/zonesim.ts` : les bots visibles (`syncBots`, `wander`) et les points d'arrivée n'utilisent plus `Math.random` ; à graine égale, ils bougent pareil. La faune, le butin des coffres et les drops gardent `Math.random` pour l'instant (hors IA des bots, à traiter avec l'étape 3).
- `core/ai/senses.ts` (façade sans rôle ni camp), `core/ai/oracle.ts` (interrupteurs A1 à A7, A1 et A2 branchés, A3 à A6 neutres jusqu'à l'étape 1).
- `core/ai/scheduler.ts` (décalage par identifiant, budget en délibérations), `core/ai/brain.ts` (observation seulement), `core/ai/debug/trace.ts` (anneau de 128 lignes par bot, réglable dans `ai.json`), `core/ai/index.ts` (`installAI`, crochet `G.hooks.ai` appelé à la fin de `R.step`, branché dans `Room`).
- `tools/sim.ts` : précision des votes villageois (globale et dès le jour 2), exécutions justes, jour du premier loup exécuté, coût de l'IA par pas ; option `--sans-ia`.
- ESLint interdit `Math.random` dans `core/ai`. `tests/ai.test.ts` : déterminisme, ordonnanceur, 200 parties sans fuite, partie identique avec ou sans cerveaux, trace, bots visibles reproductibles.
- Mesures de départ (30 parties par taille) : votes villageois sur des loups 49 % à 8 joueurs, 42 % à 16, 39 % à 30 ; exécutions justes 43 à 47 % ; premier loup exécuté vers le jour 3 dans 60 à 73 % des parties. Victoires inchangées (63 %, 63 %, 13 %). C'est la base à battre à l'étape 1.

### Étape 1 : ce qui a été livré

- `core/rules.ts` envoie des observations (`core/ai/percepts.ts`) aux cerveaux, au même endroit que les anciens soupçons `addSus` (gardés pour les parties sans IA) : loup vu, agression vue, meurtre vu, mort annoncée avec le rôle révélé, départ d'un joueur de sa zone, accusation, défense, déclaration de voyante, aveu, vote, vision, cri de la nuit. Le moteur garde ses règles de visibilité : un bot ne reçoit que ce que ses yeux ou ses oreilles pouvaient capter.
- `core/ai/memory.ts` : faits datés comptés une seule fois (identifiant par fait), ligne de temps des positions vues (12 entrées par joueur), départs, paroles, votes, rôles révélés, morts de la nuit, cris.
- `core/ai/beliefs.ts` : log-odds par joueur, normalisation exacte sur les loups restants W (bornes 0,02 et 0,98 hors certitudes), deux passes (ses propres observations, puis ce que disent les autres pondéré par leur crédibilité et par le soupçon qu'on a sur eux), crédibilité des voyantes vérifiée par les rôles révélés, jugement après coup des votes et des paroles (E40 à E44, E51, E52). Recalcul seulement quand la mémoire ou la liste des vivants change.
- Réglages des LR par rapport à l'annexe A, après simulation : E10 passe de 2,5 à 1,8 et E11 de 2,0 à 1,6 (trop de faux positifs) ; ajout de « E44 : a accusé quelqu'un qui s'est révélé villageois » (LR 1,3) ; une accusation contre soi qu'on sait fausse rend l'orateur suspect (LR 1,3 à 4 selon ce qu'il prétend avoir vu).
- `core/ai/oracle.ts` : A3 (flair des loups, zone et voisines, flou d'une unité 20 % du temps), A4 (intuition, 2 par jour au plus, LR 1,1 à 1,25, fausse 35 % du temps), A5 (méthode prête et testée, branchée sur les alibis à l'étape 2), A6 (cri entendu depuis une zone voisine). Le hasard de l'Oracle vient du flux du bot.
- `core/ai/decide.ts` : vote des villageois par espérance (gain si loup, perte si innocent, effet de groupe, valeur de « personne » qui baisse quand les jours restants fondent ou que l'égalité approche) ; vision de la voyante qui maximise l'information p(1−p) ; tir du chasseur sur le plus probable, jamais sur un innocent certain ; accusation au Conseil quand on est assez sûr, en disant ce qu'on a vu ; proie des loups dans sa zone (seule de préférence), sinon zone flairée, ou menace connue (voyante, accusateur de la meute, témoin de sa transformation) vue récemment à côté ; vote et accusations des loups qui suivent la foule ou détournent les voix ; retour au village d'un villageois isolé qui entend un cri. Tout passe par des crochets (`G.hooks.aiVote`, `aiSeerPick`, `aiHunterPick`, `aiWolfTarget`, `aiAccuse`, `aiNightMove`, `aiCry`) : sans IA, le comportement d'avant reste.
- Réglages au lancement : clés `advA2`, `advA3`, `advA4`, `advA6` (0/1) dans `cfgSpec`, visibles dans le formulaire des règles du salon en ligne ; rangée « Atouts des bots » dans le menu solo, mémorisée sur l'appareil.
- `tools/sim.ts` affiche aussi les morts des loups par cause (vote, chasseur, rixe) et les victimes par nuit. `tests/ai-beliefs.test.ts` : normalisation, comptage unique, démasquage, voyante démentie, interrupteurs, A3 à A6, précision des votes, vision et tir.
- Mesures (100 parties par taille, sans IA → avec IA) :

| Joueurs | Votes villageois sur des loups | Exécutions justes | Village gagne |
|---|---|---|---|
| 6 | 61 % → 61 % | 40 % → 37 % | 42 % → 55 % |
| 8 | 45 % → 85 % | 38 % → 82 % | 60 % → 93 % |
| 12 | 42 % → 86 % | 39 % → 83 % | 58 % → 95 % |
| 16 | 40 % → 78 % | 39 % → 72 % | 53 % → 83 % |
| 24 | 39 % → 82 % | 39 % → 78 % | 21 % → 73 % |
| 30 | 40 % → 85 % | 41 % → 78 % | 11 % → 55 % |

  Coût de l'IA : 1 à 3,5 µs par pas en médiane, 45 µs au pire.
- **Équilibre** : le village est maintenant bien plus fort que les loups, parce que les loups n'ont pas encore leurs outils de tromperie (alibis inventés, bouc émissaire, fausse voyante coordonnée : étape 4). Couper les avantages ne rééquilibre pas : l'écart vient de l'information publique bien exploitée (votes, rôles révélés, voyante, témoins). Le rééquilibrage passe par l'étape 4, puis par le réglage fin de l'étape 5 (cible 45–55 % par camp en Normal).

### Étape 2 : ce qui a été livré

- `core/ai/social/acts.ts` : les actes de parole (accuser avec des indices, défendre, annoncer un rôle, donner ou demander un alibi, rapporter qui on a vu où, révéler une vision, approuver ou contester, intention de vote, appel à l'aide, salut, demande d'infos). Les moments « cette nuit », « la nuit dernière », « hier », « aujourd'hui » se ramènent à une période (jour, nuit ou journée).
- `core/ai/social/parser.ts` : l'analyseur du tchat humain, sans IA. Normalisation (accents, ponctuation, abréviations du tchat : jsuis, tkt, slt…), prénoms reconnus malgré une faute ou un début de nom (jamais sur un mot courant), zones, moments, puis mots-clés pondérés. Une phrase peut donner plusieurs actes ; ce qui n'est pas compris donne `ambient`, ou `clarify` si on a interpellé un bot.
- `core/ai/social/templates.json` et `render.ts` : environ 170 phrases, rangées par acte, par certitude (sûr, louche, faible) et par personnalité (bavard, sec, prudent), avec « au », « à la », « aux », « à l' » selon la zone et sans deviner le genre de personne. `evidence.ts` choisit les deux meilleurs indices réels contre (ou pour) quelqu'un, en évitant de répéter les mêmes.
- `core/ai/social/dialogue.ts` : la file de parole. Une intention par bot et par sujet, un délai de réaction (1,5 à 4 s plus la longueur), un seul orateur à la fois par lieu (Conseil : 2 à 4 s entre deux messages, zone : 3 à 7 s), les messages périmés sont jetés. Droit de réponse une fois par accusateur et par jour, alibi donné une fois par période, plafond de réactions par sujet.
- Alibis : chaque cerveau note où il a vu chacun par période (`memory.presence`). Un alibi ou un témoignage est confirmé ou contredit par ce que le bot a vu lui-même, sinon par l'avantage A5 (l'Oracle vérifie une fois sur deux et répond comme un témoin flou). Alibi contredit : fait E20 (LR 4) et le bot le dit publiquement ; confirmé : E21 (LR 0,7). Un témoignage contredit rend son auteur suspect (E53). Un loup qui était sur la zone d'un meurtre ment : il annonce une zone voisine sans mort, de préférence une que son flair a trouvée vide.
- Les bots se laissent convaincre : une accusation argumentée de quelqu'un de crédible devient un fait rapporté pesé par la crédibilité, une défense argumentée aussi ; un alibi confirmé redonne du crédit à son auteur, un mensonge prouvé le lui retire.
- Le tchat humain passe par l'analyseur (`G.hooks.aiHear`) : appel à l'aide, déclaration de voyante, accusation, alibi, question « t'étais où ? » ont tous une réponse des bots concernés. Les bots parlent par `G.hooks.aiSpeak` ; sans IA, les anciennes phrases restent.
- Interrupteur `advA5` (« 🕵️ Alibis ») au salon et dans le menu solo.
- **Bogue corrigé dans `startNight`** : la ligne qui remet à zéro la vision de la voyante, les morts de la nuit et le Conseil était avalée par un commentaire. La voyante n'avait donc qu'une vision par partie, et les morts de la nuit s'accumulaient. Ça renforce le village.
- `tests/ai-social.test.ts` : analyseur (fautes, débuts de nom, mots courants jamais pris pour des prénoms, « loup » qui ne désigne pas le Lac de la Louve), rendu, alibis contredits qui donnent un fait E20, tours de parole au Conseil, déterminisme du tchat, réponse à un humain qui demande un alibi.
- Mesures (60 parties par taille, étape 1 → étape 2) : village gagne 55 % → 55 % à 6 joueurs, 93 % → 95 % à 8, 95 % → 92 % à 12, 83 % → 93 % à 16, 55 % → 50 % à 30. Votes villageois sur des loups 63 à 88 %. Sur une partie à 10 bots : environ 76 messages des bots, 13 alibis confirmés, 6 contredits, A5 utilisé 10 fois. Coût de l'IA inchangé (1 à 4,4 µs par pas en médiane).
- **Équilibre** : toujours trop favorable au village entre 8 et 16 joueurs. Les loups mentent déjà sur leurs alibis, mais sans coordination ni bouc émissaire : c'est l'étape 4.

### Étape 3 : ce qui a été livré

- `core/ai/survive/econ.ts` : le **kit** d'un bot (matériaux, pioche, hache, forge de camp), lu depuis l'inventaire réel quand un bot remplace un humain. La **liste des pièces** à viser (4 pièces d'armure et l'épée, gain de puissance relatif `R.power`). Un **planificateur HTN léger** qui déroule une pièce en tâches `go`, `gather`, `placeForge`, `craft`, avec les préconditions d'outils (hache pour le bois, pioche du bon niveau pour chaque minerai), la meilleure zone de récolte (biome, distance, stock restant) et la forge (village, forge de camp, ou en poser une si on est loin). Au plus 30 nœuds, profondeur 3.
- **Stocks abstraits partagés** (`Stocks`, version A7) : chaque zone a un stock de minerai calculé comme le contenu réel généré (filons de la taille de carte, table des minerais du biome, rendement), partagé par tous les bots, qui repousse lentement. Le minage des bots ne vide pas les filons réels. Sans ce stock, tous les bots étaient en diamant à la nuit 3 ; avec lui, 8 joueurs se partagent environ 100 cuivres et 20 diamants au départ, et les bots se disputent vraiment les ressources.
- `core/ai/survive/agent.ts` : la **décision** (utility, §8.2) entre s'équiper, rentrer, flâner et ne rien faire, et l'**engagement** (§9) :
  - on compare ce qui **reste** à faire, pénurie comprise, avec la même mesure pour choisir un plan et pour le continuer ;
  - hystérésis 15 %, durée minimale 4 s, malus de 20 s sur un objectif abandonné, détecteur d'oscillation (A → B → A en moins de 30 s double l'hystérésis pendant 60 s) ;
  - un plan d'équipement interrompu (combat, fuite, retour) est **suspendu** (pile de 2), repris à l'étape où il en était, avec sa progression gardée 20 s ; abandonné après 60 s ;
  - étapes atomiques (poser une forge 1,5 s, fabriquer 1 s) ;
  - en cas d'échec (filon vide, outil manquant), on **répare** le plan pour la même pièce s'il ne coûte pas beaucoup plus cher, sinon la pièce est mise de côté 90 s.
- **Rentrer avant la nuit** (§10.5) : contrainte dure (un plan doit finir, trajet de retour compris, avant la nuit avec une marge de 10 à 40 s selon l'audace), puis courbe de deadline. La « maison » est la zone la plus sûre à 3 sauts ou moins (confiance dans les présents connus, bonus pour le village).
- **Regroupement de nuit** : chaque villageois choisit la zone voisine où sont les gens à qui il fait le plus confiance (`1 − P(loup)`, mémoire des 90 dernières secondes), avec hystérésis. Il réagit toujours aux cris de mort (A6). Réglage `survive.regroup` dans `ai.json` pour revenir aux déplacements de nuit d'avant.
- `core/ai/survive/combat.ts` (§11) : rapport de force (`R.power`, bonus de nombre), seuil d'engagement selon l'audace (1,3 prudent, 0,8 téméraire). Frappé, un bot **riposte** ou **fuit** vers la zone voisine la plus sûre. Les alliés de confiance **viennent en renfort** selon la confiance, le rapport de force et le courage. Les rixes de jour visent un joueur très soupçonné (P ≥ 0,9) ou vu en loup, si le rapport est bon.
- Crochets dans `core/rules.ts` (aucune règle changée) : `aiDayBot`, `aiNightBot`, `aiBrawl`, `aiReply`, `aiJoin` ; `R.travel`, `R.startFight`, `R.inFight` exposés. Sans IA, ou avec `installAI(G, { survive: false })`, le comportement d'avant reste.
- `core/zonesim.ts` : en zone vue, un bot qui récolte marche vers un vrai filon, un arbre, un objet au sol ou la forge du bon type (`aiZoneTask`). C'est de l'affichage : le décompte reste celui du stock abstrait.
- Traces : `but`, `craft`, `forge`, `échec`, `oscillation`, `regroupe`. L'anneau passe à 128 lignes par bot (réglable : `trace.perBot`).
- `tools/sim.ts` : `--sans-survie`, et un tableau de survie (équipement aux nuits 1 à 3, crafts, rentrés à temps, bascules et oscillations, échecs, combats).
- `tests/ai-survive.test.ts` : planificateur (pioche avant le cuivre, pas de bois sans hache, coûts exacts), stocks qui baissent et repoussent, bots qui s'équipent en fabriquant, chemin d'avant intact sans survie, 80 % rentrés à temps et moins de 5 % d'oscillations, riposte ou fuite selon le rapport de force, déterminisme, aucune fuite d'information.
- Mesures (40 parties par taille, Normal, étape 3 contre l'IA d'avant sans survie) :

| Joueurs | Rentrés à temps | Crafts / partie | Oscillations / bascules | Puissance N1 · N3 (avant) | Victimes / nuit (avant) | Durée en jours (avant) | Village gagne (avant) |
|---|---|---|---|---|---|---|---|
| 6 | 95 % | 63 | 1 / 120 | 419 · 640 (426 · 779) | 0,64 (1,30) | 3,3 (2,4) | 60 % (55 %) |
| 8 | 96 % | 92 | 2 / 235 | 404 · 620 (418 · 744) | 0,37 (1,22) | 5,7 (3,5) | 70 % (70 %) |
| 12 | 96 % | 135 | 0 / 435 | 382 · 587 (418 · 747) | 0,45 (1,55) | 7,2 (5,0) | 35 % (55 %) |
| 16 | 95 % | 179 | 3 / 610 | 362 · 586 (406 · 706) | 0,58 (1,76) | 7,5 (5,9) | 15 % (48 %) |
| 24 | 93 % | 260 | 12 / 1028 | 340 · 537 (420 · 738) | 1,15 (2,38) | 7,8 (6,8) | 18 % (55 %) |
| 30 | 93 % | 314 | 13 / 1239 | 336 · 526 (421 · 757) | 1,68 (2,96) | 7,2 (7,0) | 63 % (50 %) |

  Aucune partie bloquée. Coût de l'IA : 2,6 à 17 µs par pas en médiane (contre 1,8 à 4,7 µs avant), pire cas 432 µs à 30 joueurs.
- **Effets à connaître (l'équilibrage n'est pas l'objet de cette étape)** :
  - les villageois groupés la nuit sont deux à trois fois moins tués. Les parties durent plus longtemps et atteignent souvent la limite de 7 jours, que les loups gagnent. Avec `survive.regroup` coupé, on mesure environ 0,8 victime par nuit à 8 et 12 joueurs ;
  - moins de meurtres, c'est aussi moins de mensonges à démasquer : les alibis contredits deviennent rares ;
  - les bots prennent l'épée d'abord (le plus gros gain de puissance) et l'armure ensuite ; ils sont un peu moins puissants qu'avant à la nuit 3, car le minerai est partagé ;
  - la table du niveau Normal (étape 5) a été réglée avant l'étape 3 : les taux de victoire ci-dessus ne sont pas une cible.
- **Pas encore fait** : les détours opportunistes (§9.8), le pillage des coffres par les bots, la faim et la cuisson (§10.5), la concentration des coups et les cris de ralliement en combat (§11), l'exécuteur incarné qui ne fait qu'afficher (le décompte reste abstrait). Les interrupteurs A1 et A7 ne changent rien à la survie : elle suppose toujours la carte connue et l'économie simplifiée hors vue.

### Étape 4 : ce qui a été livré

- `core/ai/pack.ts` : le tableau de la meute, que les loups partagent puisqu'ils se parlent sur leur canal. Il ne lit que ce que les loups savent (leurs mémoires, leur meute, l'information publique). Il choisit le **bouc émissaire** du jour : un villageois déjà soupçonné en public, qui n'a pas de compagnons pour témoigner de sa nuit, jamais une Voyante annoncée ni quelqu'un qu'une vision a blanchi ; le même que la veille de préférence. Il tient l'alibi commun de la meute par nuit, la fausse Voyante (une par partie) et les joueurs épargnés une nuit.
- **Alibis couverts** : quand un loup donne son alibi, un coéquipier qui était au même endroit, ou qui a annoncé le même mensonge, le confirme (70 % du temps). Un loup en danger ment sur la zone commune de la meute, pour être couvert.
- **Faux témoin** : un loup par jour (60 % du temps) dit avoir vu le bouc émissaire sur la zone du meurtre de la nuit, et une fois sur deux prétend l'avoir vu attaquer. Les loups accusent le bouc émissaire même sans indice, approuvent plus volontiers les accusations contre lui, et ne défendent plus un coéquipier perdu d'avance.
- **Votes** : bonus pour le bouc émissaire ; **sacrifice** d'un coéquipier perdu d'avance (au moins 40 % des voix et deux de plus que tout autre, jamais le dernier loup) pour gagner la confiance du village ; nouveau crochet `G.hooks.aiVoteAt` : la meute vote tôt sur son bouc émissaire pour entraîner la table, les villageois sûrs d'eux votent tôt, les indécis attendent.
- **Contre-déclaration** : quand la vraie Voyante accuse un loup, un loup (65 % du temps, une fois par partie) s'annonce Voyante à son tour et l'accuse ; la meute épargne la vraie Voyante cette nuit-là pour ne pas démentir son mensonge, puis la fausse Voyante annonce une « vision » chaque Conseil. Côté village, deux Voyantes annoncées font tomber la crédibilité des deux à 0,3, jusqu'à ce que les rôles révélés tranchent. Nouvelles phrases `role.twoSeers`, `seer.wolf`, `seer.clear`, `seer.counter`.
- **La Voyante choisit son moment** (`seerShouldReveal`, crochet `aiSeerReveal`) : elle parle quand on l'accuse, quand le loup vu est déjà soupçonné, en fin de partie ou quand il reste 5 joueurs ou moins ; sinon elle attend souvent (25 % de révélations les premiers jours, 60 % à partir du jour 3).
- **Transformation** (`aiMayTransform`) : un loup vu par des témoins ne se transforme plus qu'en fin de nuit, si personne n'est encore mort et avec au plus un témoin.
- A5 rendu plus rare : 35 % de chances par vérification, 2 vérifications par bot et par jour, LR 2,5 au lieu de 4 quand l'alibi est faux.
- `tests/ai-pack.test.ts` : bouc émissaire toujours villageois et jamais Voyante annoncée, sacrifice, contre-déclaration qui fait douter le village, moment de la révélation, alibis couverts.
- Mesures (60 parties par taille, étape 2 → étape 4) : village gagne 55 % → 62 % à 6 joueurs, 95 % → 95 % à 8, 92 % → 93 % à 12, 93 % → 97 % à 16, 50 % → 57 % à 30. Sur 40 parties à 12 joueurs : une fausse Voyante dans 25 % des parties, 0,3 alibi couvert par partie. On voit dans les parties des Voyantes exécutées comme boucs émissaires. Coût de l'IA inchangé (1 à 4,5 µs par pas en médiane).
- **Équilibre, constat honnête** : la tromperie des loups ne déplace presque pas les victoires. Les mesures montrent pourquoi :
  - sans IA, les règles donnent déjà 60 % au village à 12 joueurs ;
  - l'information du village est très redondante : couper une seule source d'indices (témoins, alibis, votes, voyante, accusations, cris) laisse le village à 80–85 % ; couper toutes les sources le fait tomber à 18 % ;
  - couper tous les avantages des bots villageois ne change rien (85 %) ;
  - tuer plus la nuit (quota de victimes relevé de 0,5 à 0,75) ne suffit pas non plus.

  Les bots villageois sont simplement trop bons lecteurs : ils retiennent tout et ne se trompent pas de calcul. Le rééquilibrage relève de l'étape 5 (villageois imparfaits : mémoire qui s'efface, attention limitée, personnalités crédules ; niveaux Facile, Normal, Difficile) ou d'un réglage des règles (plus de loups entre 8 et 16 joueurs).
- **Pas encore fait** : la dissuasion du Chasseur (§13.3 : les loups qui évitent un chasseur annoncé) et les rôles à venir.

### Étape 5 : ce qui a été livré

- `core/ai/mind.ts` : chaque bot a un **niveau** et une **personnalité**.
- **Adresse** : un nombre entre 0 et 1 qui règle, sans aucune triche, ce qu'un bot tire de ce qu'il voit :
  - attention : part des observations faibles remarquées (paroles, votes, départs, qui est là) : 45 % à 100 % ;
  - oubli : un indice perd la moitié de son poids en 0,8 jour au plus bas, jamais au plus haut ;
  - bruit de décision au vote : 0,35 à 0,05 ;
  - recoupement des lieux (zone du meurtre, alibis, nuit passée ensemble) et jugement après coup des votes et des paroles : de rien à tout ;
  - certitude pour accuser au Conseil : 0,7 à 0,55 ; vérification d'alibi A5 : 10 % à 35 %.
- **Niveaux** (clé `botLevel`, 0 à 2) : Facile vaut une adresse 0 et des loups sans coordination ; Difficile vaut 1 avec toute la meute de l'étape 4. **Normal** suit une table par nombre de joueurs, réglée par simulation pour viser une partie équilibrée (adresse 0,7 à 6 joueurs, 0 à 8, 0,15 à 12, 0,25 à 16, 0,92 à 30, interpolée entre les deux), avec toute la meute.
- **Personnalités** : six profils (prudent, bagarreur, bavard, enquêteur, solitaire, suiveur), avec un peu de bruit. Crédulité (crédit accordé à la parole des autres), méfiance (poids des indices à charge vus soi-même), sociabilité (envie de demander et de donner des alibis), audace (faux témoin des loups), suivisme (effet de groupe au vote). Le style des phrases suit le profil.
- Interface : rangée « Niveau » (🙂 Facile, ⚖️ Normal, 😈 Difficile) dans le menu solo, mémorisée ; Facile retire aussi l'intuition et la vérification des alibis. Au salon en ligne, règle « Niveau des bots ».
- `tests/ai-mind.test.ts` (niveaux, table, personnalités stables, meute sans coordination en Facile) ; le test de précision des votes vérifie aussi que Facile vote moins juste que Difficile.
- Mesures (100 parties par taille, village gagne) :

| Joueurs | Facile | Normal | Difficile |
|---|---|---|---|
| 6 | 38 % | 50 % | 58 % |
| 8 | 58 % | 65 % | 97 % |
| 12 | 43 % | 49 % | 94 % |
| 16 | 33 % | 46 % | 92 % |
| 24 | 5 % | 50 % | 89 % |
| 30 | 1 % | 53 % | 56 % |

- **Limite connue** : à 8 joueurs, le village gagne encore 65 % en Normal, même avec l'adresse la plus basse. C'est la règle qui le veut : 2 loups face à 6 joueurs, dont une Voyante et un Chasseur. Un troisième loup à 8 joueurs, ou un Chasseur seulement à partir de 10, rééquilibrerait. À 30 joueurs, la limite de 7 jours pèse lourd (Difficile ne fait que 56 %). Ces deux réglages de règles restent à décider.
- **Pas encore fait** : la recherche automatique des poids (`tools/tune.ts`) ; la table de Normal a été réglée à la main par simulation. Les traits courage, ténacité et ambition attendent l'étape 3 (survie et économie).

### Interfaces clés (résumé)

```ts
export interface Brain {
  readonly id: number;
  mode: 'full' | 'perceiveOnly';           // humain = perceiveOnly (§3.3)
  perceive(p: Percept): void;              // appelé par le routeur d'événements
  deliberate(s: Senses): Decision | null;  // par le scheduler
  exec(s: Senses, dt: number): void;       // exécution + réflexes
  speakIntents(): SpeechIntent[];          // lu par le dialogue
  trace(): TraceLine[];                    // debug
}
export interface Decision { goal: GoalId; score: number; plan: TaskRef[]; version: number; why: string[] }
export interface Goal { id: GoalId; considerations: Consideration[]; weight: number; methodRoot: string }
export interface Consideration { input(s: Senses, b: BrainState): number; curve: Curve }
```

---

## 17. Tests, métriques et réglage par simulation

### 17.1 Tests unitaires (vitest)

- **Fuites** : `Proxy` sur les vues, 200 parties `headless` sans accès caché hors de l'`Oracle` (§4.1).
- **Avantages** : chaque avantage A1–A7 peut être coupé dans `ai.json` ; la simulation compare les taux de victoire avec et sans, pour vérifier qu'aucun ne décide à lui seul des parties.
- **Croyances** : un fait compté une seule fois ; normalisation qui somme à `W` ; démasquer un loup fait baisser les autres quand `W` = 1 ; contradiction de position effondre la crédibilité.
- **Engagement** : à 80 % d'un minage, une option légèrement meilleure ne fait pas basculer ; à 10 %, elle fait basculer ; une interruption P0 suspend puis reprend le plan ; une délibération dont la version a changé est jetée.
- **Invalidation** : filon épuisé → autre filon de la zone sans repasser par la délibération.
- **Analyseur** : un jeu de 100 phrases réelles (fautes, abréviations) → actes attendus.
- **Cohérence vue / non vue** : un bot qui passe 3 fois d'un mode à l'autre pendant un minage finit avec le même nombre de minerais et dans le même temps (à 5 % près).

### 17.2 Simulation de masse (`npm run sim`, étendu)

Métriques par taille de partie et par difficulté :

| Métrique | Pourquoi | Cible indicative (Normal) |
|---|---|---|
| Victoire village / loups | équilibre | 45–55 % |
| Précision des votes villageois (part des voix sur des loups) | qualité du raisonnement | > 45 % à partir du jour 2 |
| Exécutions justes / exécutions totales | idem | > 50 % |
| Jour de démasquage du premier loup | rythme | jour 2–3 |
| Survie moyenne de la voyante après révélation | stratégie | ≥ 1 jour |
| Mensonges contredits par jour (loups) | cohérence | ~0 en Normal |
| Plans abandonnés au-delà de 70 % de progression | ton point (§9) | < 3 % |
| Bascules d'objectif par minute et par bot | anti-oscillation | < 2 |
| Bots dehors seuls la nuit (villageois) | survie crédible | faible, dépend du profil |
| Coût IA par tick (p50, p99) | performance | p99 < 1 ms par salon de 30 |
| Parties bloquées | robustesse | 0 |

### 17.3 Scénarios scriptés (`tools/scenario.ts`)

Situations construites à la main et rejouées : « loup vu en train de se transformer → le témoin accuse avec ce fait au Conseil et vote », « humain qui ment sur sa position devant un bot qui l'a vu ailleurs → le bot le contredit », « bot à 80 % d'un minage quand la Brume est annoncée → il finit puis part ». Chaque scénario vérifie la trace de décision.

### 17.4 Réglage des poids (« machine learning » léger et justifié)

`tools/tune.ts` fait une **recherche aléatoire puis une montée de colline** sur les poids de `config/ai.json` : pour chaque jeu de poids candidat, 300 parties à graines fixes, on mesure une fonction objectif (précision des votes + équilibre des camps − abandons de plans − oscillations), on garde le meilleur, on perturbe, on recommence. C'est simple, sans dépendance, et ça tourne la nuit sur un PC. Pour éviter le sur-apprentissage, on valide sur un second lot de graines jamais utilisé pendant le réglage. Les **loups et les villageois sont réglés en alternance** (sinon on optimise un camp contre un adversaire figé).

### 17.5 Outil de trace

`trace.ts` écrit pour un bot donné : objectif choisi, top 3 des scores avec leurs facteurs, raison d'une bascule ou d'un refus de bascule, croyances top 3 avec les indices. Visible dans `/admin` pour une partie en cours et dans la sortie de `scenario.ts`. Sans cet outil, régler une utility AI est très pénible : c'est un investissement prioritaire.

---

## 18. Risques et pièges

| Risque | Parade |
|---|---|
| Trop de paramètres à régler | Tout dans `ai.json`, valeurs de départ raisonnables, réglage automatique (§17.4), trace (§17.5) |
| Bots trop forts : le village gagne toujours, ou les loups toujours | Cible d'équilibre mesurée par simulation, niveau Facile, et `wolfRatio` déjà réglable |
| Oscillations entre objectifs | §9.1–9.2 + détecteur d'oscillation + métrique |
| Bots qui parlent trop | Ordonnanceur de parole, débit borné, anti-radotage |
| Fuite d'information cachée par un raccourci de code | Façade `Senses` + test `Proxy` dans la CI ; les avantages voulus passent tous par l'`Oracle` |
| Un avantage rend les bots injustes ou « devins » | Garde-fous §4 bis.1 (jamais de certitude, plafond, part d'intuitions fausses), mesure avec et sans chaque avantage, retours de vrais joueurs |
| Divergence entre exécuteur incarné et abstrait | Un seul module de conversion, test de cohérence, mêmes formules de durée |
| L'analyseur de tchat comprend mal | Réponse prudente (« tu peux préciser ? »), jeu de phrases de test enrichi avec de vrais messages (les signalements de l'admin montrent le style réel) |
| Coût CPU sous-estimé | Mesure dès l'étape 0, budget en unités, soupape §15.3 |
| Code hérité (`rules.ts` en `@ts-nocheck`) difficile à brancher | Points d'entrée minces, remplacement fonction par fonction, une étape à la fois |
| Joueurs humains qui « exploitent » les bots (phrases magiques) | Les bots ne croient que les faits vérifiables ou la crédibilité gagnée ; une accusation sans fait pèse très peu |
| Déterminisme cassé par un oubli de `Math.random` | Règle ESLint `no-restricted-properties` sur `Math.random` dans `core/` |

---

## 19. Annexes

### Annexe A — Indices et rapports de vraisemblance (valeurs de départ)

| Code | Indice | LR | Niveau |
|---|---|---|---|
| E01 | Transformation vue | certitude | tous |
| E02 | Vision (voyante elle-même) | certitude | tous |
| E03 | Rôle révélé à la mort | certitude | tous |
| E10 | Présent dans la zone d'un meurtre nocturne, la nuit même | 2,5 | tous |
| E11 | Vu quittant la zone d'un futur corps peu avant | 2,0 | Normal+ |
| E12 | Invisible de tous pendant une nuit avec meurtre | 1,4 | Normal+ |
| E13 | Vu toute la nuit dans un groupe ≥ 3 sans mort | 0,6 | Normal+ |
| E14 | Attaqué par un loup et survivant | 0,3 | tous |
| E20 | Position affirmée contredite par observation directe | 4,0 | tous |
| E21 | Position affirmée confirmée par observation directe | 0,7 | tous |
| E22 | Alibi croisé confirmé par un tiers crédible | 0,8 | Normal+ |
| E23 | Deux alibis incompatibles donnés à deux personnes | 6,0 | Normal+ |
| E30 | Agression de jour sans provocation | 3,0 | tous |
| E31 | Meurtre de jour vu | certitude (camp loup ou tueur) | tous |
| E40 | Vote contre un villageois confirmé | 1,4 | Normal+ |
| E41 | Vote contre un loup confirmé | 0,7 | Normal+ |
| E42 | Défense d'un loup confirmé | 2,5 | tous |
| E43 | Accusation précoce d'un loup confirmé | 0,5 | Normal+ |
| E44 | Affinité avec un loup confirmé | `α · A[j][k]` | Difficile |
| E50 | Déclaration de voyante, sans contre-déclaration | 0,6 | tous |
| E51 | Visions annoncées confirmées par les rôles révélés | 0,3 par vision | Normal+ |
| E52 | Vision annoncée démentie par un rôle révélé | certitude (menteur) | tous |
| E60 | Accusation sans fait | 1,1 (sur l'accusé), crédibilité de l'accusateur inchangée | tous |
| E70 | Intuition (A4) | 1,1 à 1,4 vers la vérité, ou l'inverse dans 25–35 % des cas | Normal+ |
| E71 | Vérification partielle d'alibi (A5) | comme E20 ou E21, atténué à 50 % | tous (probabilité selon le niveau) |

### Annexe B — Courbes de réponse

| Courbe | Formule (x ∈ [0,1]) | Usage typique |
|---|---|---|
| Linéaire | `m·x + b` | équipement relatif |
| Quadratique | `x^k` | urgence qui monte tard (faim) |
| Logistique | `1 / (1 + e^(−s·(x − c)))` | deadline de la nuit, danger |
| Inverse | `1 − x^k` | « plus je suis blessé, moins je veux combattre » |
| Palier | `x ≥ seuil ? 1 : 0` | conditions dures (outil requis) |

Toutes paramétrées dans `ai.json`, avec un petit outil de visualisation en option (page `/admin` qui trace la courbe).

### Annexe C — Exemple de journée d'un bot (trace attendue)

```
[jour 2, aube] Léa (villageoise, profil enquêteur, Normal)
  annonce : Marie morte au Bois des Chênes (nuit 1). Mémoire : vu Paul entrer au Bois à la tombée de la nuit (direct).
  croyances : Paul 0,46 (E10, E11) · Hugo 0,22 · Ana 0,18 · … (W = 2 loups restants)
  délibération : Equip 0,64 (épée de fer, ~95 s) · Investigate 0,58 · Eat 0,20 → Equip
  plan : aller Montagne Grise → miner fer ×3 → village → crafter épée de fer
[aube + 41 s] arrivée Montagne Grise ; Paul est là (P2, à revoir)
  délibération : Investigate 0,66 vs continuer Equip 0,70 (minage à 40 %, reste 18 s) → on continue
[aube + 59 s] minage fini ; question à Paul : « Tu étais où cette nuit ? »
  Paul : « Au Lac, avec Hugo. » → claimLocation(Paul, Lac, nuit 1)
  vérification : Léa n'était pas au Lac → invérifiable ; mais elle l'a vu entrer au Bois → contradiction partielle (E20 atténué) → Paul 0,68
[Conseil] Léa : « Paul dit qu'il était au Lac, mais je l'ai vu entrer au Bois des Chênes à la tombée de la nuit, là où Marie est morte. Je vote contre Paul. »
  Hugo (loup, persona) : « Paul était avec moi au Lac. » → E22 pour Paul, mais affinité Hugo ↔ Paul +1
  Ana (villageoise) : « Moi j'étais au Lac, je n'y ai vu ni Paul ni Hugo. » → E20 pour les deux → Paul 0,83, Hugo 0,61
  vote : Paul (valeur attendue 0,61 > personne 0,12)
```

---

*Fin du document. Prochaine étape : ta validation (ou tes remarques), puis « go » pour l'étape 0.*
