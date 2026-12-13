# ARCHITECTURE

## Vue d'ensemble

```
┌────────────── navigateur ──────────────┐        ┌────────────── serveur Node ─────────────┐
│ ui.ts ── play.ts (vue, prédiction)     │  /ws   │ index.ts (HTTP + WebSocket + admin)      │
│        │ miroir G (état affiché)       │ ◄────► │ lobbies.ts (salons, sessions, filtre)    │
│ host.ts: LocalHost ───┐   Net ─────────┘        │   └─ Room (core/room.ts) — AUTORITÉ      │
│            └── Room (la même !)                 │        └─ ZoneSim par zone occupée       │
│ render/models/fx/audio (Three.js, WebAudio)     │ store.ts (SQLite) · auth.ts (bcrypt+TOTP)│
└─────────────────────────────────────────────────┴──────────────────────────────────────────┘
                 core/ (données JSON, effets, monde, règles, inventaire, rôles) — partagé, sans DOM
```

## Les pièces, de bas en haut

- **`core/data.ts` + `core/config/*.json`** : tout le contenu chiffré (objets, recettes, minerais, rôles, effets, durées, bornes des règles). `makeCfg()` borne chaque règle de salon entre min et max — une valeur folle envoyée par un client devient une valeur légale.
- **`core/world.ts`** : monde procédural déterministe à partir d'une graine (graphe de zones : arbre couvrant garanti connexe + liaisons de proximité selon `density`, 5 voisins max ; biomes, terrain par fonctions de hauteur, contenu généré à la demande). Client et serveur génèrent le **terrain** depuis la graine ; le **contenu** (arbres, minerais, coffres…) est généré par le serveur et envoyé, pour éviter toute divergence d'arrondi.
- **`core/effects.ts`** : effets à niveaux (I à V) par statistique, positif et négatif coexistent, le plus haut niveau de chaque côté l'emporte, plafonds absolus. Les bonus/malus des loups sont des *passifs conditionnels* (rôle+forme+phase). Sérialisation compacte `[id, niveau, durée]`.
- **`core/rules.ts`** : phases (assemblée → jour → Conseil → nuit), Conseil et votes, IA sociale des bots (soupçons, témoins, accusations, meute), combats abstraits hors zones vues. Pendant le Conseil, le monde est en pause et tout le monde est invulnérable (+3 s en sortie).
- **`core/zonesim.ts`** : la simulation fine d'une zone — collisions, bots incarnés, faune (bond télégraphié, endurance), récolte, réapparitions. Une `ZoneSim` n'existe que pour les zones où se trouve (ou que regarde) un humain : c'est l'*interest management*, qui borne le coût serveur à O(humains), pas O(zones).
- **`core/roles.ts`** et **`core/powers.ts`** : composition des rôles (un tiers de loups, rôles spéciaux plafonnés, mode auto ou libre) et pouvoirs des rôles (rencontres, Voyante, Chasseur, Guérisseuse, Sentinelle, Doyen, Crieur, Simplet, Herboriste et potions, Apprentie, Alpha, Hurleur, Devin, Traqueur). Les chiffres sont dans `core/config/roles.json` ; le camp (`p.camp`) remplace partout `role === 'loup'`. Voir `docs/ROLES_DESIGN.md`.
- **`core/ai/`** : le cerveau des bots (voir `docs/AI_DESIGN.md`). Façade `Senses` sans rôle ni camp, `Oracle` comme seule porte vers l'information cachée (avantages réglables), ordonnanceur à budget déterministe, un flux aléatoire par bot. Branché par `installAI` (crochet `G.hooks.ai` en fin de `R.step`). Étape 1 : observations envoyées par `rules.ts`, mémoire, croyances (log-odds normalisés sur les loups restants) et décisions de vote, de vision, de tir et de chasse par crochets `G.hooks.ai*` ; sans IA installée, le comportement d'avant reste. Étape 2 : `core/ai/social/` (actes de parole, analyseur du tchat humain, phrases, file de parole, alibis vérifiés par ce qu'on a vu ou par A5), branché par `G.hooks.aiSpeak` et `aiHear`. Étape 4 : `core/ai/pack.ts` (meute : bouc émissaire, alibis couverts, faux témoin, sacrifice, fausse Voyante), Voyante qui choisit son moment ; crochets `aiVoteAt`, `aiSeerReveal`, `aiSeerClaimed`, `aiMayTransform`. Étape 5 : `core/ai/mind.ts` (niveau `botLevel` et personnalité de chaque bot : attention, oubli, bruit de décision, recoupements, crédulité, suivisme ; Normal réglé par taille de partie). Étape 3 : `core/ai/survive/` (kit et planificateur HTN léger sur des stocks de minerai partagés, décision avec engagement et reprise des plans suspendus, retour avant la nuit, regroupement de nuit, riposte, fuite et renforts selon le rapport de force), branché par `aiDayBot`, `aiNightBot`, `aiBrawl`, `aiReply`, `aiJoin` et `aiZoneTask` (affichage de la récolte en zone vue).
- **`core/room.ts`** : une partie. Reçoit des **intentions** validées, applique les règles (anti-triche : crédit de déplacement à la vitesse max légale, portée des coups avec tolérance réseau, recharges côté serveur, jamais de vérification de hauteur), et pousse à chaque client **sa vue** : instantanés à 10 Hz (positions), événements, journal filtré (zone/global/meute/privé), inventaire, Conseil. Les rôles ne sortent qu'à la fin (`over`).
- **`shared/protocol.ts`** : types des messages et `validateClientMsg` — un message mal formé est rejeté avant d'atteindre la moindre logique.
- **`server/lobbies.ts`** : sessions par jeton (localStorage, aucun compte), salons à code unique, règles modifiables par l'hôte avant lancement seulement, filtre de pseudos/tchat, limitation du débit de tchat, reprise par bot après absence, sauvegarde du résumé en fin de partie.
- **`server/index.ts`** : fichiers statiques, `/healthz`, `/api/rules`, `/admin` + `/api/admin/*`, WebSocket (40 msg/s par connexion, 2 Ko max par message, ping/pong, quota par adresse).
- **`client/src/play.ts`** : la vue. Prédiction locale du déplacement (corrigée par `{t:'fix'}`), interpolation des autres joueurs et des animaux entre instantanés, effets visuels et sons déclenchés par les événements. `LocalHost` fait tourner la Room dans le navigateur : le solo marche hors ligne avec exactement le même code de jeu.

## Flux d'une action (exemple : un coup d'épée)

1. Le joueur touche ⚔️ → `play.ts` oriente vers la cible la plus proche (aide à la visée), joue l'animation tout de suite, envoie `{t:'atk', yaw}`.
2. La Room vérifie : vivant, pas en recharge, pas en assemblée/Conseil → `ZoneSim.playerHit` cherche les cibles dans l'arc (portée + tolérance), applique les dégâts via `rules.damage` (défense, effets `taken`).
3. Les témoins de la zone reçoivent l'événement `hurt` (texte flottant, barre de vie), la victime reçoit sa version privée, l'IA sociale note l'agression.

## Sécurité et robustesse

- Aucune confiance au client : validation de forme (`validateClientMsg`) puis validation de règles (`Room.intent`).
- Information cachée : vues par joueur, journal filtré côté serveur, `know` ne contient que ce que CE joueur a vu.
- Débit borné, taille bornée, `maxPayload` ws, quota de connexions par adresse, origines optionnellement verrouillées.
- Admin : bcrypt + TOTP anti-rejeu, cookie HttpOnly/SameSite=Strict, 5 échecs = 15 min de blocage, vérification d'origine sur les écritures.
- Vie privée : pseudos de jeu uniquement, aucun e-mail, journaux sans données personnelles, signalements limités aux 12 derniers messages du signalé.

## Limites assumées (voir aussi HANDOFF.md)

- Un seul processus Node ; ~100 salons de 30 joueurs est déjà très au-delà du besoin. Pour aller plus loin : plusieurs processus et un routage par code de salon.
- Une partie vit en mémoire : un redémarrage du serveur la termine (l'historique, lui, est sur disque).
- La hauteur du terrain n'est jamais vérifiée côté serveur (choix délibéré : les arrondis diffèrent entre navigateurs) ; la vitesse, la portée et les recharges le sont.
