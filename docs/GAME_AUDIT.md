# Lune Rouge : pourquoi les bots gagnent, conseils de rééquilibrage et audit de game design

*Analyse du 13 décembre 2026, sur `main` au commit 3336774 (tes réglages : bots en Difficile, limite de jours = loups + 4, Voyante 60/30/10, wolfRatio 0,33). Rien n'a été changé dans le code, les règles ou les réglages du jeu : ce document est une analyse et des propositions.*

## En bref

1. **Tout se joue au Conseil.** Dès le 3e jour, les villageois bots votent contre un loup dans 85 à 93 % des cas. Le Conseil tue 55 à 76 % des loups, et 8 à 9 fois sur 10 c'est lui qui élimine le dernier.
2. **La raison principale : la révélation à la mort, combinée au niveau Difficile.** Quand quelqu'un meurt, son camp est affiché. Les bots Difficile « rejugent » alors qui a voté contre lui la veille. Comme les loups votent en bloc (63 à 79 % des conseils), ils se trahissent dès le premier villageois exécuté. Sans révélation à la mort, le village passe de 85 % à 43 % de victoires à 12 joueurs. En Normal, il tombe à 15 %.
3. **La nuit ne tue presque plus personne.** Grâce au regroupement nocturne des bots, 68 à 90 % des nuits se terminent sans victime. Les loups perdent leur arme principale et se font même tuer en attaquant des groupes (un quart de leurs morts dans les grandes parties).
4. **Les loups ne gagnent que de deux façons** : dans les petites parties (6 à 8 joueurs, un tiers de victoires) en faisant exécuter des villageois par leur vote groupé dès le premier soir, et dans les parties moyennes (12 à 16) en tenant jusqu'à la limite de jours (11 à 17 %). Ils ne peuvent pas gagner « à la majorité » : il n'existe pas de règle de parité.
5. **Les rôles spéciaux pèsent peu.** La Voyante se déclare rarement (moins d'une fois par partie) et meurt souvent au Conseil, le Chasseur tire 0,2 à 0,5 fois par partie, le Doyen est presque jamais sauvé.

---

## 1. Pourquoi chaque camp gagne

### 1.1 La méthode

J'ai fait jouer **520 parties entre bots** avec les réglages actuels (100 parties à 6, 8, 12 et 16 joueurs, 60 à 24 et 30), puis **540 parties de variantes** à 8, 12 et 16 joueurs pour tester des leviers. Pour chaque partie, un script note chaque mort (cause, jour, phase, rôle du tueur), chaque Conseil (qui a voté qui), chaque vision de Voyante, chaque tir de Chasseur et chaque nuit (quota de la meute, victimes). Les scripts sont dans `/mnt/project-files/lune-rouge/analyse-victoires/`.

Limite importante : **ce sont des bots contre des bots**. Les bots Difficile ont une mémoire parfaite et des « atouts » que les humains n'ont pas. Les chiffres disent comment les bots jouent, pas comment des humains joueront.

### 1.2 Le tableau d'ensemble

| | 6 j. | 8 j. | 12 j. | 16 j. | 24 j. | 30 j. |
|---|---:|---:|---:|---:|---:|---:|
| Loups | 2 | 3 | 4 | 5 | 8 | 10 |
| Limite de jours | 6 | 7 | 8 | 9 | 12 | 14 |
| **Le village gagne** | **64 %** | **63 %** | **85 %** | **83 %** | **98 %** | **93 %** |
| Loups : tout le village tué | 33 % | 33 % | 4 % | 0 % | 0 % | 0 % |
| Loups : limite de jours atteinte | 3 % | 4 % | 11 % | 17 % | 2 % | 7 % |
| Jour de fin (victoire du village) | 4,0 | 4,6 | 6,1 | 7,2 | 8,5 | 9,1 |
| Durée estimée (victoire du village) | 25 min | 29 min | 38 min | 45 min | 52 min | 56 min |

La durée est calculée avec les temps actuels : 7 minutes pour le premier jour, puis 6 minutes par cycle (4 min de jour avec le Conseil, 2 min de nuit).

### 1.3 Comment meurent les loups

| Part des loups tués par… | 6 j. | 8 j. | 12 j. | 16 j. | 24 j. | 30 j. |
|---|---:|---:|---:|---:|---:|---:|
| le Conseil | 70 % | 56 % | 76 % | 70 % | 58 % | 55 % |
| un combat de nuit | 8 % | 12 % | 9 % | 14 % | 25 % | 25 % |
| un combat de jour | 22 % | 18 % | 11 % | 13 % | 14 % | 17 % |
| le Chasseur | 0 % | 14 % | 4 % | 3 % | 4 % | 3 % |
| Loups tués par partie | 1,4 | 2,3 | 3,7 | 4,7 | 8,0 | 9,9 |

Le **dernier loup** est tué par le Conseil dans 77 à 92 % des victoires du village, et par un combat de jour dans le reste.

Les combats de nuit pèsent un quart des morts de loups au-delà de 20 joueurs : un loup qui attaque un groupe regroupé et équipé perd souvent. Dans ces parties, le premier loup meurt dès la première nuit (jour 1,3 en moyenne) dans 100 % des parties.

### 1.4 Comment meurent les villageois

| Part des villageois morts… | 6 j. | 8 j. | 12 j. | 16 j. | 24 j. | 30 j. |
|---|---:|---:|---:|---:|---:|---:|
| exécutés à tort par le Conseil | 68 % | 65 % | 63 % | 41 % | 23 % | 18 % |
| tués la nuit par un loup | 30 % | 29 % | 29 % | 51 % | 73 % | 80 % |
| tués de jour (meurtre, bagarre) | 1 % | 3 % | 6 % | 7 % | 4 % | 2 % |
| Villageois morts par partie | 2,0 | 2,8 | 2,6 | 3,1 | 5,3 | 6,5 |

À 12 joueurs, le village ne perd que **2,6 villageois sur 8 en moyenne** sur toute la partie. Les loups, eux, perdent presque tout le monde.

### 1.5 La nuit ne tue presque plus

| | 6 j. | 8 j. | 12 j. | 16 j. | 24 j. | 30 j. |
|---|---:|---:|---:|---:|---:|---:|
| Victimes villageoises par nuit | 0,1 | 0,2 | 0,1 | 0,2 | 0,5 | 0,6 |
| Quota de la meute (moyenne) | 1,0 | 1,5 | 1,5 | 1,9 | 2,3 | 2,7 |
| Nuits sans aucune victime | 85 % | 87 % | 90 % | 84 % | 68 % | 68 % |
| Nuits où la meute atteint son quota | 15 % | 8 % | 3 % | 3 % | 4 % | 3 % |

C'est l'effet de l'étape 3 de l'IA (`core/ai/survive/`, réglage `survive.regroup`) : la nuit, les villageois bots se regroupent et se défendent. La meute a le droit de tuer environ un villageois pour deux loups par nuit, mais elle n'y arrive presque jamais.

Conséquence : la nuit, qui devrait être le moment fort des loups, ne fait plus avancer la partie. Les loups ne peuvent gagner qu'en manipulant le vote.

Un petit défaut de code accentue ça : dans `kill()` (`core/rules.ts`, ligne 792), un **loup** tué la nuit par des villageois compte dans `G.nightKills`. Il est donc compté comme une victime de la meute : si un loup meurt en attaquant, la meute peut croire avoir fait son quota et arrêter de chasser. Le même compteur gonfle aussi `G.stats.kills`.

### 1.6 Le Conseil décide de tout

Voici, jour après jour, la part des voix villageoises qui tombent sur un loup (à 12 joueurs, un vote au hasard tomberait sur un loup environ 36 % du temps) :

| Jour | 8 j. | 12 j. | 16 j. | 24 j. |
|---|---:|---:|---:|---:|
| Jour 1 | 47 % | 41 % | 41 % | 32 % |
| Jour 2 | 70 % | 70 % | 70 % | 66 % |
| Jour 3 | 87 % | **93 %** | 79 % | 85 % |
| Jour 4 | 87 % | 89 % | 87 % | 91 % |
| Jour 5 et après | 82 % | 86 % | 86 % | **94 %** |

Le jour 1, les bots votent presque au hasard (ou « Personne »). Dès le jour 3, ils savent. **Pourquoi ?**

1. **Les loups votent en bloc.** Dans 63 à 79 % des conseils, au moins deux loups votent pour la même personne. Au jour 1, ce bloc fait souvent exécuter un villageois (52 à 71 % des premiers conseils entre 6 et 12 joueurs).
2. **La mort révèle le camp, et souvent le rôle.** Le villageois exécuté est affiché comme villageois.
3. **Les bots Difficile rejugent les votes.** Dans `core/ai/mind.ts`, le niveau Difficile a `judge = 1` : quand un rôle se révèle, le bot reprend qui a voté contre ce joueur et qui l'a défendu. Ceux qui ont fait exécuter un innocent deviennent suspects. Il a aussi `cross = 1` (recoupement des lieux et des alibis), une mémoire sans oubli et une attention de 100 %.

Les variantes le confirment (12 joueurs, 60 parties chacune) :

| Variante (12 joueurs) | Village gagne | Voix villageoises sur un loup |
|---|---:|---:|
| Réglages actuels | **85 %** | 78 % |
| Mort qui révèle seulement le camp (`revealOnDeath = 1`) | 80 % | 75 % |
| **Mort qui ne révèle rien** (`revealOnDeath = 0`) | **43 %** | 52 % |
| Atouts A2 à A6 coupés | 78 % | 73 % |
| **Bots en Normal** (`botLevel = 1`) | **15 %** | 50 % |
| Bots en Facile (`botLevel = 0`) | 8 % | 48 % |
| Victoire des loups à la parité (code modifié en local) | 77 % | 74 % |

Ce tableau est la clé de toute l'analyse :
- **Le niveau des bots est le levier n°1.** Entre Normal et Difficile, le village passe de 15 % à 85 %. Le niveau Normal à 12 joueurs a une « adresse » de 0,15 seulement (`ai.json`, `levels`), contre 1 en Difficile.
- **La révélation à la mort est le levier n°2.** C'est elle qui nourrit le jugement des votes. Montrer seulement le camp ne change presque rien ; ne rien montrer divise les victoires du village par deux.
- **Les atouts de l'Oracle comptent peu** (7 points). Ce n'est pas la triche des bots qui fait gagner le village, c'est leur mémoire et leur jugement.

### 1.7 Les petites parties : le vote groupé du premier soir

À 6 et 8 joueurs, les loups gagnent une partie sur trois, presque toujours en éliminant tout le village, et vite (jour 4 en moyenne).

Le scénario typique : 3 loups sur 8 votent ensemble au premier Conseil. Les 5 villageois dispersent leurs voix. Un villageois est exécuté (71 % des premiers conseils à 8 joueurs). Si c'est la Voyante ou le Chasseur, le village perd son meilleur atout. Il reste alors 3 loups contre 4 villageois, et un deuxième vote groupé ou une nuit réussie suffit.

| À 8 joueurs, le premier Conseil… | exécute un loup | exécute un villageois | n'exécute personne |
|---|---:|---:|---:|
| Fréquence | 6 % | 71 % | 23 % |
| Le village gagne ensuite | 100 % | 58 % | 70 % |

À partir de 16 joueurs, le premier Conseil n'exécute presque jamais personne (87 à 97 % « Personne ») : les villageois votent « Personne » en masse et le bloc des loups ne suffit plus à faire une majorité.

### 1.8 Les rôles spéciaux

**La Voyante** a 2 à 7 visions par partie : 55 % justes, 30 % troubles, 15 % fausses. Elle ne se déclare publiquement que 0,2 à 0,6 fois par partie. Quand elle le fait, un loup est exécuté ce jour-là dans 67 à 84 % des cas (contre 23 à 57 % les autres jours). Mais elle meurt avant la fin dans 35 à 59 % des parties, souvent **exécutée par le Conseil** dans les petites parties (57 à 71 % de ses morts entre 6 et 12 joueurs).

Dans une partie racontée plus bas, une vision fausse de la Voyante fait exécuter la Guérisseuse avec 10 voix : la marge d'erreur de 10 % crée de vrais rebondissements.

**Le Chasseur** tire peu : 0,2 à 0,5 fois par partie. Quand il tire, il vise un loup 71 à 100 % du temps et le tue 55 à 83 % du temps. Dans les petites parties, il est surtout exécuté au Conseil (69 % de ses morts à 8 joueurs) et son tir peut toucher un allié (dans une partie racontée, il tue la Voyante).

**La Guérisseuse** soigne 4 à 6 fois par partie à partir de 12 joueurs. **Le Doyen** n'est sauvé que 0,3 à 0,4 fois par partie à 24 et 30 joueurs, et jamais dans les parties plus petites.

### 1.9 La limite de jours

La limite (loups + 4) ne décide que 2 à 17 % des parties. Quand elle tombe, il reste en moyenne 1 à 1,7 loup en vie face à 2 à 13 villageois : les loups « gagnent » sans avoir dominé, juste en survivant. C'est la seule voie de victoire des loups entre 12 et 16 joueurs.

### 1.10 La parité, testée en local

J'ai modifié **en local seulement** la règle de fin pour que les loups gagnent dès qu'ils sont aussi nombreux que les villageois (règle classique du loup-garou), puis relancé les parties :

| | 8 j. | 12 j. | 16 j. |
|---|---:|---:|---:|
| Village gagne sans parité (actuel) | 63 % | 85 % | 83 % |
| Village gagne avec parité | 38 % | 77 % | 80 % |
| Jour de fin d'une victoire des loups | 4,2 → 2,1 | 8,1 → 6,3 | 10,0 → 9,0 |

La parité aide surtout les petites parties et raccourcit les fins sans suspense.

### 1.11 Quatre parties racontées

**Partie A, 8 joueurs : les loups gagnent en deux jours.** Paule, Arnaud (loups) et Patrick (Loup Alpha) contre Nadège (Chasseur), Hervé (Voyante) et trois villageois.
- Jour 1 : les trois loups votent ensemble pour Nadège. Trois villageois les suivent : 4 voix, Nadège est exécutée. En mourant, le Chasseur tire… sur Hervé, la Voyante.
- Jour 2 : la nuit n'a tué personne, mais au Conseil les loups votent encore en bloc et font exécuter Solange (5 voix).
- Nuit 2 : il reste 3 loups contre 2 villageois, la meute les tue tous les deux. Les loups gagnent.

Ce qu'on retient : le vote groupé, plus un tir de Chasseur sur un allié, suffisent dans une petite partie.

**Partie B, 8 joueurs : le village gagne au jour 5 malgré deux erreurs.** Trois loups (dont un Loup Hurleur) contre la Voyante, le Chasseur et quatre villageois.
- Jours 2 et 3 : le bloc des loups fait exécuter deux villageois (Kévin, puis Joël).
- Jour 4 : le Chasseur tue Landry (loup) dans la journée ; au Conseil, les trois villageois restants votent tous contre Yannick, un loup. Il est exécuté.
- Jour 5 : Brice, le dernier loup, est exécuté. Le village gagne.

Ce qu'on retient : après deux innocents révélés, les bots savent qui a voté contre eux, et les loups ne s'en relèvent pas.

**Partie C, 12 joueurs : le village gagne au jour 7, sans aucune victime la nuit.** Quatre loups (dont le Loup Alpha Estelle).
- Jour 2 : le Loup Alpha tue Linda pendant la journée. Au Conseil, le Chasseur Fabrice est exécuté (4 voix) ; il emporte Inès, une louve.
- Jour 3 : Estelle (Loup Alpha) est exécutée.
- Jours 4 à 6 : aucune majorité, trois Conseils sans exécution. Le jour 6, la Voyante accuse Thierry, mais pas de majorité.
- Jour 7 : la Voyante tue Thierry dans la journée, et le Conseil exécute le dernier loup.

Ce qu'on retient : sept nuits, zéro victime nocturne. La partie entière s'est jouée de jour.

**Partie D, 16 joueurs : une vision fausse, des erreurs, puis une fin parfaite.** Cinq loups.
- Nuit 1 : les loups tuent Cédric, mais Aïcha (louve) meurt aussi dans le combat.
- Jour 2 : la Voyante Sandra annonce que Diane est une louve. Le village la suit à 10 voix : Diane était la Guérisseuse (vision fausse).
- Jour 3 : dans la journée, le Chasseur Mireille tue Sandra (la Voyante) et Chantal (Loup Masqué) au cours de bagarres. Le soir, la Sentinelle est exécutée à tort.
- Jour 4 : Mireille, le Chasseur, est exécutée et son dernier tir emporte un villageois.
- Jours 5 à 7 : trois Conseils, trois loups exécutés. Le village gagne avec 5 survivants sur 16.

Ce qu'on retient : le village perd plus de joueurs par ses propres erreurs (vote, bagarres, Chasseur) que par les loups, mais il ne perd personne la nuit après la première, et finit par tout trouver.

---

## 2. Conseils de rééquilibrage

Tu m'as dit que l'équilibrage des rôles, c'est ta tâche avec de vrais joueurs. Voici donc des **propositions**, sans rien appliquer. Je sépare ce qui touche les **règles** (valable pour tout le monde, humains compris) et ce qui touche **l'IA des bots** (qui ne change que la façon dont les bots jouent).

### 2.1 Côté règles

| # | Proposition | Effet attendu | Risque |
|---|---|---|---|
| R1 | **Victoire des loups à la parité** (loups ≥ villageois) | Village −25 points à 8 joueurs, −8 à 12. Fins plus courtes et plus tendues. C'est la règle classique, les joueurs la connaissent. | À 6–8 joueurs, peut devenir trop dur pour le village : à combiner avec R4. |
| R2 | **Revoir la révélation à la mort.** Garder « camp seulement » comme réglage par défaut, et proposer « rien » en mode expert. | « Rien » divise les victoires du village par deux face aux bots Difficile. Avec des humains, l'effet sera plus faible (ils rejugent moins bien), mais réel. | Moins d'information = parties plus confuses pour les débutants. |
| R3 | **Corriger le compteur de nuit** : ne compter dans `G.nightKills` que les villageois tués par un loup. | La meute ne s'arrête plus de chasser quand un des siens tombe. Petit gain pour les loups dans les grandes parties. | Aucun. C'est une correction. |
| R4 | **Adapter la part de loups à la taille** : un peu moins d'un tiers à 6–8 joueurs (2 loups à 8), un tiers au-delà. | Rend les petites parties moins dépendantes du premier vote. | Change le nombre de loups annoncé. |
| R5 | **Un premier Conseil sans exécution** à 6–8 joueurs (vote indicatif seulement), ou un seuil de majorité plus haut au jour 1. | Supprime le « coup du premier soir » des loups. | Un tour de moins pour le village aussi. |
| R6 | **Rendre la nuit utile aux loups** : quota fixe d'une victime au moins, ou bonus de force la nuit quand la meute attaque à deux. | La nuit redevient un moment de tension. | Peut faire basculer les grandes parties. À tester avec la parité. |
| R7 | **Limite de jours proportionnelle à la taille** plutôt qu'aux loups (par exemple 5 + n/4). | Limite plus lisible. Aujourd'hui elle ne pèse qu'entre 12 et 16 joueurs. | Faible. |
| R8 | **Protéger un peu la Voyante** : une vision « certaine » par partie, ou une annonce anonyme de ses visions (« la Voyante a vu un loup parmi A, B et C »). | Elle meurt exécutée dans 57 à 71 % de ses morts en petite partie. | Peut la rendre trop forte en grande partie. |

### 2.2 Côté IA des bots

| # | Proposition | Effet attendu |
|---|---|---|
| I1 | **Rendre le niveau Normal vraiment intermédiaire.** Aujourd'hui l'adresse du Normal varie bizarrement selon la taille (0,7 à 6 joueurs, 0 à 8, 0,15 à 12, 0,92 à 30, dans `ai.json`). Le village bot y gagne 15 % à 12 joueurs, contre 85 % en Difficile. Une adresse autour de 0,5 à toutes les tailles devrait donner un village autour de 50 %. | Un niveau « équilibré » à proposer par défaut aux humains. |
| I2 | **Faire voter les loups bots moins en bloc** quand ce n'est pas nécessaire : un loup sur deux vote pour un autre suspect, ou s'abstient, au moins jusqu'au jour 3. | Ce bloc est ce qui les trahit. Les loups bots deviendraient plus crédibles. |
| I3 | **Limiter le jugement après coup** (`judge`) dans le niveau Normal, et le garder en Difficile. | C'est le cœur de la « super-déduction » des bots. |
| I4 | **Moins de regroupement nocturne en Normal** (`survive.regroup`). | Redonne de la tension à la nuit sans changer les règles. |
| I5 | **Faire mieux jouer la Voyante bot** : se déclarer quand elle a une vision juste sur un loup, plutôt que rarement. Et éviter que le Chasseur bot tire sur la Voyante déclarée. | Les rôles bots sont plus lisibles pour les humains qui jouent avec eux. |
| I6 | **Désactiver les atouts A1 à A7 en Facile et en Normal.** | Ils pèsent peu (7 points), mais ce sont les seuls avantages « injustes » des bots face aux humains. |

### 2.3 Dans quel ordre je testerais

1. **R3** (la correction du compteur), parce que c'est un défaut et que ça ne coûte rien.
2. **I1** : régler le niveau Normal pour qu'il donne un village autour de 50 % entre bots. Ce sera ton niveau de référence pour tester avec des humains.
3. **R1** (parité), puis voir si les petites parties ont besoin de **R4** ou **R5**.
4. Faire jouer de vrais joueurs, regarder la table `games` du serveur (voir 3.2 L), et seulement ensuite toucher aux rôles.

## 3. Audit de game design : ce qui manque au jeu

Je me suis mis dans la peau d'un game designer qui découvre Lune Rouge : je lis le code du client (HUD, menus, écran de fin, sons), les règles et le serveur, et je compare avec ce que font les jeux de déduction sociale qui marchent (Loups-garous de Thiercelieux, Town of Salem, Among Us, Feign, Project Winter, Werewolf Online).

Le socle est déjà riche : un monde 3D, un cycle jour/nuit, de la récolte et de la fabrication, des combats, 17 rôles, des bots qui parlent et votent, un serveur qui fait autorité (le déplacement est vérifié par un « crédit de distance » dans `core/room.ts`), une reprise de connexion, un filtre de tchat, une limite de messages et un bouton de signalement. Ce qui manque est surtout **autour** de la partie : apprendre, comprendre ce qui s'est passé, avoir envie de revenir, et jouer avec d'autres.

Chaque point a un **impact** (sur le plaisir et la rétention) et un **effort** (pour toi, avec environ un an d'expérience) : ★ faible, ★★ moyen, ★★★ fort.

### 3.1 Le top 10, classé par rapport impact / effort

| # | Ce qui manque | Impact | Effort | Pourquoi c'est important |
|---|---|---|---|---|
| 1 | **Un écran de fin qui raconte la partie** | ★★★ | ★ | C'est le moment où le joueur comprend, rit et a envie de rejouer. Aujourd'hui `showEnd` (client/src/ui.ts) n'affiche que la liste des rôles et « Jour X · victimes · exécutions ». |
| 2 | **Un carnet d'enquête pour le joueur humain** | ★★★ | ★★ | Les bots ont des « atouts » (A1–A7 : qui est dans quelle zone, flair, intuition, vérif d'alibi, cri de mort). L'humain n'a rien d'équivalent à l'écran : il joue avec moins d'informations que les bots. |
| 3 | **Un mode « partie rapide »** | ★★★ | ★ | Une partie à 12 joueurs dure environ 40 minutes, et plus de 50 au-delà de 24 joueurs. Sur mobile, une session typique dure 10 à 20 minutes. |
| 4 | **Un conseil en deux temps (accusation puis défense)** | ★★★ | ★★ | 40 secondes pour discuter ET voter sur un téléphone, c'est trop court pour taper. Le cœur du loup-garou, c'est la plaidoirie de l'accusé. |
| 5 | **Une victoire des loups à la parité** | ★★★ | ★ | Sans elle, les loups ne gagnent qu'en tuant tout le monde ou par la limite de jours. La fin de partie « 2 loups contre 2 villageois » n'existe pas. Voir 1.10 et 2.1. |
| 6 | **Un tutoriel jouable** | ★★★ | ★★ | Le jeu mélange survie, artisanat, combat et déduction : c'est beaucoup pour un nouveau. Le panneau d'aide texte ne suffit pas. |
| 7 | **Occuper les morts** | ★★ | ★ | Un mort devient spectateur muet (`humanSay` exige d'être vivant). En multijoueur, un mort qui s'ennuie quitte et ne revient pas. |
| 8 | **Musique et ambiance sonore, menu de réglages** | ★★ | ★★ | `client/src/audio.ts` : uniquement des bruitages synthétisés et un bouton muet. Pas de musique, pas de volume, pas de sensibilité de caméra, pas de taille de texte. |
| 9 | **Rejoindre facilement des humains** | ★★★ | ★★★ | Les salons ne se rejoignent qu'avec un code (`server/lobbies.ts`). Pas de lien d'invitation, pas de liste de salons publics, pas de partie rapide en ligne. |
| 10 | **Une progression entre les parties** | ★★ | ★★★ | Pas de profil, pas de statistiques, pas de titres ni de cosmétiques. Rien ne pousse à rejouer demain. |

Si je ne devais en faire que trois : **1, 3 et 4**. Ils coûtent peu et changent beaucoup la sensation de jeu.

### 3.2 Le détail, par thème

#### A. Comprendre ce qui s'est passé (fin de partie)

Le serveur a déjà presque tout : `room.ts` envoie `over` avec les rôles, `G.stats` et, pour chaque joueur, `deathDay`, `deathCause` et `killerRole`. Le client n'en montre qu'une ligne.

Propositions :
- **Une frise jour par jour** : « Nuit 1 : Léa tuée par un loup. Jour 2 : le conseil exécute Marc (Chasseur), qui tire sur Paul (Loup). »
- **Le détail des votes** de chaque conseil : qui a voté qui. C'est le moment « ah, c'était toi ! » qui fait le sel du genre. Il faut garder les votes dans `G` (aujourd'hui ils sont résolus puis oubliés).
- **Des récompenses de fin** : « Meilleur menteur » (loup qui a reçu le moins de votes), « Fin limier » (villageois qui a le plus voté contre des loups), « Survivant », « Bourreau » (le plus de kills). Cela se calcule à partir des journaux existants.
- **Le bouton « Rejouer avec les mêmes »** existe : bien. Ajouter « Partager le résumé » (image ou texte) aiderait le bouche-à-oreille.

#### B. L'égalité d'information entre humains et bots

C'est le point le plus important pour l'équilibrage avec de vrais joueurs. Dans `core/ai/config/ai.json`, les atouts A1 à A7 sont tous activés : les bots savent qui est passé dans leur zone, sentent les loups, vérifient les alibis, entendent le cri de mort. Un humain doit tout retenir de tête en plein combat.

Propositions :
- **Un carnet** (bouton 📓 dans le HUD) qui note tout seul : qui j'ai croisé et où (comme A2), les morts et leur rôle révélé, les annonces (« Je suis la Voyante »), mes propres visions ou tirs, et qui a voté qui.
- Le plus utile : après chaque mort révélée, le carnet rappelle **qui avait voté contre la victime** et qui l'avait défendue. C'est exactement ce qui rend les bots Difficile si forts (voir 1.6), et un humain ne peut pas le retenir de tête.
- Le joueur peut y mettre une **étiquette de soupçon** sur chaque nom (vert, orange, rouge) qui s'affiche au-dessus des têtes et dans la liste du conseil.
- Les bots en mode Facile pourraient ne plus utiliser les atouts, et les bots en Difficile les garder : le niveau de difficulté aurait alors un sens clair pour le joueur.

#### C. Le rythme et la durée

Avec les réglages actuels : 7 minutes pour le premier jour, puis 6 minutes par cycle (4 min de jour avec le Conseil, 2 min de nuit). Entre bots, une partie gagnée par le village dure environ 38 minutes à 12 joueurs, 45 à 16 et plus de 50 au-delà de 24 joueurs ; une victoire des loups à la limite de jours dure environ 50 minutes à 12 joueurs.

Propositions :
- **Mode rapide** dans le menu : jour 2 min 30, nuit 1 min 30, limite = loups + 2. Cible : 15 à 20 minutes.
- **Accélérer quand il ne se passe rien** : si tout le monde (humains) a voté, clore le conseil ; si tous les loups ont fait leur quota, raccourcir la nuit (Among Us et Town of Salem le font).
- **Donner un but au jour** : aujourd'hui le jour sert à récolter et fabriquer. Des **tâches de village** qui donnent des indices (examiner des traces de griffes, interroger le marchand, lire le registre de la taverne) lieraient l'artisanat à l'enquête, comme les tâches d'Among Us.

#### D. Le conseil sur mobile

`councilLen` vaut 40 s. Entre bots, le premier Conseil se termine par « Personne » 9 fois sur 10 à partir de 16 joueurs, et par l'exécution d'un innocent une fois sur deux en dessous. Taper au clavier sur un téléphone pendant 40 s est difficile.

Propositions :
- **Deux temps** : nomination (20 s), puis l'accusé le plus nommé a 15 s pour se défendre seul, puis vote (20 s).
- **Phrases rapides contextuelles** : « J'accuse [nom] », « [nom] était avec moi », « Je vote [nom] », « Je ne sais pas ». Les puces actuelles (Salut, Des infos ?, Je suis villageois…) sont trop génériques.
- **Un testament** (Town of Salem) : quelques mots écrits pendant la partie, lus à la mort. C'est une super source de rebondissements et ça marche bien avec la révélation du rôle à la mort.

#### E. Apprendre à jouer

Aujourd'hui : un panneau d'aide texte et une carte de rôle à la révélation (`ROLE_TIP`).

Propositions :
- **Une première partie guidée** contre des bots, en solo : bouger, récolter, fabriquer une arme, voter au conseil, survivre à une nuit. Des flèches et des bulles qui s'enchaînent, et des bots scriptés pour que la première partie se passe bien.
- **Des conseils au bon moment** : « Tu es Chasseur : si tu meurs, tu tires », affiché à ta première mort possible ; « C'est la nuit : reste en groupe ».
- **Une encyclopédie des rôles** dans le menu, avec pour chacun son camp, son pouvoir et un exemple.

#### F. Les joueurs morts

Un mort voit la partie en spectateur, sans parler. En multijoueur, c'est l'instant où il ferme l'application.

Propositions :
- **Tchat des morts** (seuls les morts le lisent).
- **Un petit rôle de fantôme** : une fois par partie, déplacer un objet ou faire clignoter une lanterne près d'un joueur, sans parler. Ça garde le mort dans la partie sans casser l'équilibre.
- **Proposer de rejoindre une autre partie** tout de suite, avec retour au salon à la fin.

#### G. Ambiance, sons et réglages

- **Musique** : un thème calme le jour, une montée de tension à l'approche du conseil, un thème sombre la nuit. Des sons d'ambiance par biome (forêt, village, marais). Le hurlement d'un loup qui se transforme au loin est un très bon signal de jeu.
- **Un menu Réglages** : volume musique et effets, sensibilité de la caméra, qualité graphique (le rendu adaptatif existe déjà dans `render.ts`), taille du texte, mode daltonien (les couleurs de camp et de PV), disposition pour gaucher.
- **Retour haptique** (vibration) quand on prend un coup ou qu'on est voté : très efficace sur mobile, et simple avec Capacitor.

#### H. Jouer avec d'autres humains

- **Lien d'invitation** : un bouton « Inviter » qui ouvre le partage du téléphone (Web Share API ou Capacitor Share) avec un lien qui ouvre directement le salon.
- **Salons publics** : une liste des salons ouverts, ou un bouton « Partie en ligne rapide » qui place dans un salon et complète avec des bots.
- **Amis récents** : retrouver les gens avec qui on vient de jouer.
- **Emotes** : faire signe, montrer du doigt, applaudir. C'est la communication la plus rapide sur mobile.

#### I. Progression et envie de revenir

- **Profil local puis compte** : parties jouées, victoires par camp et par rôle, meilleure série.
- **Titres et cosmétiques** gagnés en jouant : couleur de pelage du loup, lanterne, cape, effets de mort. Aucun avantage en jeu.
- **Défis du jour** : « Gagne en tant que Voyante », « Survis 3 nuits ».
- **Événement « Lune rouge »** : une nuit spéciale qui revient de temps en temps (loups plus forts mais visibles de loin, par exemple). Le nom du jeu s'y prête parfaitement.

#### J. Variété du contenu

- **Modes** : Classique, Chaos (rôles tirés au hasard, sans annonce), Sans Voyante, Un seul loup très fort, Équipe de trois loups contre un village sans pouvoir.
- **Événements de jour** tirés au hasard : orage (vision réduite), marché (objets rares), procession (tout le monde au village).
- **Rôles neutres** (ni village ni loups), qui gagnent seuls : le Fou qui veut être exécuté, l'Ermite qui veut survivre. Ils cassent les calculs et créent des surprises. À voir avec ton catalogue de rôles.

#### K. Triche et comportement

Déjà en place : déplacement vérifié par le serveur, rôle des autres jamais envoyé au client, limite de 4 messages d'affilée, filtre de mots, signalement, bot qui reprend un joueur parti.

Ce qui reste :
- **Les sanctions** : sans compte, un bannissement ne tient pas (un nouveau jeton se crée tout seul). Un identifiant d'appareil ou un compte minimal sera nécessaire si le jeu devient public.
- **La triche par vocal externe** (Discord entre loups ou avec les morts) : impossible à empêcher, mais on la limite en gardant secret le rôle des morts pour les spectateurs vivants, et en ne montrant pas les rôles aux morts avant la fin (à vérifier dans le mode spectateur).
- **Les départs volontaires** (rage quit) : compter les abandons dans le profil et les afficher discrètement.

#### L. Mesurer les vraies parties

Le serveur enregistre déjà chaque partie dans SQLite (`server/store.ts`, table `games` avec vainqueur, jours, durée et données). C'est exactement ce qu'il te faut pour équilibrer avec de vrais humains.

Propositions :
- Ajouter à ces données : le nombre d'humains par camp, le rôle de chaque humain, la cause de chaque mort, les départs en cours de partie.
- Une page dans l'admin (`server/admin-page.ts`) qui montre le taux de victoire du village par taille de partie, la durée moyenne et les abandons. Tu pourrais ainsi comparer avec les simulations ci-dessus.

#### M. Monétisation (si un jour tu publies)

Le modèle qui marche pour ce genre de jeu : gratuit, cosmétiques uniquement, éventuellement un passe saisonnier léger. Pas d'avantage payant, sinon la déduction sociale perd tout son sens. Une publicité récompensée (regarder une pub pour un cosmétique) reste acceptable si elle n'interrompt jamais une partie.

---

## Annexe : méthode et limites

- Scripts : `victoires.ts` (fait jouer les parties sans navigateur, avec les mêmes graines que `tools/sim.ts`, et enregistre chaque mort, vote, vision, tir et nuit), `agg.mjs` (tableaux par taille), `j2.mjs` (précision des votes jour par jour). Ils sont copiés avec leurs résultats bruts dans `/mnt/project-files/lune-rouge/analyse-victoires/`. Ils ne sont pas dans le dépôt.
- Le test de la parité a été fait sur une **copie locale** du code (une ligne changée dans `checkOver`). `main` n'a pas été modifié.
- Les variantes ont 60 parties chacune : un écart de moins de 8 à 10 points entre deux variantes peut venir du hasard.
- Les annonces de fausse Voyante faites par les loups passent par le dialogue des bots et ne sont pas comptées dans ces tableaux.
- Tout ceci décrit des bots entre eux. Avec des humains, le jugement des votes sera moins parfait, les atouts des bots joueront contre les humains, et les loups humains voteront sans doute moins en bloc. Les vraies parties (table `games` du serveur) seront la référence.

## 4. Le ressenti en jeu : mouvements, combat, caméra, rendu

Cette partie vient d'une lecture du code du client (`client/src/play.ts`, `models.ts`, `render.ts`, `fx.ts`, `ui.ts`) et des règles de combat (`core/rules.ts`, `core/room.ts`, `core/zonesim.ts`). Je n'ai pas pu jouer sur un écran : chaque point s'appuie sur une valeur du code, que je cite, et le ressenti réel reste à confirmer sur ton téléphone.

### 4.1 Le verdict en une phrase

Les animations des stickmen sont plus soignées qu'on ne le croit (préparation du coup, écharpe qui flotte, clignement des yeux, roulade), mais le jeu se *ressent* comme un prototype pour trois raisons : le combat contre les bots est illisible, le personnage n'a aucun poids, et la caméra fatigue le pouce sur mobile.

### 4.2 Le combat : le plus gros problème

**Deux systèmes de combat cohabitent, et ils ne se ressemblent pas.**

- **Toi** : des coups séparés. Poing 3 dégâts, épée 6 puis 9…, un coup toutes les 0,6 s (0,7 s en loup), portée 2,5 m + 0,9 de tolérance, arc d'environ ±63°, jusqu'à 3 cibles (`zonesim.ts`, `playerHit`). Les dégâts tombent 0,12 s après l'appui (`room.ts`, `hitAt`), pile au moment où le bras finit sa préparation (25 % de 0,45 s = 0,11 s dans `models.ts`). Ça, c'est bien fait.
- **Les bots** : un flux de dégâts continu. Dans `fightsTick` (`rules.ts`), dès qu'un bot est à moins de 2,8 m de sa cible, il retire `dps × dt` points à chaque pas de simulation (jusqu'à 20 fois par seconde, `host.ts` découpe en pas de 0,05 s). Les défenseurs font pareil.

Ce que ça donne à l'écran quand un bot t'attaque :

1. **Un tremblement permanent.** Chaque petit dégât envoie un événement « hurt » : flash rouge, secousse de caméra d'au moins 0,18, son de blessure (limité à un tous les 0,12 s). Au lieu de « bam… bam… bam », tu as un bourdonnement continu (`play.ts`, `onEvent`, cas `hurt`).
2. **Aucun coup à lire, donc aucune esquive possible.** Il n'y a pas de coup qui arrive : la roulade donne 0,4 s d'invulnérabilité (`room.ts`), qui ne fait qu'enlever une petite tranche du flux. Ta compétence ne sert presque à rien contre un bot.
3. **Une fausse animation.** Le bot qui se bat agite le bras en boucle avec `(sin(temps × 9) + 1) / 2` (`updateEnts`), sans lien avec les dégâts. Ça ressemble à un moulin à vent.
4. **Aucun chiffre de dégâts.** Les chiffres ne s'affichent qu'à partir de 1 point par événement ; un flux de 0,2 point n'en montre jamais. Tu perds tes PV sans voir pourquoi.

Ironie : **les animaux se battent mieux que les bots.** Ils s'accroupissent (écrasement à 0,78), affichent un « ! », bondissent sur un arc de 0,9 m, puis frappent un coup net (`updateAnimals`, `zonesim.ts`). C'est exactement le modèle à donner aux bots.

**Ma proposition (C1)** : les bots frappent comme toi, par coups séparés au même rythme (0,6 s, 0,7 s en loup) et avec les mêmes dégâts par coup. Le nombre de dégâts par seconde reste identique : ce n'est pas un changement d'équilibrage, mais je le vérifierais quand même par simulation. Chaque coup aurait une préparation visible d'environ 0,3 s (bras levé, petit éclair, son), ce qui rend l'esquive utile.

Autres manques :

- **Pas de recul ni d'étourdissement.** Un coup ne pousse pas, ne fait pas vaciller. Avec 30 PV et un poing à 3, il faut 10 coups, soit 6 s plantés face à face. Un recul de 0,6 à 1 m sur la victime suffirait à donner du poids.
- **L'arrêt sur image (hit-stop) est presque invisible.** 0,06 s, seulement sur tes propres coups, et il ralentit les autres modèles mais pas le tien ni la caméra (`P.update`, `vdt`). Il faut 0,05 à 0,08 s sur l'attaquant *et* la victime, et aussi quand c'est toi qui encaisses un gros coup.
- **La visée assistée fait pivoter le corps d'un coup** vers la cible la plus proche à moins de 3,5 m (`aimAssist`, `me.yaw = atan2(...)`). On voit le perso se téléporter d'angle. Une rotation rapide sur 0,08 s ferait le même travail sans saut visible.
- **Le loup n'a pas de geste à lui.** Même bouton, même coup que l'humain, juste plus lent. Un bond d'attaque (comme les animaux) rendrait la forme de loup marquante.
- **Le résultat d'un coup dans le vide est ignoré** : l'hôte renvoie `hitres` (nombre de cibles touchées) et le client fait `return`. On pourrait jouer un « fouet » dans le vide et un « choc » au contact.

### 4.3 Les déplacements : un personnage sans poids

- **Vitesse instantanée.** Marche 4,3 m/s, sprint × 1,55 = 6,7 m/s (`play.ts`, `BASE_SPEED`, `SPRINT`), atteints dès la première image et perdus dès qu'on lâche. Pas d'accélération, pas de freinage : on glisse comme un pion. Une accélération d'environ 30 m/s² (pleine vitesse en 0,15 s) et un freinage de 40 m/s² changent beaucoup la sensation sans gêner le contrôle.
- **Pas d'inclinaison.** Le corps pivote à la vitesse `dt × 14` vers la direction voulue, droit comme un piquet. Pencher le buste dans les virages et à l'accélération est un détail peu coûteux qui donne de la vie.
- **Pas de saut.** Le relief bloque net toute pente supérieure à 1,3 (environ 52°) dans `tryPlace` : le perso s'arrête d'un coup devant une petite marche au lieu de glisser le long. Un petit saut (0,6 m, 0,45 s) ou un simple glissement le long de la pente réglerait la sensation de « coller ».
- **Glissement contre les obstacles maladroit.** `moveSlide` essaie le pas entier, puis seulement l'axe X, puis seulement l'axe Z. En diagonale contre un arbre ou une hutte, on avance par à-coups. Projeter le mouvement le long de l'obstacle est plus propre.
- **Sprint involontaire sur mobile.** Pousser le joystick au-delà de 93 % de sa course déclenche le sprint (`l > 0.93 && touch`). Le sprint coûte 20 d'endurance par seconde sur 100, donc 5 s, puis tu es essoufflé jusqu'à 20 %. Résultat : on vide son endurance sans le vouloir, et on ne peut plus esquiver (la roulade demande 22). Il faut un bouton de sprint, ou un sprint seulement après 0,4 s au bord.
- **Joystick sans zone morte** (rayon 46 px, `ui.ts`). Un pouce posé qui tremble fait marcher lentement. Une zone morte de 12 % suffit.
- **Arrivée dans une zone** : 2,5 s de clignotement à 10 Hz. Ça fait « jeu des années 2000 » ; un fondu ou un halo serait plus propre.

### 4.4 La caméra : le pouce droit travaille trop

- **Aucun recentrage automatique.** La caméra ne tourne que si tu la tires (`P.look`). Sur mobile, le pouce gauche court et le pouce droit doit sans cesse réorienter la vue. Quand tu cours vers la caméra, tu ne vois pas où tu vas. La plupart des jeux mobiles à la 3e personne ramènent doucement la caméra derrière le joueur quand il bouge et qu'on ne touche pas la vue depuis 1 s.
- **Pas d'avance dans la direction de course.** La caméra vise le joueur pile. Décaler la visée de 1 à 2 m vers l'avant quand on court aide à voir venir.
- **Collisions partielles.** La caméra évite les huttes et la forge, et reste 0,8 m au-dessus du sol, mais elle traverse les arbres et les rochers. En forêt, des troncs passent devant l'écran.
- **Les secousses sont du bruit pur.** `FX.shake` tire un nombre au hasard à chaque image (`fx.ts`), sans direction. Ça vibre plus que ça ne frappe. Une petite poussée dans le sens du coup, puis un retour amorti, se ressent bien mieux.
- **Bons points** : zoom de 3,5 à 16 m, angle vertical borné, champ de vision qui s'élargit en sprint (62 → 68), placement de la caméra à l'arrivée pour éviter les obstacles (`arriveFx`). Seul défaut : le lissage du champ de vision dépend du nombre d'images par seconde (`camera.fov += … × 0.12` par image).

### 4.5 Les animations des stickmen

Points forts : squelette procédural avec genoux et coudes, foulée de course différente de la marche, préparation du coup puis frappe puis retour, écharpe à deux segments, respiration, clignement, roulade complète, « pop » de transformation en loup, coups de hache calés sur les copeaux.

À revoir :

- **Tout a la même mollesse.** Chaque articulation rejoint sa pose avec le même amortissement (`k = dt × 24`). Un coup devrait claquer : une frappe plus rapide, puis 40 ms figées au contact, puis un retour plus lent.
- **La mort est escamotée.** Un nuage de 22 particules et le corps disparaît (`onEvent`, `death`). Une pose de mort existe dans le code (`s.dead`) mais n'est jamais utilisée. Dans un jeu de loup-garou, la mort est LE moment fort : une chute d'une seconde, un éclair rouge, un son grave, puis la tombe.
- **Les autres joueurs avancent en accordéon.** Le client reçoit 10 positions par seconde (`room.ts`, `snapT = 0.1`) et rapproche chaque bot de 67 % de l'écart dans les 100 premières millisecondes, puis ralentit (`glide`, `k = dt × 11`). Leur vitesse fait des dents de scie, et leurs pas aussi. La méthode standard consiste à afficher les autres avec 100 ms de retard et à interpoler en ligne droite entre deux positions reçues.
- **Coup reçu toujours identique** : le buste recule de la même façon d'où que vienne le coup.

### 4.6 Le rendu et la direction artistique

- **Lisible et léger, mais générique.** Low-poly à facettes, une lumière d'ambiance et un soleil, ombres simples sous les pieds, brouillard, nuages, oiseaux (`render.ts`). C'est cohérent et ça tourne bien sur téléphone, mais ça ressemble à beaucoup de jeux low-poly.
- **La lune rouge n'est pas mise en valeur.** C'est le nom du jeu, mais la nuit est bleu nuit (`0x070d22`) et la lune est un disque de taille moyenne. Je teinterais la nuit vers le rouge et le violet à mesure que la lune monte, avec un liseré rouge sur les personnages. Ce serait l'identité visuelle du jeu.
- **La nuit risque d'être trop noire sur un téléphone.** Visibilité entre 3 et 26 m plus le bonus de vision, torche de 15 m. C'est voulu pour la peur, mais en extérieur on ne verra rien. Un réglage de luminosité dans ⚙️ et des silhouettes un peu éclairées garderaient la peur sans frustration.
- **Les membres des stickmen disparaissent de loin.** Les bras font 4,6 cm de rayon ; quand le téléphone baisse la résolution (jusqu'à 0,7, sans anticrénelage au-delà d'un ratio de 1,8), ils scintillent puis disparaissent, et il ne reste que des tuniques qui flottent. Des membres plus épais de loin, ou un contour, régleraient ça.
- **L'interface repose sur des émojis.** Pratique pour un prototype, mais sans identité (police, cadres, icônes). C'est à faire une fois le reste stabilisé.

### 4.7 Les petits détails qui coûtent peu

- **Vibration du téléphone** (Capacitor Haptics, ou `navigator.vibrate`) quand tu touches et quand tu es touché : rien n'existe aujourd'hui. Sur mobile, c'est le meilleur rapport effet / effort.
- **Son « coup dans le vide » et « coup touché » différents**, grâce à `hitres`.
- **Retour d'endurance vide** : un souffle et une couleur sur la barre au moment où on devient essoufflé.
- **Mort et transformation** : un ralenti de 0,3 s pour les morts proches de toi.

## 5. La suite, classée par impact et effort

Impact : ce que le joueur sentira. Effort : S = moins d'une demi-journée, M = un à deux jours, L = plusieurs jours. Rien n'est codé.

| # | Chantier | Impact | Effort | Remarque |
|---|---|---|---|---|
| 1 | **C1 : coups séparés pour les bots**, avec préparation visible, fin du tremblement continu | Très fort | M | Même DPS ; je vérifie par simulation que l'équilibrage ne bouge pas |
| 2 | **Recul + hit-stop sur les deux + secousse directionnelle + vibration** | Fort | S | Purement ressenti |
| 3 | **Caméra qui se recentre derrière toi** + avance dans la direction + collision avec les arbres | Fort | S–M | Réglable dans ⚙️ (on / off) |
| 4 | **Accélération, freinage, inclinaison, glissement le long des obstacles** | Fort | S | Côté client ; l'hôte borne déjà la vitesse |
| 5 | **Sprint volontaire sur mobile + zone morte du joystick** | Moyen | S | Évite de vider l'endurance |
| 6 | **Mort mise en scène** (chute, éclair rouge, son, ralenti proche) | Fort | S–M | Utilise la pose de mort déjà écrite |
| 7 | **Interpolation des autres joueurs à 100 ms** | Moyen | S | Fini l'accordéon |
| 8 | **Corriger le bogue du loup tué la nuit** compté dans les meurtres (`kill()` de `rules.ts`) | Faible mais faux | S | Correction de statistique uniquement |
| 9 | **Nuit rouge : identité visuelle de la lune** + réglage de luminosité | Moyen | M | |
| 10 | **Mini-guide de quête contextuel** (déjà noté) | Fort pour les nouveaux | M | Après le combat, pour guider vers un jeu qui se ressent bien |
| 11 | **Petit saut** | Moyen | M | Touche aussi l'hôte (validation des positions) |
| 12 | **Attaque bondissante du loup** | Moyen | M | Un geste à lui ; à surveiller côté équilibrage |
| 13 | **Salons publics** (déjà noté) | Fort si tu as des joueurs | L | Utile quand il y aura du monde |
| 14 | **Progression entre les parties** (déjà noté) | Moyen à long terme | L | Après tests avec de vrais joueurs |
| 15 | **Habillage de l'interface** (police, cadres, icônes) | Moyen | L | En dernier |

**L'ordre que je propose** : un lot « combat » (1, 2), un lot « contrôles et caméra » (3, 4, 5, 7), un lot « mise en scène » (6, 9) avec la correction 8 au passage, puis le mini-guide (10). Les chantiers 11 à 15 viennent ensuite, selon ce que donnent tes parties avec de vrais joueurs.
