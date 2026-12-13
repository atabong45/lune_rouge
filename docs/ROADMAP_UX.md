# Lune Rouge : plan des améliorations « utilitaires »

*13 décembre 2026. Plan seulement : rien n'est codé. Chaque lot attend ton « go » sur l'ordre.*

Ce plan classe tes retours sur l'audit (`docs/GAME_AUDIT.md`). Pour chaque point, j'ai vérifié dans le code ce qui existe déjà.

## Le classement proposé

| Ordre | Lot | Ce que tu as demandé | Ce qui existe déjà | Taille |
|---|---|---|---|---|
| 1 | **Info-bulles partout** | Toucher ou survoler un effet, un objet, une icône pour savoir à quoi il sert | Effets : un `title` (survol souris seulement, rien au toucher). Objets : nom et description dans le sac quand on sélectionne. | Petit |
| 2 | **Création de partie solo : Facile / Moyen / Difficile** | Trois niveaux seulement, puis « Paramètres avancés » où les trois niveaux restent des préréglages | Menu solo : joueurs, rôle, niveau des bots, atouts. Salon multijoueur : toutes les règles en champs numériques. | Moyen |
| 3 | **Écran de fin qui raconte la partie** | Validé (« c'est parfait ») | Liste des rôles et une ligne « Jour X · victimes · exécutions » | Moyen |
| 4 | **Aide consultable en jeu** | Savoir où on en est, avoir des infos sur le jeu et sur son rôle | Panneau « Comment jouer » dans le menu seulement ; toucher l'étiquette du rôle affiche une ligne | Moyen |
| 5 | **Réglages et musique** | Tu pensais que c'était fait | Bouton muet et sons d'ambiance (vent, feu). Pas de musique, pas de volume, pas de sensibilité de caméra, pas de menu Réglages | Moyen |
| Plus tard | **Mini-guide de quête** | À noter pour plus tard | Rien | Moyen |
| Plus tard | **Salons publics** | Tu pensais le multijoueur fait | Le lien d'invitation existe (bouton Partager ou Copier). Il manque seulement la liste des salons publics | Moyen |
| Plus tard | **Progression entre les parties** | Tu ne voyais pas ce que c'était | Rien (expliqué plus bas) | Grand |

Pourquoi cet ordre : les info-bulles sont petites et serviront à tous les autres lots (même composant). La création de partie vient ensuite parce que c'est la porte d'entrée du jeu. L'écran de fin et l'aide sont plus gros mais ne dépendent de rien.

---

## Lot 1 : info-bulles partout

**But :** toucher (mobile) ou survoler (ordinateur) n'importe quelle icône affiche une petite bulle juste à côté, qui disparaît au bout de 3 secondes ou au prochain toucher.

**Où :**
- Les effets à côté du profil (`fxBar`, `client/src/ui.ts` ligne 658) : nom, niveau, ce que ça fait, temps restant. Les textes existent déjà dans `core/config/effects.json` (19 descriptions).
- Les objets : dans le sac, l'équipement porté, la fabrication, le bouton Manger. Les 42 objets ont déjà une description dans `core/data.ts`.
- L'étiquette du rôle : aujourd'hui un toast ; à remplacer par la même bulle avec le pouvoir.
- Les barres de vie et d'endurance, et les boutons du HUD (sac, carte, tchat, pouvoir) au premier toucher long.

**Comment :** un seul composant `UI.tip(élément, texte)` en HTML et CSS, qui se place à côté de l'élément sans sortir de l'écran. Les `title` actuels sont remplacés par un attribut `data-tip` lu par ce composant.

**Fini quand :** chaque icône du HUD et du sac donne une bulle au toucher, sur téléphone et sur ordinateur.

## Lot 2 : création de partie avec trois niveaux

**But :** en solo, l'écran de création ne montre que le nom, le nombre de joueurs et **Facile / Moyen / Difficile**. Un bouton **« Paramètres avancés »** ouvre tous les réglages. Les trois niveaux restent en haut de ce panneau : en choisir un remplit les réglages correspondants, que tu peux ensuite modifier un par un.

**Le point à décider avant de coder :** aujourd'hui, « niveau des bots » s'applique à tous les bots, alliés comme ennemis. Les simulations montrent le piège : à 12 joueurs, en Facile le village bot ne gagne que **8 %** des parties, en Normal 15 %, en Difficile 85 %. Donc un humain villageois en « Facile » a des alliés bots maladroits et perd plus souvent. Je propose que le niveau soit **la difficulté pour toi** : en Facile, les bots de ton camp sont adroits et ceux d'en face maladroits ; en Difficile, l'inverse ou tous adroits. Cela demande de régler le niveau par camp (petit changement dans `core/ai/mind.ts`, qui prend déjà un niveau par bot).

**Premier jet des préréglages** (les valeurs seront calibrées par simulation, pour un joueur dans chaque camp) :

| Réglage | Facile | Moyen | Difficile |
|---|---|---|---|
| Bots de ton camp / d'en face | Difficile / Facile | Normal recalibré / Normal recalibré | Difficile / Difficile |
| Atouts des bots | aucun | zone et flair | tous |
| Révélé à la mort | le rôle | le rôle | le camp |
| Durée du Conseil | 60 s | 50 s | 40 s |
| Durée d'un jour / de la nuit | 300 s / 120 s | 240 s / 120 s | 240 s / 120 s |
| Minerais (multiplicateur) | ×1,5 | ×1 | ×0,8 |
| Soin de la nourriture | ×1,5 | ×1 | ×0,8 |
| Victoire des loups à la parité | non | à décider | à décider |

**Critère « jouable et intéressant » :** pour chaque niveau et chaque camp du joueur, on simule 100 parties (le joueur est remplacé par un bot Difficile) et on vise environ 70 % de victoires pour ton camp en Facile, 50 % en Moyen et 35 % en Difficile, sans partie qui dépasse la limite de jours trop souvent.

**Le multijoueur :** le salon garde ses règles détaillées, mais on y ajoute les trois mêmes préréglages en haut, et on regroupe les champs par thème (partie, durées, monde, bots, rôles) avec des curseurs plutôt que des nombres bruts.

## Lot 3 : écran de fin qui raconte la partie

**But :** comprendre ce qui s'est passé et avoir envie de rejouer.

**Contenu, en onglets :**
- **Résumé :** qui a gagné et pourquoi, en une phrase (« Le village a démasqué les 4 loups au jour 6 »).
- **Frise :** jour par jour, les morts (qui, comment, par qui) et le résultat de chaque Conseil.
- **Votes :** pour chaque Conseil, qui a voté pour qui. Il faut garder les votes dans la partie (aujourd'hui ils sont oubliés après le décompte).
- **Récompenses :** 3 ou 4 titres calculés à partir des journaux (meilleur menteur, fin limier, survivant, bourreau).
- **Rôles :** la liste actuelle, avec le camp en couleur.

**Où :** le serveur envoie déjà les rôles, `G.stats` et pour chaque joueur la cause et le jour de sa mort (`core/room.ts`). Côté client, `showEnd` dans `client/src/ui.ts`.

## Lot 4 : aide consultable en jeu

**But :** un bouton ❓ dans le HUD ouvre un panneau, pendant la partie, sans la mettre en pause.

**Onglets :**
- **Ma partie :** jour et phase, temps avant le Conseil ou la nuit, nombre de loups encore en vie s'il est connu, liste des morts et de leur rôle révélé, limite de jours.
- **Mon rôle :** nom, camp, pouvoir et comment l'utiliser, deux ou trois conseils (texte à ajouter dans `roles.json`).
- **Les rôles :** tous les rôles de la partie, avec leur description.
- **Règles et commandes :** le contenu actuel du panneau « Comment jouer ».

## Lot 5 : réglages et musique

**Ce qui existe :** un bouton muet (`bSnd`), des bruitages synthétisés et un fond d'ambiance (vent, feu) dans `client/src/audio.ts`. La sensibilité de la caméra est fixe (`client/src/play.ts` ligne 597). La qualité graphique s'adapte toute seule (`render.ts`).

**Ce qui manque :**
- Un panneau **Réglages** (menu et HUD) : volume général, musique, effets ; sensibilité de la caméra ; qualité graphique (auto, basse, haute) ; taille du texte. Mémorisé dans le téléphone.
- De la **musique** : un thème calme le jour, une montée avant le Conseil, un thème sombre la nuit. Soit synthétisée comme les sons actuels, soit quelques fichiers libres de droits (à choisir avec toi).

## Plus tard : mini-guide de quête

**But :** un seul conseil à la fois, toujours au même endroit (un bandeau discret sous la barre de vie), qui change selon le contexte. On peut le toucher pour le masquer.

**Exemples de règles, de la plus prioritaire à la moins prioritaire :**
1. « Nuit dans 1 min : rejoins tes compagnons ou retourne au village. » (villageois, 60 s avant la nuit)
2. « Conseil dans 1 min : réfléchis à qui tu vas voter. » (60 s avant le Conseil)
3. « Tu es loup : transforme-toi et chasse un villageois isolé. » (loup, début de nuit)
4. « Fabrique une armure en cuivre » (pas d'armure, cuivre connu), puis « Cherche du fer », puis « Cherche du diamant pour une meilleure armure ».
5. « Mange quelque chose » (PV bas).

Chaque conseil est une condition et un texte, dans un fichier de configuration, pour que tu puisses en ajouter sans toucher au code.

## Plus tard : salons publics

Le lien d'invitation est fait : le salon affiche un lien, un bouton Partager sur mobile et Copier sinon, et le lien ouvre directement le salon (`?salon=CODE`). Il manque :
- une **liste des salons publics** (le créateur coche « public ») ;
- un bouton **« Partie en ligne rapide »** qui place dans un salon ouvert, complété par des bots.

## Plus tard : progression entre les parties

Ce que je voulais dire : aujourd'hui, chaque partie repart de zéro et rien ne reste quand elle se termine. La « progression », c'est ce qui reste d'une partie à l'autre et donne envie de revenir demain :
- un **profil** avec tes statistiques (parties, victoires par camp et par rôle, meilleure série) ;
- des **titres** gagnés en jouant (« Fin limier : 10 loups démasqués ») ;
- des **objets d'apparence** débloqués (couleur du pelage, lanterne, cape), sans aucun avantage en jeu ;
- des **défis du jour** (« Gagne en tant que Voyante »).

C'est utile pour garder des joueurs, mais pas urgent tant que le jeu n'est pas public.
