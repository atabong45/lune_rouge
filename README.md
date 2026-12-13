# 🌕 Lune Rouge

Loup-garou + survie/craft en 3D (stickmen), pensé pour téléphone en mode paysage. Solo contre des bots hors ligne, ou multijoueur par salons : un joueur crée un salon, règle le monde, partage un lien, et lance la partie — les places vides sont tenues par des bots.

- **Jouer** : `npm ci && npm run build && npm start` → http://localhost:8787 (dev : `npm run dev`).
- **Déployer** : voir `DEPLOY.md`. **Android (APK, Play Store)** : voir `ANDROID.md`. **Architecture** : voir `ARCHITECTURE.md`. **Choix faits en route** : `DECISIONS.md`. **État d'avancement** : `HANDOFF.md`.

## Les dossiers

```
core/      moteur partagé client/serveur, sans DOM : données (config/*.json), effets, monde procédural,
           règles (phases, Conseil, IA des bots), inventaire, rôles, ZoneSim (simulation d'une zone), Room (une partie)
shared/    protocole client <-> serveur : types des messages + validation stricte des entrées
client/    la PWA : rendu Three.js, audio synthétisé, interface, hôtes (LocalHost solo / Net en ligne), salons
server/    serveur Node : HTTP + WebSocket, salons, SQLite (node:sqlite), admin (bcrypt + TOTP)
tests/     vitest (noyau, Room, serveur/admin) + tests/e2e/browser.ts (vrais navigateurs)
android/   application Android Capacitor (le client embarqué ; construite par .github/workflows/android.yml)
tools/     sim.ts (équilibre en ligne de commande), admin-hash.ts, icons.py, zip.sh
```

Principe central : **le client n'a aucune autorité**. Il envoie des intentions (`{t:'atk'}`, `{t:'craft'}`…), la `Room` valide tout (vitesse, portée, recharges, coûts) et chaque joueur reçoit **sa propre vue** — les rôles des autres et le canal de la meute ne quittent jamais le serveur. Le solo fait tourner la même `Room` dans le navigateur, donc une seule logique de jeu à maintenir.

## Ajouter du contenu

- **Un effet** : une entrée dans `core/config/effects.json` (`defs`, et `passives` pour l'accorder automatiquement selon rôle/forme/phase). Il apparaît tout seul dans le HUD et le réseau.
- **Un rôle** : `registerRole({ id, name, camp, icon, desc, quota, passives, hooks })` (voir `core/roles.ts`) — exemple complet dans `tests/core.test.ts` (« Colosse »). Les crochets disponibles : `nightStart`, `dayStart`, `death`.
- **Un minerai / une recette** : `core/config/ores.json` et `core/config/recipes.json` (quantités, dureté, tables par biome) ; `core/config/balance.json` tient PV, dégâts, cadences et bornes des règles de salon.
- **Un message du protocole** : le type dans `shared/protocol.ts` **et son cas dans `validateClientMsg`** (rien n'entre sans validation), puis son traitement dans `Room.intent()` et, côté client, l'envoi dans `client/src/play.ts`/`ui.ts`.

## Réglage de l'équilibre

`npm run sim -- 300 8,12 wolfRatio=0.3 foodHeal=1.5` joue 300 parties par taille et affiche le taux de victoire du village. Les mêmes clés sont réglables par salon (écran de création) et par défaut dans `/admin`.
