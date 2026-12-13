# Lune Rouge — conception des rôles (catalogue et rééquilibrage)

Version 3.1 du 13 décembre 2026 : **implémentée sur `main`**. La v2.0 (retours de Stéphane sur la v1.0) a été validée avec quelques changements, listés au §0 bis. Les chiffres vivent dans `core/config/roles.json` et `core/config/effects.json` ; le code des pouvoirs est dans `core/powers.ts`.

Objectif : des rôles dans les deux camps, intéressants à jouer mais jamais surpuissants, construits surtout sur les effets, avec des chiffres réglables dans les JSON. L'équilibrage final se fera entre humains ; les bots ont un comportement minimal et sûr pour chaque rôle.

---

## 0. Décisions de la v2 (ce qui a changé depuis la v1.0)

1. **Un niveau d'effet = 10 % de la statistique concernée, partout.** Plus de pas à 8 %, 15 % ou 20 %.
2. **Loups ≈ un tiers des joueurs** (`wolfRatio` 0,33 : 3 loups à 8 joueurs, 4 à 12).
3. **Loups la nuit** : Force II, Vitesse II, Endurance III, Résistance III. **Au jour, s'ils restent en loup** : les versions négatives au même niveau (Faiblesse II, Lenteur II, Fatigue III, Vulnérabilité III).
4. **Pas d'effet Vision** (retiré). Les effets que le jeu n'utilise pas sont mis en **code mort** (§1.3).
5. **Plus de contreparties sur les rôles pour le moment**, sauf celles que Stéphane garde explicitement (Doyen, Herboriste, Mineur, Loup Alpha, Loup Masqué). Les **interactions** entre rôles, elles, restent.
6. Chasseur, Voyante, Guérisseuse, Crieur, Loup Devin, Loup Alpha, Loup Hurleur, Louve furtive, Loup Traqueur : nouvelles règles (§3).
7. Retirés pour l'instant : **Forgeron, Éclaireuse, Père des loups**.
8. Nouvelle mécanique commune : la **rencontre** (§2.3), qui conditionne la Voyante, le Loup Devin et le Crieur.

## 0 bis. Ce qui est implémenté (v3)

