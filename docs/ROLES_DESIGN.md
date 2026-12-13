# Lune Rouge — conception des rôles (catalogue et rééquilibrage)

Version 1.0 du 13 décembre 2026. Document de conception : **aucun code n'est modifié tant que ce plan n'est pas validé** (« go »).

Objectif fixé : des rôles dans les deux camps, intéressants à jouer mais jamais surpuissants, construits surtout sur le système d'effets (bonus et malus en pourcentage, niveaux I à V), avec des chiffres réglables dans les JSON de configuration. L'équilibrage final se fera avec de vrais joueurs ; les bots se contentent d'un comportement minimal et sûr pour chaque rôle.

---

## 1. Où en est le jeu aujourd'hui

### 1.1 Ce qui existe

| Rôle | Camp | Ce qu'il fait (code actuel) |
|---|---|---|
| Villageois | village | Rien de spécial |
| Loup-garou | loups | Se transforme la nuit ; passif de nuit **Force II, Vitesse III, Endurance V, Résistance V** ; s'il reste loup au jour : Faiblesse III, Fatigue V (`core/config/effects.json`) |
| Voyante | village | Chaque nuit, connaît le **camp exact** d'un joueur vivant, **n'importe où sur la carte**, sans coût ni risque (`R.inspect`, `voyanteBot`) |
| Chasseur | village | À sa mort, **quelle qu'en soit la cause**, tue instantanément **n'importe quel joueur vivant**, où qu'il soit (`R.hunterShoot`) |

Règles qui pèsent sur l'équilibre : le rôle de chaque mort est annoncé à tous ; quiconque voit un loup transformé connaît son identité ; le nombre de loups est affiché au salon ; Conseil chaque soir, votes publics ; 7 cycles au plus (`cycleLimit`).

Les règles des rôles n'ont pas bougé depuis la v2.0.0 : `roles.json` et `effects.json` sont identiques, et le travail sur l'IA n'a changé que la façon dont les bots **utilisent** ces rôles (choisir sa vision, viser au dernier tir, fausse Voyante).

### 1.2 Ce qui les rend trop puissants

Mesure faite sur `main` (60 parties par taille, IA branchée, niveau Normal) :

| Joueurs | Loups | Village gagne | Loups tués au vote | **Loups tués par le Chasseur** | Loups tués en rixe |
|---|---|---|---|---|---|
| 6 | 2 | 53 % | 34 | **38** | 4 |
| 8 | 2 | 63 % | 31 | **41** | 7 |
| 12 | 3 | 57 % | 46 | **43** | 12 |
| 16 | 4 | 50 % | 57 | **47** | 19 |

**Chasseur.** C'est le rôle le plus déséquilibré : il élimine à lui seul presque autant de loups que tout le village au vote, et à 6–8 joueurs il emporte un loup dans environ deux parties sur trois. Trois raisons :
1. il tire **à chaque mort**, y compris quand les loups le tuent la nuit (le meurtre du Chasseur est donc puni à coup sûr) ;
2. sa portée est **illimitée** (toute la carte) ;
3. son tir **tue toujours**, armure et effets ignorés.

