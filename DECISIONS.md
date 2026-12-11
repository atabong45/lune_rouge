# DECISIONS — choix faits en autonomie

1. **TypeScript strict pour le neuf, `@ts-nocheck` pour l'hérité** : les modules V1 (data, world, rules, inv, rendu, interface) sont portés tels quels en modules ES et couverts par les tests ; les réécrire en TS strict aurait coûté des jours pour zéro gain de comportement. Les nouveaux modules (protocole, Room, ZoneSim, serveur, salons, admin, hôtes) sont en strict.
2. **Le contenu des zones est envoyé par le serveur** (pas régénéré chez le client) : seul moyen sûr d'éviter les divergences d'arrondi entre moteurs JS ; le terrain, lui, est régénéré depuis la graine (déterministe, et jamais vérifié par le serveur).
3. **Anti-triche par « crédit de déplacement »** : le serveur accepte la position annoncée tant qu'elle reste sous la distance permise par la vitesse maximale légale (effets compris), sinon il tronque et renvoie `fix`. Simple, tolérant à la latence, suffisant contre le speedhack.
4. **Reprise par bot** : 45 s d'absence (réglable dans l'admin) puis l'IA joue le personnage ; le joueur le récupère en revenant avec son jeton. En quittant volontairement le salon en cours de partie, le personnage passe au bot définitivement.
5. **SQLite via `node:sqlite`** (Node ≥ 22.13) : zéro dépendance native à compiler ; derrière une interface `Store` pour changer de base plus tard. Repli mémoire avec avertissement si le module manque.
6. **TOTP implémenté selon la RFC 6238** (vecteur de test officiel dans les tests) plutôt qu'une dépendance de plus ; bcryptjs (pur JS) pour le mot de passe.
7. **Un salon = un code de 6 caractères sans ambiguïté** (pas de 0/O, 1/I/L), unicité garantie par construction.
8. **Les règles de salon sont bornées par `makeCfg`** : l'admin fixe les valeurs par défaut, l'hôte ajuste, le moteur borne — personne ne peut créer un monde cassé (ex. jour plus court que le Conseil).
9. **`fillBots` + `botTarget`** : par défaut une partie est complétée à 8 joueurs par des bots (réglable 4–30), pour que 2 amis puissent jouer une vraie partie.
10. **Filtre de tchat minimal** (liste de motifs dans `server/lobbies.ts`, marqué comme à compléter) + signalements consultables dans l'admin ; pas de modération automatique au-delà.
11. **Pas de compte joueur** : un jeton aléatoire en localStorage identifie la session ; aucun e-mail collecté (l'admin, elle, a une vraie authentification).
12. **Le solo reste 100 % hors ligne** : la Room tourne dans le navigateur via `LocalHost`, même protocole que le réseau — une seule logique de jeu.
13. **Mode spectateur accéléré (×3) en solo seulement** : en ligne, le temps appartient au serveur.
14. **`?server=wss://…` dans l'URL** : permet d'héberger le client sur Cloudflare Pages et le serveur ailleurs sans reconstruire ; conservé dans les liens d'invitation.
15. **Équilibrage laissé aux réglages** (demande explicite) : les simulations vérifient seulement qu'aucune taille de partie ne se bloque ; le calibrage fin se fera avec de vrais joueurs via `/admin`.
