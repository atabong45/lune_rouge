# HANDOFF — état d'avancement (mis à jour à chaque étape)

## Où sont les choses
- `/home/claude/lune-rouge` : V1.3 solo (ancienne structure, publiée sur l'artefact d456dc11-3c51-46cf-be32-8d2760fc2dd6). Sauvegarde : `/mnt/user-data/outputs/lune-rouge-v1.3-solo.zip`.
- `/home/claude/lune-rouge-test` : anciens tests (puppeteer, t_sim.js, t_fx.js, t_v13.js).
- `/home/claude/lune-rouge-repo` : nouveau dépôt (ce dossier).

## Fait — TOUT est livré (zip final : lune-rouge-multi.zip)
- [x] V1.3 solo (ancienne structure), artefact republié, zip lune-rouge-v1.3-solo.zip.
- [x] Phase 1 : dépôt TS + Vite (core/, shared/, client/, server/), données en JSON, registre de rôles, lint vert.
- [x] Phase 2 : Room + ZoneSim autoritaires, intentions validées, vues privées — tests/room.test.ts.
- [x] Phase 3 : salons (code unique, lien ?salon=, hôte sans pouvoir en jeu, reconnexion, reprise par bot) — tests/server.test.ts.
- [x] Phase 4 : admin /admin (bcrypt + TOTP, historique, statistiques, paramètres, CSV, signalements), SQLite via Store.
- [x] Phase 5 : manifeste + icônes + service worker (solo hors ligne), Wake Lock, reprise d'arrière-plan, audio iOS, limites de débit/taille, filtre des pseudos et du tchat, signalement.
- [x] Livraison : Dockerfile, docker-compose.yml, render.yaml, DEPLOY.md, README.md, ARCHITECTURE.md, DECISIONS.md.
- [x] Vérifié en local : npm test (25 tests), npm run lint, npm run sim (0 partie bloquée de 6 à 30 joueurs), npm run build, test e2e navigateur (solo + 2 joueurs dans un salon : déplacement vu par l'autre, tchat, coup porté, rôles jamais divulgués, coupure réseau + reconnexion) — « E2E OK, erreurs de page : aucune ».

## PWA + Android (décembre 2026, branche claude/pwa-apk)
- [x] Manifeste : `id`, `prefer_related_applications` ; service worker : nom de cache tiré de la version construite (plugin Vite), vérification de mise à jour au retour au premier plan.
- [x] Application Android Capacitor 8 (`android/`, `capacitor.config.ts`) : jeu embarqué, paysage, plein écran immersif, écran allumé, icônes/démarrage, clé de debug commune.
- [x] Serveur multijoueur configurable dans l'appli (écran Multijoueur → Serveur de jeu, `localStorage lr_server`), liens d'invitation vers la page web du serveur.
- [x] `/.well-known/assetlinks.json` (variables `TWA_PACKAGE`, `TWA_SHA256`) pour la voie TWA ; test serveur.
- [x] GitHub Actions `android.yml` : APK de test à chaque push, pre-release optionnelle, .aab signé si secrets. (L'environnement de développement n'a pas accès au SDK Android : la construction se fait sur GitHub.)

## Non vérifié (à faire par un humain)
- Vrai téléphone (tactile, performances, plein écran, installation PWA), vrai réseau (latence réelle), audio au volume réel.
- Déploiement réel (Render, Cloudflare, VPS) : guides écrits, jamais exécutés depuis cet environnement (pas d'accès réseau sortant).
- Équilibre à 30 joueurs : les bots votent mal en masse (11 % village) — c'est le calibrage humain prévu, paramètres exposés.

## Architecture retenue (ne pas changer en route)
- `core/room.ts` : une partie = une `Room` (moteur `G` + `ZoneSim` par zone occupée par un humain). Autoritaire.
  Le client envoie des intentions, la Room valide ; chaque joueur a sa propre file de messages (vue filtrée).
- `core/zonesim.ts` : simulation détaillée d'une zone (collisions, bots visibles, animaux, récolte, réapparitions).
- `core/ai/` : IA des bots en cours de construction (`docs/AI_DESIGN.md`, plan au §16) ; `tests/ai.test.ts` vérifie l'absence de fuite d'information, `tests/ai-beliefs.test.ts` les croyances et les avantages, `tests/ai-social.test.ts` le tchat, `tests/ai-pack.test.ts` la meute, `tests/ai-mind.test.ts` les niveaux et personnalités (étapes 0 à 5 faites). `tests/ai-survive.test.ts` couvre l'étape 3 (`core/ai/survive/` : récolte et craft réels sur un stock partagé, retour avant la nuit, regroupement de nuit, combats selon le rapport de force). Depuis l'étape 3, les villageois groupés sont moins tués la nuit et les parties durent plus longtemps : les taux de victoire du niveau Normal, réglés avant, ne sont plus justes et l'équilibrage reste à faire avec de vrais joueurs (`survive.regroup` dans `core/ai/config/ai.json` coupe le regroupement).
- Solo = même Room, exécutée dans le navigateur (`client/src/host.ts` : LocalHost) ; multi = même protocole par WebSocket (RemoteHost).
- Le client garde un miroir `G` (forme proche de l'ancien `G`) pour que `ui.ts` change peu.
- Le serveur envoie le graphe des zones et le contenu de zone (arbres, minerais...) : le client ne les régénère pas (arrondis différents selon les navigateurs).
- SQLite via `node:sqlite` (Node >= 22.13), bcryptjs + TOTP maison (RFC 6238).

## Reste à faire
1. Finir le client (index.html, main.ts, lobby.ts), `npm run build`, test navigateur solo puis 2 navigateurs dans le même salon (`tests/e2e/browser.ts`).
2. Phase 5 : manifeste, icônes, service worker, Wake Lock, reprise d'arrière-plan, audio iOS.
3. Livraison : Dockerfile, docker-compose.yml, render.yaml, DEPLOY.md, README.md, ARCHITECTURE.md, DECISIONS.md, eslint, zip final.

## Rôles (décembre 2026)
- `docs/ROLES_DESIGN.md` : diagnostic des rôles actuels, nerfs proposés, catalogue (village et loups), sélection V1 et plan par lots. En attente de validation, aucun code changé.

## Commandes de test
- `npm test` (vitest : noyau, Room, serveur + admin) · `npm run sim` · `npm run test:e2e` (navigateurs puppeteer, demande google-chrome)