**Voyante.** Une vision exacte par nuit, depuis n'importe où, sans s'exposer. Comme le rôle des morts est révélé, ses annonces sont vérifiables, donc très crédibles. À 8 joueurs (2 loups), elle trouve en moyenne un loup en 2 nuits. Le passage à une vision par nuit (au lieu d'une par partie dans les vieilles versions) n'est pas un problème en soi : c'est la règle du loup-garou classique. Ce qui est trop fort, c'est qu'elle n'a **aucune contrepartie** et **aucun contre** dans le camp adverse.

**Loup-garou (la nuit).** Force II (+20 % de dégâts) et Résistance V (−40 % de dégâts subis) donnent environ **2 fois la puissance de combat** d'un villageois équipé pareil, et 4 fois contre une victime surprise (`R.PANIC = 0,5`). Ajoutez Vitesse III et Endurance V : un loup ne peut ni être rattrapé ni être tué la nuit, même par trois villageois groupés. Les humains n'ont aucune raison de se défendre ensemble, ce qui appauvrit le jeu de nuit. Ce n'est pas une « classe » à proprement parler, mais c'est la base sur laquelle on va empiler des rôles de loups : il faut lui laisser de la place.

**Ce qui va bien.** Le reste de l'information villageoise (témoins de transformation, agressions vues, alibis) est déjà abondant : sur les simulations de l'étape 4, retirer une seule source d'information ne changeait presque rien. C'est pour ça qu'on peut nerfer la Voyante et le Chasseur sans casser le village.

### 1.3 Nerfs proposés (chiffres par défaut, tous réglables)

| Rôle | Aujourd'hui | Proposé | Réglage |
|---|---|---|---|
| **Chasseur** | Tire à chaque mort, sur n'importe qui, tue à coup sûr | **Tué de nuit ou en rixe** : ne peut viser qu'un joueur **de sa zone** (en pratique, souvent son meurtrier) ; le trait inflige **75 % des PV max** de la cible (l'armure ne compte pas, les effets si) + **Lenteur III** 30 s. Une cible en bonne santé, ou un loup sous Résistance, peut survivre. **Exécuté au Conseil** : ne peut viser qu'un joueur **qui a voté contre lui** ; là, le trait tue. | `roles.json` → `chasseur.params` : `shotDmgPct` (0,75), `shotSlowLvl` (3), `shotSlowDur` (30), `councilKills` (true), `rangeZones` (0 = sa zone, 1 = zones voisines) |
| **Voyante** | Vision exacte, chaque nuit, n'importe où | Vision **chaque nuit** mais **à portée** : la cible doit être dans sa zone et à moins de 25 m, et la Voyante se **concentre 4 s immobile** (Lenteur V et Cécité II pendant ce temps). Après la vision : **Fatigue II jusqu'à l'aube**. La vision montre le camp **apparent** (le Loup Masqué paraît villageois, voir §3). | `voyante.params` : `range` (25), `focusSec` (4), `sameZone` (true), `every` (1 = chaque nuit, 2 = une nuit sur deux), `afterFx` (`[["fatigue",2]]`) |
| **Loup-garou** | Nuit : Force II, Vitesse III, Endurance V, Résistance V | Nuit : **Force II, Vitesse II, Endurance III, Résistance III, Vision II** (nouveau : voir dans le noir, thématique). Le malus du jour reste. Puissance de combat ≈ 1,6 fois un humain équipé pareil (au lieu de 2), un groupe de 3 villageois armés peut faire fuir un loup seul. | `effects.json` → passif `loup-nuit` (les niveaux se changent directement) |
| **Règle « rôle révélé à la mort »** | Toujours | Inchangé par défaut, mais nouvelle option d'hôte : révéler le **rôle**, seulement le **camp**, ou **rien**. Révéler moins affaiblit la Voyante (ses dires ne sont plus vérifiables) sans toucher à son pouvoir. | `cfgSpec.revealOnDeath` : 2 = rôle, 1 = camp, 0 = rien |

Ordre de prudence : si les premiers tests humains montrent que les loups deviennent trop faibles, on remonte d'abord **Résistance** (III → IV), jamais Vitesse (la vitesse rend la fuite impossible à punir).

---

## 2. Principes d'équilibrage

### 2.1 Budget de puissance

Chaque rôle a un budget de **3 points environ** (le Villageois vaut 0). On compte grossièrement :

| Ce que donne le rôle | Points |
|---|---|
| Information certaine sur un joueur (camp ou rôle) | 3 par usage récurrent, 1,5 si une seule fois par partie |
| Information partielle (un nombre, une alerte, « oui ou non » sur un groupe) | 1 à 1,5 |
| Survivre une fois à une mort | 2 |
| Éliminer ou presque un joueur | 2 à 3 |
| Peser sur le vote (voix en plus, voix en moins) | 1 |
| Effet permanent conditionnel (ex. la nuit seulement) | 0,25 par niveau |
| Effet temporaire déclenché (30 à 60 s) | 0,1 à 0,2 par niveau |
| Aide aux autres (soin, bonus donné) | comme l'effet, ×1,2 (c'est du jeu d'équipe) |

**Contreparties** (on les retranche) : malus permanent (−0,25 par niveau), risque de se révéler (−0,5 à −1), condition d'usage contraignante (être sur place, immobile : −0,5 à −1), pénalité pour le village en cas d'erreur (−1).

Repère : la Voyante actuelle vaut environ 6 points, le Chasseur actuel environ 5, la Voyante et le Chasseur nerfés environ 3,5 et 3. Les nouveaux rôles visent 2,5 à 3,5.

### 2.2 Les cinq règles

1. **Pas de certitude gratuite.** Toute information exacte coûte un risque (être sur place, se fatiguer) ou a un contre dans l'autre camp.
2. **Pas d'élimination garantie.** Un pouvoir qui tue doit pouvoir rater (dégâts au lieu de mort, cible limitée).
3. **Effets bornés.** Un rôle donne au plus **niveau III** de façon permanente, et **niveau V** seulement pour quelques secondes. Les plafonds de `effects.json` (`caps`) restent la dernière barrière.
4. **Chaque rôle a une contrepartie visible dans sa fiche.** Le joueur sait ce qu'il gagne et ce qu'il perd.
5. **Chaque rôle d'information du village a un contre chez les loups, et inversement.** (Voyante ↔ Loup Masqué, Sentinelle ↔ Louve furtive, Guérisseuse ↔ Loup Hurleur, Loup Devin ↔ fausse déclaration…)

### 2.3 Visibilité

- Les effets d'un rôle s'affichent comme les autres effets (icône + niveau). Un effet de rôle visible par les autres (aura, hurlement) est annoncé dans la fiche du rôle.
- Un rôle ne doit jamais se trahir **par un effet que les autres voient sans rien faire** (par exemple une vitesse anormale le jour). Les effets de jour des rôles de loups restent donc faibles (niveau I au plus) ou nuls.
- La révélation à la mort suit `revealOnDeath`.

### 2.4 Quotas et choix de l'hôte

- Chaque rôle spécial est **unique** (un seul par partie), sauf mention contraire.
- Les rôles spéciaux du village : **au plus 40 %** du village. Les rôles spéciaux des loups : **au plus la moitié** des loups (arrondi au-dessous), et au moins un loup « simple » quand il y a 2 loups ou plus.
- Au salon, l'hôte choisit **Composition auto** (table du §5) ou **Composition libre** : il coche les rôles voulus ; le moteur respecte les plafonds ci-dessus et complète avec des Villageois et des Loups-garous.
- La liste des rôles **présents** est affichée au salon et en partie (comme le nombre de loups aujourd'hui), mais pas qui les a. C'est la règle classique : elle permet de bluffer et de raisonner.

---

## 3. Catalogue

Notation des effets : nom du jeu + niveau (ex. **Résistance II** = −16 % de dégâts subis). Rappel des pas par niveau : Force/Faiblesse ±10 % de dégâts, Vitesse/Lenteur ±10 %, Endurance +20 % / Fatigue −10 %, Second souffle +20 % / Essoufflement −15 %, Vitalité/Fragilité ±10 % de PV max, Résistance −8 % / Vulnérabilité +10 % de dégâts subis, Régénération +0,4 PV/s, Flétrissement −20 % de régénération naturelle, Vision/Cécité ±3 de vision de nuit, Chance/Malchance ±8 %.

Difficulté d'implémentation : **F** facile (fiche + passifs + un crochet existant), **M** moyenne (nouveau crochet ou nouvelle action dans l'interface), **D** difficile (touche au moteur, aux camps ou à l'économie).

### 3.1 Camp du village

#### Villageois 🧑‍🌾 (inchangé)
Pas de pouvoir. Sert de base et de couverture aux autres rôles.
Bot : comportement actuel.

#### Voyante 🔮 (nerfée, voir §1.3)
- **Capacité** : chaque nuit, se concentre 4 s immobile sur un joueur de sa zone à moins de 25 m et apprend son camp **apparent**.
- **Effets** : pendant la concentration Lenteur V + Cécité II ; ensuite Fatigue II jusqu'à l'aube.
- **Contrepartie** : doit sortir et s'approcher la nuit, quand les loups chassent.
- **Interactions** : le Loup Masqué lui paraît villageois ; la Guérisseuse peut la protéger ; le Loup Devin peut la démasquer.
- **Difficulté** : M (portée, concentration, barre de progression dans l'interface).
- **Bot** : à la tombée de la nuit, vise un joueur présent dans sa zone, choisi par ses croyances actuelles ; s'il n'y a personne, pas de vision.

#### Chasseur 🏹 (nerfé, voir §1.3)
- **Capacité** : dernier trait à sa mort. De nuit ou en rixe : cible dans sa zone, 75 % des PV max + Lenteur III 30 s. Au Conseil : cible parmi ceux qui ont voté contre lui, mortel.
- **Contrepartie** : plus de tir « gratuit » à distance ; un loup sous Résistance III encaisse 57 % au lieu de 75 %.
- **Interactions** : dissuade de voter contre lui sans raison ; les loups évitent de le tuer en groupe.
- **Difficulté** : F.
- **Bot** : tire sur le joueur de la zone qu'il soupçonne le plus (son meurtrier s'il l'a vu), ou sur le votant qu'il soupçonne le plus.

#### Guérisseuse 🌿 (inspirée du Salvateur et de la Sorcière)
- **Idée** : protéger sans savoir.
- **Capacité** : une fois par nuit, touche un joueur de sa zone (contact, 3 m) : **Résistance II + Régénération I jusqu'à l'aube**. Pas deux nuits de suite sur le même joueur ; jamais sur elle-même.
- **Contrepartie** : si son protégé meurt quand même cette nuit-là, elle subit **Flétrissement II pendant tout le jour suivant**. Elle doit être sur place, donc dehors la nuit.
- **Interactions** : contre direct du Loup Hurleur (qui la ralentit avant qu'elle n'atteigne son protégé) ; bonne avec la Voyante (lui sauve la vie) et le Doyen.
- **Budget** : ≈ 2,5.
- **Difficulté** : F (action « Soigner » + effet temporaire avec `src: 'guerisseuse'`).
- **Bot** : à la nuit, protège le joueur le plus proche dans sa zone qui n'est pas suspect (au hasard si égalité).

#### Sentinelle 🔔 (inspirée du Montreur d'ours)
- **Idée** : une alarme, pas une preuve.
- **Capacité** : la nuit, une **alerte privée** quand un loup **transformé** entre dans sa zone (« Quelque chose rôde près de toi »), sans nom ; au lever du jour, elle apprend **combien** de loups transformés sont passés dans sa zone pendant la nuit.
- **Effets** : Vision II la nuit (permanent).
- **Contrepartie** : Fatigue I le jour (elle dort mal).
- **Interactions** : la Louve furtive ne déclenche pas l'alerte ; utile pour corroborer un alibi (« personne n'est passé chez moi »).
- **Budget** : ≈ 2.
- **Difficulté** : F (crochet « entrée dans une zone », déjà présent via `arrived`).
- **Bot** : annonce au Conseil le nombre de passages s'il est supérieur à 0 (« deux bêtes sont passées près de chez moi cette nuit »).

#### Doyen 🧓 (inspiré de l'Ancien)
- **Idée** : le vieux qui ne tombe pas du premier coup.
- **Capacité** : la **première** fois qu'il devrait mourir **la nuit**, il reste à 1 PV et gagne **Résistance IV + Vitesse II pendant 8 s** pour fuir.
- **Contrepartie** : Lenteur I permanente (il est âgé). S'il est **exécuté par le village**, tous les villageois vivants subissent **Malchance II et Faiblesse I jusqu'à la fin du cycle suivant** (le village a tué son sage).
- **Interactions** : la Guérisseuse l'aide à tenir au second assaut ; le Loup Alpha (bonus de meute) le tue plus vite.
- **Budget** : ≈ 2,5.
- **Difficulté** : F (crochet `lethal` avant `kill`).
- **Bot** : aucun comportement spécial ; une fois blessé, fuit vers la zone voisine la plus peuplée.

#### Crieur 📯 (inspiré du Corbeau)
- **Idée** : peser sur le vote, sans savoir.
- **Capacité** : une fois par jour, avant le Conseil, désigne un joueur : il commence le Conseil avec **2 voix contre lui** (affiché : « Le Crieur a désigné X »).
- **Contrepartie** : le Crieur est révélé comme auteur s'il désigne un villageois qui est exécuté (son nom s'affiche avec le résultat).
- **Interactions** : le Simplet survit à une désignation ; les loups ont intérêt à le tuer tôt.
- **Budget** : ≈ 1,5 (faible, rôle d'appoint).
- **Difficulté** : F (crochet `councilStart`).
- **Bot** : désigne son suspect principal si sa croyance dépasse un seuil, sinon personne.

#### Simplet 🤪 (inspiré de l'Idiot du village)
- **Idée** : un rôle de bluff pour les humains.
- **Capacité** : s'il est condamné au Conseil, il **survit**, son rôle est révélé, mais il **perd son droit de vote** pour le reste de la partie.
- **Effets** : aucun.
- **Contrepartie** : une fois révélé, les loups le laissent en vie (il ne sert plus au vote).
- **Budget** : ≈ 1,5.
- **Difficulté** : F (crochet `executed`).
- **Bot** : aucun.

#### Forgeron ⚒️ (rôle de survie et de craft)
- **Idée** : renforcer le village par l'équipement plutôt que par l'information.
- **Capacité** : ses outils, armes et armures s'usent **30 % moins vite** ; une fois par jour, il « trempe » l'arme d'un joueur de sa zone : **Force I jusqu'à l'aube suivante**.
- **Contrepartie** : Lenteur I permanente (il porte son enclume) et il ne peut pas tremper sa propre arme.
- **Interactions** : un loup peut se faire tremper son épée s'il est assez bon menteur.
- **Budget** : ≈ 2.
- **Difficulté** : M (usure dans `core/inv.ts` + action « Tremper »).
- **Bot** : trempe l'arme du joueur le moins suspect de sa zone, une fois par jour.

#### Herboriste ⚗️ (rôle de potions)
- **Idée** : le rôle « potions » demandé, sur le système d'effets.
- **Capacité** : une recette qu'elle seule connaît : **baies + viande cuite → potion** (au choix au moment du craft) :
  - Potion de vigueur : **Régénération II 30 s** ;
  - Potion de fuite : **Vitesse II 20 s** ;
  - Potion de garde : **Résistance II 45 s**.
  Au plus **2 potions par jour**. Les potions se donnent (elles vont dans l'inventaire comme un objet).
- **Contrepartie** : Fragilité I permanente (−10 % de PV max) ; les potions coûtent de la nourriture, donc des soins.
- **Interactions** : un loup peut récupérer une potion en la volant sur un cadavre ou en se la faisant offrir.
- **Budget** : ≈ 2,5.
- **Difficulté** : M (nouveaux objets consommables, recette réservée à un rôle).
- **Bot** : fabrique une potion de vigueur dès qu'il a les ingrédients et la boit sous 50 % de PV.

#### Mineur ⛏️ (inspiré des rôles de récolte du loup-garou UHC)
- **Capacité** : récolte de minerai **+30 %** de vitesse, **Chance I** sur les coffres et les drops.
- **Contrepartie** : Cécité I la nuit (il voit mal dehors).
- **Budget** : ≈ 1,5 (rôle doux, pour les joueurs qui aiment le craft).
- **Difficulté** : M (vitesse de récolte : nouvelle statistique `work`, voir §6).
- **Bot** : aucun comportement spécial (l'économie des bots est abstraite tant que l'étape 3 de l'IA n'est pas faite).

#### Éclaireuse 🕯️ (inspirée de la Petite Fille)
- **Idée** : espionner la nuit en prenant de vrais risques.
- **Capacité** : la nuit, si elle reste immobile 3 s, elle devient **discrète** : les loups ne la voient qu'à moins de 8 m. Elle reconnaît un loup transformé de **deux fois plus loin** que les autres.
- **Contrepartie** : Fragilité II permanente (−20 % PV max) ; si un loup la touche, elle subit Vulnérabilité II 10 s.
- **Interactions** : contre la Louve furtive (portée doublée contre portée réduite : elles s'annulent).
- **Budget** : ≈ 3.
- **Difficulté** : D (nouvelle statistique `stealth`, discrétion dans la vision des loups côté serveur et chez les bots loups).
- **Bot** : se cache près de la place du village la nuit, comme aujourd'hui.

### 3.2 Camp des loups

Tous les loups gardent le passif de base (nerfé) et se transforment la nuit. Les rôles ci-dessous s'ajoutent par-dessus.

#### Loup-garou 🐺 (base, nerfé, voir §1.3)
Bot : comportement actuel de la meute.

#### Loup Alpha 🐺👑 (inspiré du Grand Méchant Loup)
- **Idée** : le chef de meute, fort avec les siens.
- **Capacité** : aura de meute : la nuit, chaque loup transformé à moins de 20 m de lui gagne **Force I** (lui compris, s'il a un autre loup près de lui).
- **Contrepartie** : sa transformation est visible de **plus loin** (portée des témoins ×1,5) et il a **Vulnérabilité I** la nuit. Si l'Alpha meurt, la meute subit **Faiblesse I** jusqu'à la fin de la nuit suivante.
- **Interactions** : pousse les loups à chasser ensemble, donc à être vus ensemble.
- **Budget** : ≈ 2,5.
- **Difficulté** : F (crochet `tick` toutes les secondes qui pose un effet temporaire de 2 s ; ou condition `nearRole` dans les passifs).
- **Bot** : aucun changement ; la meute chasse déjà souvent groupée.

#### Loup Masqué 🎭 (contre de la Voyante)
- **Idée** : un loup qui ment même aux visions.
- **Capacité** : apparaît **villageois** à la Voyante. Son vrai rôle est révélé à sa mort.
- **Contrepartie** : **Faiblesse I** la nuit (il ne garde que Force I au lieu de II) et pas de Vision la nuit.
- **Interactions** : la Sentinelle et les témoins le démasquent normalement ; la Voyante ne peut plus être sûre d'un « villageois ».
- **Budget** : ≈ 2.
- **Difficulté** : F (crochet `appearsAs` lu par `R.inspect`), mais voir §6.3 pour l'IA.
- **Bot** : aucun changement.

#### Loup Hurleur 🌕 (rôle d'effets de zone)
- **Idée** : semer la panique.
- **Capacité** : une fois par nuit, **hurle** : tous les non-loups de sa zone et des zones voisines subissent **Lenteur I + Cécité I pendant 20 s**.
- **Contrepartie** : le hurlement est annoncé à tous (« Un hurlement glacial monte de [zone] ») : on sait **où** un loup se trouve à ce moment.
- **Interactions** : gêne la Guérisseuse et la Voyante (concentration plus longue à atteindre) ; la Sentinelle croise l'info.
- **Budget** : ≈ 2.
- **Difficulté** : F.
- **Bot** : hurle quand la meute attaque une cible qui a au moins un voisin dans la zone.

#### Louve furtive 🌑 (inspirée du Loup perfide)
- **Idée** : chasser sans témoin.
- **Capacité** : transformée, elle n'est reconnue par les témoins qu'à **moins de 10 m** (au lieu de 14 à 30 m) et ne déclenche pas la Sentinelle.
- **Contrepartie** : **Fragilité II la nuit** (−20 % de PV max) et Résistance I seulement (au lieu de III).
- **Interactions** : contrée par l'Éclaireuse (portée doublée).
- **Budget** : ≈ 2,5.
- **Difficulté** : M (portée des témoins par joueur dans `commonTick` et `R.transform`).
- **Bot** : aucun changement.

#### Loup Devin 🔍 (contre-voyante)
- **Idée** : la meute cherche aussi des rôles.
- **Capacité** : **une fois par partie**, la nuit, apprend le **rôle exact** d'un joueur de sa zone (même portée que la Voyante, 4 s de concentration, transformé ou non).
- **Contrepartie** : **Lenteur I la nuit** (permanent) ; pendant la concentration, il est immobile et visible.
- **Interactions** : trouve la Voyante ou le Chasseur ; une fausse déclaration de rôle peut le piéger s'il annonce mal.
- **Budget** : ≈ 2.
- **Difficulté** : F (même code que la vision, autre résultat).
- **Bot** : utilise son pouvoir sur le premier joueur qui s'est déclaré Voyante, sinon au hasard dans sa zone à la 2ᵉ nuit.

#### Loup Traqueur 🐾
- **Idée** : le pisteur rapide qui ne tient pas le combat.
- **Capacité** : la nuit, **Vitesse III** (au lieu de II) ; au début de la nuit, il apprend la **zone** d'un villageois choisi par la meute (sa cible).
- **Contrepartie** : **Fatigue II** et **Faiblesse I** la nuit : il rattrape mais tue mal seul.
- **Budget** : ≈ 2.
- **Difficulté** : F.
- **Bot** : la meute le met en tête de traque (rôle « guetteur » déjà prévu dans `pack.ts`).

#### Père des loups 🧛 (inspiré de l'Infect, pour plus tard)
- **Idée** : convertir plutôt que tuer.
- **Capacité** : une fois par partie, au lieu de tuer, il **mord** sa victime (sous 30 % de PV) : elle survit et rejoint la meute à l'aube, avec **Faiblesse I permanente**. Ne marche que sur un **Villageois simple** (sur un rôle, la morsure échoue et le pouvoir est perdu).
- **Contrepartie** : Vulnérabilité I la nuit ; s'il échoue, il perd son pouvoir.
- **Budget** : ≈ 3,5 (fort : à réserver aux parties de 16 joueurs et plus).
- **Difficulté** : D (changement de camp en cours de partie, compte des loups public, IA).
- **Bot** : mord le premier Villageois isolé à la 2ᵉ nuit.

### 3.3 Rôles à part (plus tard, en option)

Ces rôles changent les conditions de victoire. À garder pour quand les rôles des deux camps seront calés avec de vrais joueurs.

| Rôle | Idée | Pourquoi plus tard |
|---|---|---|
| **Loup Blanc** (solo) | Dans la meute, mais gagne seul ; une nuit sur deux, peut tuer un loup | Troisième camp, victoire spéciale, IA à part |
| **Lieur** (Cupidon) | Lie deux joueurs : si l'un meurt, l'autre suit ; s'ils sont de camps opposés, ils gagnent ensemble | Victoire de couple, cas limites nombreux |
| **Enfant sauvage** | Choisit un modèle ; si le modèle meurt, il devient loup | Changement de camp (même travail que le Père des loups) |

---

## 4. Sélection recommandée pour la première version

**Les trois nerfs + six nouveaux rôles, trois par camp :**

| Camp | Rôle | Pourquoi lui |
|---|---|---|
| Village | **Guérisseuse** | Protection pure, sans information : elle compense les nerfs sans redonner de certitude. Effets seulement. |
| Village | **Sentinelle** | Information **faible** et spatiale, qui utilise le monde en zones (ce qui rend Lune Rouge différent d'un loup-garou de salon). |
| Village | **Doyen** | Le plus simple à coder, et il change la manière de chasser des loups (il faut revenir finir le travail). |
| Loups | **Loup Alpha** | Récompense la chasse en meute, donne aux loups un vrai rôle d'effets, et une contrepartie visible. |
| Loups | **Loup Masqué** | Le contre de la Voyante : sans lui, la Voyante reste le rôle central. Indispensable. |
| Loups | **Loup Hurleur** | Utilise les effets de zone et donne une information au village : il crée du jeu des deux côtés. |

Raisons du choix :
- **Tous sont F** (faciles) : on peut les livrer vite et passer aux vraies parties.
- **Équilibre des budgets** : village 2,5 + 2 + 2,5 = 7 ; loups 2,5 + 2 + 2 = 6,5, avec en plus les nerfs (Voyante −2,5, Chasseur −2, Loup −1).
- **Chaque rôle a un contre** dans la sélection : Voyante ↔ Loup Masqué, Guérisseuse ↔ Loup Hurleur, Sentinelle ↔ Hurleur (qui se dévoile), Doyen ↔ Alpha.
- **Ils jouent tous sur les effets** (Résistance, Régénération, Vision, Force, Lenteur, Cécité, Fatigue, Malchance), comme demandé.

Deuxième vague conseillée (après les premiers tests) : Crieur, Simplet, Loup Devin, Herboriste (le rôle potions), Forgeron. Troisième vague : Louve furtive, Éclaireuse, Mineur (ils demandent deux nouvelles statistiques, §6.2). Puis, éventuellement, Père des loups et les rôles à part.

---

## 5. Composition conseillée par taille de partie (« Composition auto »)

Le nombre de loups reste celui de `wolfRatio` (0,25 par défaut). Les rôles spéciaux sont **tirés au hasard** dans la liste indiquée, pour varier les parties.

| Joueurs | Loups | dont spéciaux (tirés parmi Alpha, Masqué, Hurleur) | Village spécial | Villageois |
|---|---|---|---|---|
| 6 | 2 | 1 | Voyante + 1 parmi (Chasseur, Guérisseuse) | 2 |
| 8 | 2 | 1 | Voyante, Chasseur, 1 parmi (Guérisseuse, Sentinelle, Doyen) | 3 |
| 10 | 3 | 1 | Voyante, Chasseur, 2 parmi (Guérisseuse, Sentinelle, Doyen) | 3 |
| 12 | 3 | 1 | Voyante, Chasseur, Guérisseuse, 1 parmi (Sentinelle, Doyen) | 5 |
| 16 | 4 | 2 | Voyante, Chasseur, Guérisseuse, Sentinelle, Doyen | 7 |
| 20 | 5 | 2 | les 5 ci-dessus (+ rôles de 2ᵉ vague quand ils existent) | 10 |
| 24–30 | 6–8 | 3 | tous les rôles disponibles, uniques, plafond 40 % du village | le reste |

Notes :
- À 8 joueurs, le village gagne aujourd'hui 63 % des parties simulées. Avec le Chasseur nerfé et un loup spécial, on devrait se rapprocher de 50 %. Si ce n'est pas assez, l'option suivante est de remplacer le Chasseur par un rôle tiré au hasard.
- Ces chiffres sont un **point de départ pour les parties entre humains**. Les bots ne servent ici qu'à vérifier qu'aucune composition ne bloque la partie.

---

## 6. Ce qu'il faut changer dans le code (plan d'implémentation)

### 6.1 Format des données (tout réglable en JSON)

`core/config/roles.json`, une fiche par rôle :

```json
"guerisseuse": {
  "id": "guerisseuse", "name": "Guérisseuse", "camp": "village", "icon": "🌿",
  "desc": "Chaque nuit, protège un joueur de ta zone (Résistance II et Régénération I jusqu'à l'aube).",
  "tradeoff": "Si ton protégé meurt quand même, tu subis Flétrissement II tout le jour suivant.",
  "wave": 1, "unique": true, "minPlayers": 6, "power": 2.5,
  "params": { "range": 3, "fx": [["resistance", 2], ["regeneration", 1]], "failFx": [["fletrissement", 2]], "noRepeat": true }
}
```

- `params` : tous les chiffres du rôle (portées, durées, niveaux d'effets). Les crochets lisent `params`, jamais des constantes.
- `power` : le budget du §2.1, affiché dans l'admin pour aider l'équilibrage.
- Les **passifs** des rôles (ex. Sentinelle : Vision II la nuit) vont dans `effects.json → passives`, avec une condition `role` comme le loup aujourd'hui.
- Nouvelle section `compositions` dans `roles.json` : la table du §5, modifiable sans code.
- `balance.json → cfgSpec` : `revealOnDeath` [2, 0, 2], `roleMode` (0 = auto, 1 = libre) ; la liste des rôles cochés passe dans les règles du salon.

### 6.2 Moteur

1. **Camp au lieu du rôle** : aujourd'hui, beaucoup d'endroits testent `role === 'loup'` (création des joueurs dans `rules.ts`, transformation, IA de nuit, `core/ai/index.ts`, `core/ai/pack.ts`, `tools/sim.ts`, l'interface). Il faut un `isWolf(p)` = `p.camp === 'loups'` partout, et le camp lu dans la fiche du rôle. C'est le prérequis de tous les rôles de loups.
2. **Nouveaux crochets** dans `core/roles.ts` : `tick` (toutes les secondes, pour les auras), `lethal` (avant une mort, peut l'annuler : Doyen), `appearsAs` (ce que voit une vision : Loup Masqué), `councilStart` (Crieur), `executed` (Simplet), `zoneEnter` (Sentinelle), `action` (pouvoirs actifs : soigner, hurler, tremper, scruter).
3. **Pouvoirs actifs dans l'interface** : un bouton de rôle existe déjà (🔮). On le généralise : icône, cible (dans la zone, à portée), recharge, barre de concentration. Le serveur valide portée et recharge (`Room.intent`).
4. **Deux nouvelles statistiques** (vague 3 seulement) : `stealth` (portée à laquelle on est repéré) et `work` (vitesse de récolte et de craft), chacune avec un effet positif et un négatif dans `effects.json`.
5. **Composition** : `D.roleList` lit `compositions` ou la liste cochée, applique les plafonds du §2.4.

### 6.3 Ce que ça change pour l'IA (minimum, sans investir)

- Chaque rôle reçoit le **comportement de bot d'une ligne** indiqué dans sa fiche, codé dans le crochet du rôle ou dans `core/ai/decide.ts`. Rien de plus.
- Point de vigilance : aujourd'hui, les croyances des bots traitent une vision comme une **certitude**. Avec le Loup Masqué, une vision « villageois » peut être fausse. Il faut que la vision « villageois » ne compte plus que comme un **indice fort** (rapport de vraisemblance 0,15 au lieu de 0) quand un Loup Masqué est dans la composition, pour éviter qu'un bot ne se bloque sur une contradiction.
- Les bots loups doivent compter les loups par le camp, pas par le rôle (point 1 du §6.2).
- Le test de fuite d'information de l'IA (`tests/ai.test.ts`) doit aussi couvrir les nouveaux champs (`params`, effets de rôle des autres).

### 6.4 Lots

| Lot | Contenu | Estimation (pour toi) |
|---|---|---|
| **0. Socle** | `isWolf` par le camp partout ; fiches enrichies (`params`, `tradeoff`, `power`) ; nouveaux crochets ; bouton de rôle générique ; choix de la composition au salon (auto ou libre) ; liste des rôles présents affichée ; option `revealOnDeath` ; tests | 2 à 3 jours |
| **1. Nerfs** | Chasseur (zone, dégâts, votants), Voyante (portée, concentration, fatigue, camp apparent), Loup (passif de nuit) ; sim pour vérifier qu'aucune partie ne bloque | 1 à 2 jours |
| **2. Six rôles V1** | Guérisseuse, Sentinelle, Doyen, Loup Alpha, Loup Masqué, Loup Hurleur ; bots minimaux ; croyances (vision non certaine) ; table de composition | 3 à 4 jours |
| **3. Vague 2** | Crieur, Simplet, Loup Devin, Herboriste (objets potions), Forgeron (usure, trempe) | 3 à 5 jours |
| **4. Vague 3** | Statistiques `stealth` et `work` ; Louve furtive, Éclaireuse, Mineur, Loup Traqueur | 3 à 4 jours |
| **5. Plus tard** | Père des loups, Loup Blanc, Lieur, Enfant sauvage | à voir |

Après chaque lot : `npm test`, `npm run sim` (aucune partie bloquée, de 6 à 30 joueurs), puis des parties entre humains avec la grille du §7.

---

## 7. Grille pour les tests entre humains

Pour chaque partie, noter (l'admin `/admin` garde déjà l'historique) :
- camp gagnant, nombre de jours, nombre de joueurs ;
- pour chaque rôle spécial : a-t-il servi ? a-t-il décidé la partie ? le joueur l'a-t-il trouvé amusant (oui, bof, non) ?
- les phrases du type « c'est abusé » ou « ça ne sert à rien », avec le rôle concerné.

Règle de réglage : on ne change **qu'un chiffre par rôle** entre deux séances, et d'**un niveau d'effet à la fois** (ex. Résistance III → IV). Tous ces chiffres sont dans `roles.json` et `effects.json`, sans toucher au code.
