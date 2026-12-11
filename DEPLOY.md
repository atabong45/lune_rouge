# DEPLOY — mettre Lune Rouge en ligne

Le projet se déploie de deux façons. Dans les deux cas, le serveur Node sert à la fois le jeu (client), le WebSocket (`/ws`) et l'administration (`/admin`).

## Avant tout : préparer l'administration (optionnel mais recommandé)

```bash
npm ci
npm run admin:hash -- monidentifiant "un mot de passe long et solide"
```

La commande affiche trois variables (`ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`) et un lien `otpauth://` à enregistrer dans une application TOTP (Google Authenticator, Aegis, 2FAS…). Sans ces variables, le jeu marche mais `/admin` est désactivée.

## Voie A — un VPS Linux avec Docker (recommandée : toujours allumé, historique conservé)

1. Sur le VPS (Ubuntu/Debian avec Docker installé) :
   ```bash
   git clone <ton dépôt> lune-rouge && cd lune-rouge     # ou décompresse le zip
   cp /dev/null .env && nano .env                        # colle les 3 variables ADMIN_*, plus TRUST_PROXY=1
   docker compose up -d --build
   ```
   Le jeu écoute sur le port 8787 ; l'historique SQLite vit dans le volume `lr-data`.

2. Expose-le en HTTPS, au choix :
   - **Nginx + certbot** :
     ```nginx
     server {
       server_name jeu.mondomaine.fr;
       location / {
         proxy_pass http://127.0.0.1:8787;
         proxy_http_version 1.1;
         proxy_set_header Upgrade $http_upgrade;        # indispensable au WebSocket
         proxy_set_header Connection "upgrade";
         proxy_set_header X-Forwarded-For $remote_addr;
         proxy_set_header X-Forwarded-Proto https;
         proxy_read_timeout 300s;
       }
     }
     ```
     puis `certbot --nginx -d jeu.mondomaine.fr`.
   - **Cloudflare Tunnel** (aucun port à ouvrir) : `cloudflared tunnel create lune-rouge`, route `jeu.mondomaine.fr` vers `http://localhost:8787`. Les WebSockets passent par défaut.

3. Vérifie : `https://jeu.mondomaine.fr/healthz` doit répondre `{"ok":true,…}`, et `/admin` doit afficher la page de connexion.

## Voie B — gratuit : client sur Cloudflare Pages + serveur sur Render

État de l'offre gratuite en novembre 2026 : Render gratuit s'endort après 15 min d'inactivité (réveil ≈ 1 min) et n'a pas de disque persistant ; Railway n'offre qu'un crédit d'essai unique ; Fly.io et Koyeb n'ont plus de calcul gratuit ; Oracle Cloud « Always Free » offre encore une VM ARM (réduite à 2 cœurs/12 Go, carte bancaire exigée, machines inactives récupérables) — si tu l'obtiens, applique la voie A dessus.

1. **Serveur sur Render** : pousse le dépôt sur GitHub, « New + → Blueprint », choisis le dépôt (le fichier `render.yaml` est lu automatiquement), renseigne les 3 variables `ADMIN_*` dans l'interface. Note l'URL obtenue, p. ex. `https://lune-rouge.onrender.com`.
2. **Client sur Cloudflare Pages** (optionnel : le serveur Render sert déjà le client ; Pages évite surtout le temps de réveil pour le menu) :
   - Build command : `npm ci && npm run build:client` · Output : `dist/client`.
   - Les joueurs ouvrent `https://ton-projet.pages.dev/?server=wss://lune-rouge.onrender.com/ws` — le paramètre `?server=` est conservé dans les liens d'invitation. (Tu peux aussi figer l'adresse en construisant avec `VITE_SERVER_URL=wss://…/ws`.)
   - Dans Render, ajoute `ALLOWED_ORIGINS=https://ton-projet.pages.dev` pour n'accepter que ton client.
3. Limite connue : sur Render gratuit, la première personne qui arrive réveille le serveur (~1 min) et **une partie en cours est perdue si le serveur s'endort ou redémarre**. Correct pour des tests entre amis, pas pour des soirées sérieuses.

## Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | port d'écoute | `8787` |
| `DB_FILE` | fichier SQLite de l'historique (`:memory:off` = rien sur disque) | `lune-rouge.sqlite` |
| `CLIENT_DIR` | dossier du client construit | `dist/client` |
| `ADMIN_USER` / `ADMIN_PASSWORD_HASH` / `ADMIN_TOTP_SECRET` | administration (`npm run admin:hash`) | désactivée |
| `TRUST_PROXY` | `1` derrière Nginx/Cloudflare (adresses réelles des joueurs) | `0` |
| `ALLOWED_ORIGINS` | origines autorisées pour `/ws`, séparées par des virgules | toutes |

## Développement local

```bash
npm ci
npm run dev          # client sur http://localhost:5173, serveur sur :8787 (relayé)
npm test             # tests unitaires et d'intégration
npm run sim          # équilibre : parties simulées entre bots
npm run test:e2e     # navigateurs réels (nécessite Chrome/Chromium ; CHROME=/chemin si besoin)
npm run build && npm start   # version de production locale sur http://localhost:8787
```
