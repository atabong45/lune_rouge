# ANDROID — Lune Rouge sur téléphone (APK et Play Store)

Deux façons d'avoir Lune Rouge comme application Android. Les deux sont prêtes dans le dépôt.

| | **Capacitor** (dossier `android/`) | **TWA** (Trusted Web Activity) |
|---|---|---|
| Contenu | les fichiers du jeu sont **dans l'APK** | l'APK ouvre le **site** en plein écran (Chrome) |
| Solo sans internet | oui, dès la première ouverture | seulement après une première visite en ligne |
| Mise à jour du jeu | nouvelle version à publier | automatique (le site se met à jour) |
| Dépend de l'hébergement | seulement pour le multijoueur | pour tout (premier lancement compris) |

**Recommandation pour le Play Store : Capacitor.** Avec l'offre gratuite de Render, le serveur s'endort ; une TWA afficherait alors un écran d'attente d'une minute au lancement, alors que l'APK Capacitor ouvre le menu et le solo tout de suite. La TWA devient intéressante plus tard, avec un hébergement toujours allumé (VPS, voie A de DEPLOY.md).

## 1. L'APK de test (le plus simple : GitHub le construit)

Le fichier `.github/workflows/android.yml` construit l'APK à chaque push (le SDK Android est déjà installé sur les machines de GitHub).

1. Sur GitHub : onglet **Actions** → **Android** → la dernière exécution (coche verte) → en bas, **Artifacts** → `lune-rouge-apk-test` (un zip qui contient `lune-rouge-test.apk`).
2. Lien direct, à ouvrir depuis le téléphone : chaque push sur `main` met à jour **Releases → apk-test** (https://github.com/atabong45/lune_rouge/releases/tag/apk-test). Depuis une autre branche : **Actions → Android → Run workflow**, coche « Publier l'APK de test ».
3. Pour figer l'adresse du serveur dans l'APK : remplis le champ « server_url » au lancement manuel (`wss://lune-rouge.onrender.com/ws`), ou crée une fois pour toutes la variable de dépôt `LUNE_ROUGE_SERVER_URL` (Settings → Secrets and variables → Actions → Variables).

### Installer l'APK sur le téléphone
1. Télécharge `lune-rouge-test.apk` sur le téléphone (ou copie-le par câble / WhatsApp vers toi-même).
2. Ouvre le fichier. Android demande d'**autoriser l'installation d'applications inconnues** pour l'application qui l'ouvre (Chrome, Fichiers…) : accepte pour cette source.
3. Installe, puis ouvre **Lune Rouge**. Les APK suivants s'installent par-dessus (même clé de test), sans perdre ton pseudo.

### Choisir le serveur dans l'application
Écran **Multijoueur** → **Serveur de jeu** → tape `lune-rouge.onrender.com` (ou l'adresse de ton VPS) → **Enregistrer**. Pour un essai sur le Wi-Fi de la maison avec `npm start` sur ton PC : `http://192.168.x.x:8787`. Le solo n'a besoin d'aucun serveur.

## 2. Construire l'APK sur ton PC (facultatif)

Il faut Node 22, le JDK 21 et Android Studio (qui installe le SDK).

```bash
npm ci
VITE_SERVER_URL=wss://lune-rouge.onrender.com/ws npm run android:apk   # sans la variable : serveur choisi dans l'appli
# l'APK : android/app/build/outputs/apk/debug/app-debug.apk
npm run android:open    # ouvre le projet dans Android Studio (bouton ▶ pour lancer sur un téléphone branché)
```

Sous Windows (PowerShell) : `$env:VITE_SERVER_URL="wss://…/ws"; npm run android:sync`, puis `cd android` et `.\gradlew.bat assembleDebug`.

Ce que fait l'application en plus du site : paysage forcé, plein écran immersif (les barres réapparaissent d'un glissement depuis le bord), écran toujours allumé, icône et écran de démarrage aux couleurs du jeu, pas de service worker (inutile : tout est dans l'APK).

**Serveur avec `ALLOWED_ORIGINS`** : l'application se présente avec l'origine `https://localhost`. Si tu limites les origines, ajoute-la : `ALLOWED_ORIGINS=https://lune-rouge.onrender.com,https://localhost`.

## 3. Publier sur le Play Store (Capacitor)

1. **Compte développeur Google Play** : 25 $ une seule fois, pièce d'identité. Un compte **personnel** créé récemment doit faire un **test fermé avec au moins 12 testeurs pendant 14 jours** avant de pouvoir publier en production.
2. **Clé de publication** (à garder précieusement : sans elle, plus de mise à jour possible) :
   ```bash
   keytool -genkeypair -v -keystore lune-rouge-release.keystore -alias lunerouge -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 lune-rouge-release.keystore > keystore.txt      # contenu à coller dans un secret GitHub
   ```
   Sur GitHub, Settings → Secrets and variables → Actions → **New repository secret**, quatre secrets : `ANDROID_KEYSTORE_BASE64` (contenu de keystore.txt), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`lunerouge`), `ANDROID_KEY_PASSWORD`. Ne mets jamais le fichier `.keystore` dans le dépôt.
3. **Actions → Android → Run workflow**, coche « Construire aussi le .aab signé » (et remplis server_url). Récupère `lune-rouge-play-store-aab` dans Artifacts.
4. Dans la Play Console : crée l'application, envoie le `.aab` sur la piste **Test fermé**, invite tes 12 testeurs, remplis la fiche (description, captures en paysage, icône 512 px : `client/public/icons/icon-512.png`, politique de confidentialité, questionnaire de classification du contenu).
5. Le numéro de version augmente tout seul à chaque construction GitHub (`versionCode` = numéro d'exécution).

Nom du paquet : `io.github.atabong45.lunerouge` (dans `capacitor.config.ts` et `android/app/build.gradle`). On peut le changer **avant** le premier envoi au Play Store, jamais après.

## 4. La voie TWA (quand l'adresse HTTPS existe et reste allumée)

1. Va sur **pwabuilder.com**, colle l'adresse du jeu (`https://lune-rouge.onrender.com`), choisis **Android → Generate package** (Bubblewrap en ligne). Garde le même nom de paquet si tu abandonnes Capacitor, un autre sinon.
2. PWABuilder fournit l'APK/AAB, la clé de signature et un fichier `assetlinks.json`. Recopie depuis ce fichier le nom du paquet et l'empreinte SHA-256.
3. Sur le serveur (Render → Environment), ajoute :
   - `TWA_PACKAGE` = le nom du paquet
   - `TWA_SHA256` = l'empreinte (plusieurs séparées par des virgules ; ajoute aussi celle de « Play App Signing » affichée dans la Play Console)
4. Vérifie `https://lune-rouge.onrender.com/.well-known/assetlinks.json` : sans ce fichier, Android affiche une barre d'adresse en haut de l'application.

En ligne de commande, la même chose : `npx @bubblewrap/cli init --manifest https://lune-rouge.onrender.com/manifest.webmanifest` puis `npx @bubblewrap/cli build`.

## À vérifier sur un vrai téléphone
- Installation de l'APK, icône, écran de démarrage.
- Paysage et plein écran, encoche de la caméra (le jeu évite la zone de l'encoche).
- Son : il démarre au premier toucher (règle d'Android et d'iOS).
- Multijoueur : connexion au serveur, lien d'invitation (il pointe vers la page web du serveur, que les amis ouvrent dans leur navigateur).
- Bouton retour d'Android : il revient en arrière dans l'application ou la ferme.