1. **Régénération = 5 % des PV max par seconde et par niveau** (choix de Stéphane). C'est fort : la Régénération I de la Guérisseuse (60 s) rend environ 3 fois les PV max, une Tisane (30 s) 1,5 fois. Réglage : `regeneration.step` dans `effects.json` (0,05).
2. **Doyen** : au lieu de Résistance X, un effet dédié **Immunité** (`immunite`, ✳️) qui annule tous les dégâts pendant 5 s. Au même instant, **Régénération IV et Vitesse II pendant 8 s** (Vitesse II est mon choix par défaut, réglable avec `speedLvl` dans `roles.json`). Régénération IV pendant 8 s rend à peu près tous ses PV.
3. **Voyante 60 / 30 / 10** (v3.1, au lieu de 50 / 40 / 10), **Loup Devin 70 / 30 sans nouvel essai, Chasseur 60 / 30 / 10** : les chiffres de Stéphane.
4. Des quatre rôles proposés au §7.2, seule l'**Apprentie voyante** 🕯️ est ajoutée.
5. **Rencontre** : 5 s cumulées à moins de 50 m dans la zone regardée, ou simplement la même zone ailleurs. Le temps passé au Conseil ne compte pas (tout le monde y est réuni).
6. **Simplet** : épargné une seule fois.
7. **Proie de la meute** : désignée en écrivant son nom dans le canal meute (pas de bouton dédié pour l'instant).
8. **Potions** : elles se boivent et se retrouvent dans les tombes, mais ne se donnent pas (le jeu n'a pas d'action « donner »). L'Herboriste bot ne fabrique pas de vraies potions : il se soigne directement (Régénération I, 30 s, 2 fois par jour au plus).
9. **Nouveaux réglages au salon** : composition auto ou libre (chaque rôle coché ou non), et révélation du rôle à la mort (rien, le camp, ou le rôle).
10. **Interface** : un bouton ✨ (touche G) pour le pouvoir de son rôle, un bouton « 🧪 Boire » pour les potions, une catégorie « Potions » dans l'artisanat de l'Herboriste.
11. **Simulation de la v3.0** (60 parties par taille, bots seuls) : aucune partie bloquée de 6 à 24 joueurs. Avec un tiers de loups et les nouveaux rôles, les loups gagnent bien plus souvent (village 65 % à 6 joueurs, 10 à 15 % entre 8 et 24). L'équilibrage reste à faire entre humains ; le premier levier est `wolfRatio`.

### v3.1 (13 décembre 2026, soir) : pourquoi le village perdait, et les réglages choisis

Analyse sur 60 parties par taille entre bots (scripts dans `analyse-village/`) :
1. **Niveau Normal des bots** : réglé avant les rôles, pour un jeu à moins de loups et à Voyante infaillible ; ses villageois étaient trop distraits. En Difficile, le village gagnait 58 à 80 %.
2. **Vote en bloc des loups** : ils votent ensemble dans 87 à 93 % des Conseils, les villageois dispersent leurs voix ; seulement 8 à 13 % d'exécutions justes.
3. **Voyante** moins fiable, **limite de 7 jours** (75 à 88 % des victoires des loups à 16–24 joueurs), puis le tiers de loups et leurs effets de nuit. Régénération et rôles spéciaux des loups : sans effet mesurable.

Choix de Stéphane :
- **Bots en Difficile par défaut** (`botLevel` 2 dans `balance.json`, puce « Difficile » cochée au salon, en solo comme en multijoueur) ; Facile et Normal restent au choix.
- **Limite de jours automatique = nombre de loups + 4** (`cycleLimit` 0 = automatique, `autoDays` 4 ; l'hôte peut toujours fixer un nombre).
- **Voyante 60 / 30 / 10**.
- `wolfRatio` inchangé (0,33).

Résultat en simulation (60 parties par taille, 30 à 30 joueurs) : le village gagne **72 % à 6 joueurs, 62 % à 8, 80 % à 12, 83 % à 16, 98 % à 24, 93 % à 30**, avec 45 à 82 % d'exécutions justes. Aucune partie bloquée. Les bots villageois en Difficile sont maintenant trop forts dans les grandes parties ; à suivre avec de vrais joueurs.

---

## 1. Effets

### 1.1 La règle des 10 %

| Effet (positif / négatif) | Statistique | Par niveau | Utilisé par |
|---|---|---|---|
| Force / Faiblesse | dégâts infligés | ±10 % | loups, Loup Alpha, Loup Masqué, Mineur, Doyen (pénalité), potion |
| Vitesse / Lenteur | vitesse de déplacement | ±10 % | loups, Loup Traqueur, Loup Hurleur, Doyen, potion |
| Endurance / Fatigue | endurance max | ±10 % | loups |
| Résistance / Vulnérabilité | dégâts subis | −10 % / +10 % | loups, Guérisseuse, Doyen, Loup Alpha, Loup Hurleur, potion |
| Vitalité / Fragilité | PV max | ±10 % | Herboriste (Fragilité I), potion |
| Chance / Malchance | chance (coffres, butin) | ±10 points | Mineur, Doyen (pénalité) |
| Régénération | soin dans le temps | **+5 % des PV max par seconde** (v3) | Guérisseuse, Doyen, potions |
| Immunité | dégâts subis | annule tout | Doyen (5 s) |

Pour la Régénération, « 10 % de la statistique » ne veut rien dire au sens strict (c'est un soin, pas un pourcentage d'une valeur de base) : la v2 proposait 1 % des PV max par seconde ; **la v3 retient 5 % par seconde et par niveau** (Stéphane). Un joueur à 30 PV récupère donc 1,5 PV/s avec Régénération I.

### 1.2 Niveau X et immunité

**v3 : remplacé par l'effet Immunité (§0 bis), `maxLevel` reste à X pour l'affichage.** La v2 prévoyait : le Doyen reçoit **Résistance X** (−100 % de dégâts subis, donc immunité) pendant 5 s. Il faut pour cela :
- monter `maxLevel` à 10 dans `effects.json` (les rôles restent bornés à III de façon permanente, voir §2.1) ;
- passer le plafond `caps.taken` de [0,3 ; 2] à [0 ; 2].

### 1.3 Code mort (gardé pour plus tard, ignoré par le jeu)

Ces effets existent dans `effects.json` depuis la v2.0.0 mais aucun rôle ni objet ne les utilise après cette refonte : **Vision, Cécité, Second souffle, Essoufflement, Flétrissement**. Ils passent dans une section `unused` du fichier, que le moteur ne charge pas. On les réactive en les remettant dans `defs`.

La viande cuite garde son soin actuel (`regenT`, +1,8 PV/s pendant 14 s), qui n'est pas un effet : on n'y touche pas.

### 1.4 Les loups

| Moment | Effets | Puissance de combat (par rapport à un humain équipé pareil) |
|---|---|---|
| Nuit, transformé | Force II, Vitesse II, Endurance III, Résistance III | ≈ 1,7 × (1,2 de dégâts ÷ 0,7 de dégâts subis) |
| Jour, encore transformé | Faiblesse II, Lenteur II, Fatigue III, Vulnérabilité III | ≈ 0,6 × : il doit fuir et redevenir humain |
| Humain | rien | 1 × |

Comparé à aujourd'hui (Force II, Vitesse III, Endurance V, Résistance V, soit ≈ 2 ×), le loup reste nettement plus fort la nuit, mais un groupe de 3 villageois armés peut le repousser.

---

## 2. Principes

### 2.1 Bornes
- Un rôle donne au plus **niveau III de façon permanente** et des niveaux plus hauts seulement pour quelques secondes (Doyen : X pendant 5 s).
- Les plafonds de `effects.json` (`caps`) restent la dernière barrière.
- Chaque rôle d'information a un contre dans l'autre camp (Voyante ↔ Loup Masqué, Sentinelle ↔ Louve furtive, Guérisseuse ↔ Loup Hurleur, Loup Devin ↔ fausses déclarations).

### 2.2 Quotas et choix de l'hôte
- Rôles spéciaux uniques (un par partie).
- Village : au plus 40 % de rôles spéciaux. Loups : au plus la moitié de rôles spéciaux, et au moins un Loup-garou simple dès 2 loups.
- Au salon : **Composition auto** (table du §5) ou **Composition libre** (l'hôte coche les rôles, le moteur applique les plafonds et complète).
- La liste des rôles **présents** est affichée (pas qui les a). Le rôle de chaque mort reste révélé, avec une option d'hôte `revealOnDeath` (rôle, camp ou rien).

### 2.3 La rencontre (nouvelle mécanique commune)
Deux joueurs se sont **rencontrés** quand ils sont restés **à moins de 50 m l'un de l'autre pendant au moins 5 secondes cumulées**.
- « Pendant le jour même » (Voyante, Loup Devin) : depuis la dernière aube, Conseil compris.
- « Peu importe le jour » (Crieur) : depuis le début de la partie.
- Dans une zone que personne de vivant ne regarde (zones sans simulation fine, où les bots n'ont pas de position exacte), **être dans la même zone** compte comme être à moins de 50 m.
- Calcul : une fois par seconde, par zone, pour chaque paire de joueurs vivants. Coût négligeable (au pire 30 joueurs, 435 paires par seconde).
- Dans l'interface, la liste des cibles possibles d'un pouvoir ne montre que les joueurs rencontrés.

---

## 3. Catalogue

Difficulté : **F** facile (fiche + effets + crochet), **M** moyenne (nouvelle action ou nouvelle mécanique), **D** difficile.

### 3.1 Camp du village

#### Villageois 🧑‍🌾
Pas de pouvoir. Bot : comportement actuel.

#### Voyante 🔮
- **Capacité** : chaque nuit, choisit un joueur **rencontré pendant le jour même**. Résultat tiré au sort :
  - **60 %** (v3.1) : elle apprend son **camp apparent** (le Loup Masqué paraît villageois) ;
  - **30 %** (v3.1) : la vision **échoue** (« Ta vision reste trouble cette nuit ») ;
  - **10 %** : **fausse vision** : elle reçoit le camp inverse, présenté comme une vision normale.
- **Interactions** : Loup Masqué ; la Guérisseuse peut la protéger ; le Loup Devin peut la trouver ; une fausse vision démentie par la révélation à la mort peut la faire passer pour une menteuse.
- **Difficulté** : M (rencontres + tirage).
- **Bot** : vise, parmi les joueurs rencontrés, celui sur qui elle a le plus de doute ; les croyances des bots traitent une vision comme un indice fort, plus comme une certitude (§6.3).

#### Chasseur 🏹
- **Capacité** : à sa mort, quelle qu'en soit la cause, il choisit **n'importe quel joueur vivant**. Son dernier tir :
  - **60 %** : tue la cible ;
  - **30 %** : inflige entre **50 et 99 % des PV max** de la cible (tirage uniforme) ;
  - **10 %** : rate.
  Le résultat est annoncé à tous.
- **Interactions** : la Guérisseuse peut sauver une cible blessée ; le tir n'active pas la seconde vie du Doyen, qui ne marche que la nuit contre une attaque.
- **Difficulté** : F.
- **Bot** : tire sur le joueur qu'il soupçonne le plus (comportement actuel).

#### Guérisseuse 🌿
- **Capacité** : **une fois par jour**, à n'importe quel moment, sur un joueur à **moins de 10 m** : **Résistance II + Régénération I pendant 60 s**. L'effet **disparaît si la Guérisseuse meurt**. Pas deux jours de suite sur la même personne, jamais sur elle-même.
- **Interactions** : contre du Loup Hurleur (Vulnérabilité I) ; protège la Voyante ou le Doyen ; une cible blessée par le Chasseur peut être sauvée.
- **Difficulté** : F.
- **Bot** : soigne le joueur le plus blessé à moins de 10 m qu'il ne soupçonne pas, quand ses PV passent sous 50 %, sinon au début de la nuit le joueur le plus proche.

#### Sentinelle 🔔
- **Capacité** : la nuit, une **alerte privée** quand un loup transformé entre dans sa zone, sans son nom ; au lever du jour, elle apprend **combien** de loups transformés sont passés dans sa zone.
- **Interactions** : la Louve furtive ne la déclenche pas ; le Loup Hurleur se dévoile de toute façon.
- **Difficulté** : F.
- **Bot** : annonce au Conseil le nombre de passages s'il est supérieur à 0.

#### Doyen 🧓
- **Capacité** : la **première** fois qu'il devrait mourir **la nuit**, il reste à 1 PV et reçoit **Résistance X (immunité) pendant 5 s**, et **au même instant Régénération IV et Vitesse II pendant 8 s** pour s'enfuir (v3 : Immunité au lieu de Résistance X).
- **Contrepartie (gardée)** : **Lenteur I permanente** ; s'il est **exécuté par le village**, tous les villageois vivants subissent **Malchance II et Faiblesse I** jusqu'à la fin du cycle suivant.
- **Interactions** : la Guérisseuse l'aide à tenir au second assaut ; le Loup Alpha le tue plus vite.
- **Difficulté** : F (crochet `lethal`, niveau X, §1.2).
- **Bot** : une fois sauvé, fuit vers la zone voisine la plus peuplée.

#### Crieur 📯
- **Capacité** : une fois par jour, avant le Conseil, désigne un joueur **qu'il a rencontré** (n'importe quel jour) : ce joueur commence le Conseil avec **2 voix contre lui** (« Le Crieur a désigné X »).
- **Interactions** : le Simplet survit à une désignation ; les loups ont intérêt à le tuer tôt.
- **Difficulté** : F.
- **Bot** : désigne son suspect principal s'il est assez sûr, sinon personne.

#### Simplet 🤪
- **Capacité** : s'il est condamné au Conseil, il **survit**, son rôle est révélé, mais il **perd son droit de vote** pour le reste de la partie.
- **Difficulté** : F. **Bot** : aucun comportement spécial.

#### Herboriste ⚗️
- **Capacité** : elle seule connaît les recettes de potions, à fabriquer **près d'un feu de camp ou d'une forge**, **2 potions par jour au plus**. Une potion est un objet : elle se boit et se retrouve dans les tombes (§4.1). Plus la potion est forte, plus elle coûte cher :

| Potion | Effet | Durée | Recette |
|---|---|---|---|
| 🧪 Tisane | Régénération I | 30 s | 4 baies |
| 🧪 Potion de soin | Régénération II | 30 s | 4 baies + 1 viande cuite |
| 💨 Potion de fuite | Vitesse II | 20 s | 6 baies + 2 cuivre |
| 🛡️ Potion de garde | Résistance II | 45 s | 6 baies + 2 fer |
| 💪 Potion de force | Force II | 45 s | 8 baies + 1 diamant |
| ❤️ Grand remède | Régénération III + Vitalité II | 30 s | 8 baies + 2 viandes cuites + 1 diamant |
| ⚫ Élixir de la lune | Résistance III + Force I | 30 s | 10 baies + 1 netherite |

- **Contrepartie (gardée)** : **Fragilité I permanente** (−10 % de PV max).
- **Interactions** : un loup peut se faire offrir ou voler une potion ; les potions de garde contrent le Loup Hurleur.
- **Difficulté** : M (objets consommables, recettes réservées à un rôle).
- **Bot** : fabrique la meilleure potion qu'il peut payer quand il est près d'un feu, la boit sous 50 % de PV.

#### Mineur ⛏️
- **Capacité** : récolte de minerai **+30 %** de vitesse, **Chance I**.
- **Contrepartie (gardée, modifiée)** : **Faiblesse I** permanente.
- **Difficulté** : M (vitesse de récolte).
- **Bot** : préfère les filons à la récolte de bois (la récolte réelle des bots existe depuis l'étape 3 de l'IA).

### 3.2 Camp des loups

Tous les loups ont les effets de nuit et de jour du §1.4 et se transforment la nuit.

#### Loup-garou 🐺
Le loup de base. Bot : comportement actuel de la meute.

#### Loup Alpha 🐺👑
- **Capacité** : la nuit, chaque loup transformé à **moins de 50 m** de lui gagne **Force I** (lui compris, s'il a un autre loup près de lui).
- **Contrepartie (gardée)** : **Vulnérabilité II la nuit** ; s'il meurt, la meute subit **Faiblesse II jusqu'à la fin de la nuit**.
- **Difficulté** : F (aura recalculée chaque seconde).
- **Bot** : aucun changement.

#### Loup Masqué 🎭
- **Capacité** : apparaît **villageois** à la Voyante (sa vraie identité est révélée à sa mort).
- **Contrepartie (gardée)** : **Faiblesse I la nuit**, donc il ne garde que Force I au lieu de II.
- **Difficulté** : F. **Bot** : aucun changement.

#### Loup Hurleur 🌕
- **Capacité** : une fois par nuit, **hurle** : tous les non-loups de sa zone et des zones voisines subissent **Lenteur II + Vulnérabilité I pendant 20 s**.
- **Interactions** : le hurlement est annoncé à tous (« Un hurlement glacial monte de [zone] ») : c'est une information pour le village, pas une contrepartie en effet.
- **Difficulté** : F.
- **Bot** : hurle quand la meute attaque une cible qui a au moins un voisin dans la zone.

#### Louve furtive 🌑
- **Capacité** : transformée, elle n'est **reconnue** par les témoins qu'à **moins de 6 m** (au lieu de 14 à 30 m, §4.2) et ne déclenche pas la Sentinelle.
- **Difficulté** : M (portée de reconnaissance par joueur).
- **Bot** : aucun changement.

#### Loup Devin 🔍
- **Capacité** : **une fois par partie**, la nuit, choisit un joueur **rencontré pendant le jour même** :
  - **70 %** : il apprend son **rôle exact** ;
  - **30 %** : la vision échoue (le pouvoir est quand même utilisé).
- **Difficulté** : F (même code que la Voyante).
- **Bot** : vise le joueur qui s'est déclaré Voyante s'il l'a rencontré, sinon un joueur rencontré au hasard, à la 2ᵉ nuit.

#### Loup Traqueur 🐾
- **Capacité** : la nuit, **Vitesse III** (au lieu de II) ; quand la meute désigne sa cible (§4.3), il voit la **zone** de cette cible, mise à jour toutes les 20 s jusqu'à la fin de la nuit.
- **Difficulté** : F (une fois la désignation de cible en place, §4.3).
- **Bot** : se met en tête de traque.

---

## 4. Réponses aux questions

### 4.1 Récupère-t-on les objets d'un joueur tué ?
**En partie.** À la mort d'un joueur (pas après une exécution au Conseil), une **tombe** apparaît pendant 150 s là où il est tombé, si quelqu'un de vivant regarde cette zone. Elle contient :
- chaque pièce d'armure portée, avec **80 % de chance**, à **50 % d'usure** ;
- son épée, à 50 % d'usure ;
- 1 à 3 minerais selon son niveau d'équipement.

Sa **nourriture et le reste de son inventaire ne sont pas récupérés.** Pour l'Herboriste, je propose d'ajouter **les potions** (et pourquoi pas la nourriture) au contenu de la tombe : sans ça, une potion meurt avec son porteur.

### 4.2 Que veut dire « être reconnu » pour un joueur humain ?
Concrètement, quand un villageois humain est assez près d'un loup transformé (moins de **14 m la nuit**, **30 m le jour**), ou s'il le voit se transformer :
- il reçoit un message privé : « 🐺 Tu reconnais **Paul** (tenue rouge, chapeau de paille) sous sa forme de loup ! » ;
- il connaît donc **le nom exact** du loup, et peut l'accuser au Conseil ;
- un bot qui reconnaît un loup le soupçonne très fortement et peut en parler.

Avec la Louve furtive, il faut être à **moins de 6 m** pour que ça se produise : la voir de loin ne suffit plus, on voit juste « un loup ».

### 4.3 C'est quoi la meute, et comment choisit-elle sa cible ?
**La meute = tous les loups vivants de la partie.** Ils se connaissent et ont un **canal de tchat privé la nuit** (« meute »).
- **Aujourd'hui** : un loup humain désigne une cible en écrivant son nom dans le canal meute ; les loups bots la suivent. Sans désignation, les bots choisissent eux-mêmes : ils comparent les villageois selon la **menace** (Voyante déclarée, accusateurs justes), la **facilité** (isolé, peu équipé) et l'**effet sur le bouc émissaire** du lendemain.
- **Il n'y a pas de « cible officielle » de la meute.** Pour le Loup Traqueur, je propose d'en créer une : un bouton **« Désigner la proie »** dans l'interface des loups (ou le nom écrit dans le canal meute). La dernière désignation de la nuit fait foi ; si personne ne désigne, c'est la cible choisie par les bots.

### 4.4 Points à confirmer (mes choix par défaut entre crochets)
1. **Régénération** : 5 % des PV max par seconde et par niveau. [décidé par Stéphane]
2. **Rencontre** : 5 s **cumulées** (pas forcément d'affilée) à moins de 50 m. [cumulées]
3. **Guérisseuse « une fois par jour »** : une fois par cycle, remis à zéro à l'aube. [à l'aube]
4. **Tir du Chasseur à 50–99 %** : l'armure et la Résistance de la cible **ne réduisent pas** ces dégâts. [elles ne réduisent pas]
5. **Loup Traqueur** : sa contrepartie de la v1.0 (Fatigue II, Faiblesse I) est retirée, comme les autres. [retirée]
6. **Crieur** : la règle « son nom est révélé s'il fait exécuter un villageois » est une contrepartie : je la retire. [retirée]
7. **Fausse vision de la Voyante (10 %)** : elle ne sait pas que c'est une fausse vision. [elle ne sait pas]

---

## 5. Composition par taille de partie (« Composition auto »)

Loups = un tiers des joueurs (arrondi), sans dépasser la minorité.

| Joueurs | Loups | dont spéciaux | Village spécial | Villageois |
|---|---|---|---|---|
| 6 | 2 | 1 (Alpha, Masqué ou Hurleur) | Voyante, Chasseur | 2 |
| 8 | 3 | 1 | Voyante, Chasseur, 1 parmi (Guérisseuse, Sentinelle, Doyen) | 2 |
| 10 | 3 | 1 | Voyante, Chasseur, 2 parmi (Guérisseuse, Sentinelle, Doyen) | 3 |
| 12 | 4 | 2 | Voyante, Chasseur, Guérisseuse, 1 parmi (Sentinelle, Doyen) | 4 |
| 16 | 5 | 2 | Voyante, Chasseur, Guérisseuse, Sentinelle, Doyen | 6 |
| 20 | 7 | 3 | les 5 ci-dessus + 1 de 2ᵉ vague | 7 |
| 24–30 | 8–10 | 4–5 | tous les rôles disponibles, plafond 40 % du village | le reste |

Attention : passer à un tiers de loups **renforce beaucoup les loups**, surtout entre 8 et 12 joueurs (3 loups contre 5 villageois à 8). C'est voulu, et ça compense les nerfs du Chasseur et de la Voyante. Si les parties entre humains penchent trop côté loups, le premier réglage à toucher est `wolfRatio` (0,33 → 0,3).

---

## 6. Plan d'implémentation

### 6.1 Données (tout réglable en JSON)
- `effects.json` : pas à 0,1 partout, `maxLevel` 10, `caps.taken` [0, 2], section `unused` (code mort), passifs des loups nuit et jour, passifs de rôles (Doyen, Herboriste, Mineur, Alpha, Masqué).
- `roles.json` : par rôle `camp`, `wave`, `unique`, `minPlayers`, `params` (pourcentages, portées, durées, niveaux) ; section `compositions` (table du §5) ; section `potions` (table de l'Herboriste).
- `balance.json` : `wolfRatio` 0,33 ; nouvelles règles `revealOnDeath`, `roleMode`, `meetDist` (50), `meetSec` (5).

### 6.2 Moteur
1. **Camp au lieu du rôle** : remplacer partout `role === 'loup'` par `camp === 'loups'` (création des joueurs, transformation, nuit, IA, simulation, interface). Prérequis de tous les rôles de loups.
2. **Crochets de rôles** : `tick` (auras), `lethal` (Doyen), `appearsAs` (Loup Masqué), `councilStart` (Crieur), `executed` (Simplet), `zoneEnter` (Sentinelle), `action` (pouvoirs actifs).
3. **Rencontres** (§2.3) et **cible de la meute** (§4.3).
4. **Bouton de rôle générique** : icône, liste des cibles valides (rencontrées, à portée), recharge ; validé par le serveur.
5. **Potions** : objets consommables, recettes réservées à l'Herboriste, ajoutées aux tombes.

### 6.3 IA (minimum)
- Comportement d'une ligne par rôle, indiqué dans chaque fiche.
- Les croyances des bots traitent aujourd'hui une vision comme une certitude : avec 10 % de fausses visions et le Loup Masqué, une vision devient un **indice fort** (rapport de vraisemblance réglable), pour éviter qu'un bot ne se bloque sur une contradiction.
- `tests/ai.test.ts` (fuite d'information) étendu aux nouveaux champs.

### 6.4 Lots

| Lot | Contenu | Estimation |
|---|---|---|
| **0. Socle** | Camp au lieu du rôle ; effets à 10 % et code mort ; loups à un tiers ; effets de nuit et de jour des loups ; crochets ; rencontres ; bouton de rôle ; composition auto/libre au salon ; tests | 3 à 4 jours |
| **1. Rôles existants** | Chasseur (60/30/10), Voyante (rencontre, 50/40/10) ; vision non certaine pour les bots ; simulation sans blocage | 1 à 2 jours |
| **2. Six rôles V1** | Guérisseuse, Sentinelle, Doyen, Loup Alpha, Loup Masqué, Loup Hurleur | 3 à 4 jours |
| **3. Vague 2** | Crieur, Simplet, Loup Devin, Loup Traqueur (+ cible de la meute), Louve furtive | 3 à 4 jours |
| **4. Vague 3** | Herboriste (potions, tombes), Mineur (vitesse de récolte) | 2 à 3 jours |

Après chaque lot : `npm test`, `npm run sim` (aucune partie bloquée de 6 à 30 joueurs), puis des parties entre humains.

---

## 7. Propositions (v3 : seule l'Apprentie voyante est retenue, les pourcentages restent ceux de Stéphane)

### 7.1 Petits ajustements de pourcentages
- **Voyante** : 55 / 35 / 10 au lieu de 50 / 40 / 10. La condition de rencontre limite déjà beaucoup ses choix ; avec 40 % d'échec, elle risque de ne rien apprendre deux nuits de suite (16 % de chances), ce qui peut être frustrant.
- **Loup Devin** : garder 70 / 30, mais lui laisser **réessayer la nuit suivante** si la vision a échoué (toujours un seul succès par partie). Sinon, 30 % des parties, le rôle n'a rien fait.
- **Chasseur** : 60 / 30 / 10 me paraît juste. Le tir tue au total environ 65 % du temps (60 % + les blessures qui finissent mal), contre 100 % aujourd'hui.

### 7.2 Rôles pour compenser ceux qui sont retirés
Tous sans contrepartie, conformément à la règle actuelle, et tous **faciles**.

| Rôle | Camp | Capacité | Interaction |
|---|---|---|---|
| **Apprentie voyante** 🕯️ | village | Devient Voyante (mêmes règles) quand la Voyante meurt ; le sait en privé | Garde l'information du village en vie sans la doubler ; le Loup Devin peut la trouver |
| **Fossoyeur** ⚰️ | village | En ouvrant une tombe, apprend un **indice** sur le tueur : sa tenue ou son chapeau (pas son nom), et s'il était transformé | Utilise les tombes du §4.1 ; contré par le Charognard |
| **Charognard** 🦴 | loups | Vide une tombe **entièrement** (100 % des objets, sans usure) et peut la **faire disparaître**, effaçant les indices du Fossoyeur | Récompense les loups qui reviennent sur les lieux, au risque d'être vus |
| **Loup Calomniateur** 🗣️ | loups | Miroir du Crieur : une fois par partie, en secret, ajoute **2 voix** contre un joueur qu'il a rencontré, au début du Conseil (« Une rumeur accuse X ») | Le village sait qu'une rumeur vient d'un loup, mais pas duquel ; un loup qui accuse au même moment se fait remarquer |
