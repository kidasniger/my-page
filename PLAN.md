# PLAN — Appli grand public pour bot Facebook

> Nom du projet : **à choisir** (provisoire : `fb-bot`)
> Règle n°1 : **tout reste gratuit** (aucune carte bancaire).
> Dernière mise à jour : 2026-12-06 (point de départ propre : anciens dépôts conservés, dépôt `my-page` neuf)

---

## 1. Objectif

Une application Android (Kotlin, Jetpack Compose) où n'importe quel propriétaire de Page Facebook peut : (décision du 2026-12-22 : Kotlin au lieu de Flutter)

1. se connecter avec Facebook et choisir sa Page ;
2. activer un bot qui répond aux commentaires et aux messages Messenger ;
3. programmer des publications ;
4. voir des statistiques simples.

Chaque utilisateur a ses propres jetons et ses propres réglages, isolés des autres.

## 2. Architecture (100 % gratuite)

| Brique | Rôle | Offre |
|---|---|---|
| **GitHub (dépôt public)** | Code source, tests, compilation de l'APK, Releases, déploiements | Gratuit |
| **Firebase Spark** | **Connexion uniquement** (Authentication) + hébergement des pages légales | Gratuit, sans carte |
| **Cloudflare Workers** | Reçoit les webhooks Meta, répond, publie, chiffre les jetons, tâches planifiées (cron) | Gratuit |
| **Cloudflare D1** | Base de données SQL (utilisateurs, Pages, règles, statistiques) branchée directement au Worker | Gratuit |
| **Meta for Developers** | App Facebook Login, Pages API, Messenger, webhooks | Gratuit |

Flux principal :

```
Facebook (commentaire / message)
   → webhook HTTPS → Cloudflare Worker
   → vérifie la signature Meta
   → lit les règles de l'utilisateur dans D1
   → génère la réponse
   → répond via l'API Graph avec le jeton de la Page (déchiffré en mémoire)
```

Flux de l'appli :

```
Appli Android → connexion Google via Firebase Auth → jeton d'identité (ID token)
   → appel du Worker avec ce jeton → le Worker vérifie le jeton (clés publiques Google)
   → lit / écrit dans D1 uniquement les données de cet utilisateur
```

### Fonctionnement : des événements, pas une boucle

Le bot actuel (dépôt `facebook-manager`, conservé tel quel) interroge Facebook toutes les 60 secondes et tourne sans arrêt (avec un watchdog pour le relancer). Le nouveau système fonctionne à l'inverse : **Facebook prévient le Worker** quand il se passe quelque chose, le Worker traite l'événement en une fraction de seconde, puis s'endort. Aucun serveur à garder allumé, aucune boucle, aucun watchdog.

| | Ancien système | Nouveau système |
|---|---|---|
| Détection des commentaires | Lecture toutes les 60 s | Webhook envoyé par Facebook |
| Messenger | Lecture toutes les 120 s | Webhook envoyé par Facebook |
| Publications programmées | Boucle du workflow | Cron du Worker |
| Likes, statistiques, archives | Boucle du workflow | Crons du Worker (moins instantanés, bien moins coûteux) |
| Relance en cas de panne | Watchdog toutes les 5 min | Inutile : rien ne tourne en continu |
| Utilisateurs | Une seule Page | Autant de Pages que d'utilisateurs |

**1. Un commentaire arrive sur la Page d'un utilisateur**

```mermaid
sequenceDiagram
    participant FB as Facebook
    participant W as Worker Cloudflare
    participant D as D1
    FB->>W: Webhook (nouveau commentaire)
    W->>W: Vérifie la signature Meta
    W->>D: Lit la Page et les règles, contrôle l'anti-doublon
    W->>FB: Répond au commentaire (API Graph, jeton déchiffré)
    W->>D: Enregistre l'événement et met à jour le compteur du jour
    Note over W: Le Worker s'endort jusqu'au prochain événement
```

Les messages Messenger suivent le même chemin. Si l'utilisateur coupe son bot, le Worker ignore simplement les notifications de sa Page.

**2. L'utilisateur ouvre l'appli**

```mermaid
sequenceDiagram
    participant A as Appli Android
    participant F as Firebase Auth
    participant W as Worker Cloudflare
    participant D as D1
    A->>F: Connexion Facebook
    F-->>A: Jeton d'identité
    A->>W: Requête avec le jeton d'identité
    W->>W: Vérifie le jeton et en tire l'identifiant uid
    W->>D: Lit ou écrit les données de cet uid seulement
    W-->>A: Réponse
```

L'appli ne parle jamais directement à Facebook pour le bot, et ne voit jamais le jeton de Page.

**3. Ce qui n'arrive pas par notification : les tâches planifiées (cron)**

```mermaid
flowchart LR
    C[Cron du Worker] --> P[Publications programmées]
    C --> R[Rattrapage des commentaires manqués]
    C --> S[Statistiques périodiques et likes]
    C --> N[Purge quotidienne de la base]
```

Les fréquences exactes sont à définir en Phase 5 (une vérification toutes les minutes ou quelques minutes pour les publications programmées, un rattrapage régulier car Facebook peut perdre ou retarder une notification, une purge par jour). Chaque tâche démarre, travaille, puis s'arrête.

**Cas particulier : ta propre Page.** Elle deviendra un utilisateur comme les autres. Tant qu'elle n'est pas migrée, l'ancien bot continue de la gérer ; au moment de la migration, il faudra le couper pour éviter les doubles réponses (voir Phase 10).

**À savoir :** tant que l'app Meta est en mode Développement, les notifications ne concernent que les Pages des comptes ayant un rôle sur l'app (toi et tes testeurs). Pour les autres utilisateurs, il faut l'App Review et le mode Live (Phase 9).

### Pourquoi D1 plutôt que Firestore

- Plus d'écritures gratuites par jour (100 000 contre 20 000) et 5 Go de stockage.
- Accès direct depuis le Worker : pas de compte de service, pas d'appel externe à chaque requête.
- Un seul fournisseur pour le moteur et les données ; pas de mise en pause pour inactivité.

### Pourquoi pas GitHub Actions comme moteur du bot

Les conditions de GitHub interdisent d'utiliser Actions comme partie d'une application serverless et limitent l'usage au développement et au test. Un bot qui sert des inconnus en continu risque la suspension du compte. GitHub Actions est donc utilisé **uniquement** pour : tests, compilation, publication, déploiement.

### Règles de sécurité

- Aucun secret dans le dépôt public (ni jeton, ni clé, ni fichier de compte de service).
- Les jetons de Page des utilisateurs sont stockés **chiffrés** (AES-GCM) dans D1 ; la clé maître n'existe que dans les secrets du Worker.
- Le Worker vérifie la signature `X-Hub-Signature-256` de chaque webhook.
- Le Worker vérifie le jeton Firebase de chaque appel de l'appli ; **toute requête SQL est filtrée par `uid`** tiré du jeton vérifié (jamais d'un paramètre envoyé par l'appli).
- L'appli mobile ne voit jamais le jeton de Page en clair.

### Budget d'écritures D1 (limite gratuite : 100 000 lignes écrites / jour)

Quand la limite quotidienne est atteinte, **plus aucune requête n'est possible sur D1** (lectures comprises) jusqu'à minuit UTC. Règles de conception :

- Pas de journal détaillé par événement : des **compteurs agrégés par jour** (une ligne mise à jour, pas une ligne par réponse).
- N'indexer que le nécessaire (chaque index ajoute une écriture).
- Table anti-doublon purgée chaque jour.
- Limiteur de débit par utilisateur dans le Worker.
- Alerte interne à 70 % du budget (compteur global).
- Ordre de grandeur à mesurer en bêta : une réponse automatique coûte environ 3 à 4 lignes écrites.

---

## 3. Phases

Légende : `[ ]` à faire · `[x]` fait

### Phase 0 — Point de départ propre (anciens dépôts conservés)

Décision du 2026-12-06 : **on ne supprime rien**. Les dépôts `facebook-manager` et `facebook-data` restent tels quels (l'ancien bot continue de gérer ta Page). Le nouveau projet est complètement séparé.

- [x] 0.1 Dépôt `my-page` recréé neuf pour le nouveau projet
- [ ] 0.2 Vérifier que `my-page` est **public** (Settings > General) pour garder GitHub Actions gratuit
- [ ] 0.3 Ne rien réutiliser de l'ancien système : nouveau projet Firebase, **nouvelle app Meta** (pas « KiDas Manager »), nouveaux secrets ; ne copier aucun jeton ni fichier de secrets de l'ancien système
- [ ] 0.4 Laisser l'ancien bot tel quel jusqu'à la migration de ta Page (Phase 10)

### Phase 1 — Fondations

- [ ] 1.1 Choisir le **nom** du projet et un logo provisoire (le dépôt pourra être renommé ; GitHub redirige l'ancienne adresse)
- [ ] 1.2 Créer l'arborescence au fil des phases (les dossiers vides ne sont pas suivis par Git) :
  ```
  /android      Application Android (Kotlin, Jetpack Compose)
  /worker       Cloudflare Worker (JavaScript/TypeScript)
  /worker/migrations   fichiers SQL de la base D1
  /firebase     firebase.json, pages légales (Authentication + Hosting seulement)
  /docs         notes, schémas (PLAN.md est à la racine)
  /.github/workflows
  ```
- [x] 1.3 Créer le projet **Firebase** (plan Spark, ne lier aucune facturation)
- [x] 1.4 Créer le compte **Cloudflare** gratuit
- [x] 1.5 Créer la nouvelle app **Meta** (mode Développement) avec une **Page de test** (pas ta vraie Page)
- [x] 1.6 `README.md` et `.gitignore` écrits (exclusion de `.env`, `.dev.vars`, `*.keystore`, `service-account*.json`)

### Phase 2 — Firebase (connexion + hébergement)

- [x] 2.1 Activer Authentication : fournisseur **Google** activé. Le fournisseur Facebook de Firebase est incompatible avec Facebook Login for Business (testé le 2026-12-06 : erreur « au moins une permission supportée »). La connexion de la Page Facebook se fera séparément, via le flux Meta géré par le Worker (plan B)
- [ ] 2.2 Configurer Hosting : page d'accueil, politique de confidentialité, conditions d'utilisation, page de suppression des données
- [ ] 2.3 Ne pas activer Firestore (la base de données est D1)

### Phase 3 — Cloudflare D1 (base de données)

- [ ] 3.1 Créer la base D1 et la lier au Worker (`wrangler.toml`)
- [ ] 3.2 Écrire la première migration SQL :
  - `users(uid PK, created_at)`
  - `pages(page_id PK, uid, name, token_enc, token_iv, bot_enabled, created_at)` — index sur `uid`
  - `rules(id PK, uid, page_id, keyword, reply, active)`
  - `processed_events(event_id PK, page_id, created_at)` — anti-doublon, purge quotidienne
  - `stats_daily(uid, page_id, day, replies, messages)` — une ligne par jour et par Page
  - `scheduled_posts(id PK, uid, page_id, run_at, content, status)`
- [ ] 3.3 Couche d'accès qui impose le filtre `uid` sur toutes les requêtes
- [ ] 3.4 Purge quotidienne (cron) des événements anciens
- [ ] 3.5 Vérifier les options de sauvegarde / restauration de D1 sur le plan gratuit et prévoir un export régulier
- [ ] 3.6 Suivre les compteurs de lignes lues/écrites (budget d'écritures, section 2)

### Phase 4 — Meta for Developers

- [x] 4.1 Ajouter les produits : Facebook Login, Webhooks, Messenger
- [x] 4.2 Configurer le webhook (URL du Worker, jeton de vérification)
- [x] 4.3 S'abonner aux champs de la Page : `feed` (commentaires), `messages`
- [ ] 4.4 Lister les permissions nécessaires et les justifier une par une (utile pour l'App Review) :
  `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_messaging`
- [ ] 4.5 Ajouter des testeurs (rôles de l'app) et valider le tout en mode Développement

### Phase 5 — Cloudflare Worker (moteur du bot)

- [x] 5.1 `GET /webhook` : vérification Meta (`hub.challenge`)
- [x] 5.2 `POST /webhook` : contrôle de signature, réponse rapide `200`
- [ ] 5.3 Vérification du jeton Firebase (signature RS256 avec les clés publiques de Google) pour les appels de l'appli
- [ ] 5.4 Module de chiffrement/déchiffrement des jetons (AES-GCM, clé en secret du Worker)
- [ ] 5.5 Gestion des commentaires : lecture des règles dans D1 → réponse → anti-doublon
- [ ] 5.6 Gestion de Messenger : respect de la fenêtre de 24 h et des règles de la plateforme
- [ ] 5.7 Cron Trigger : publications programmées et purge
- [ ] 5.8 Endpoint d'enregistrement d'une Page (échange du jeton court contre un jeton de Page longue durée, puis chiffrement et stockage dans D1)
- [ ] 5.9 Endpoint de suppression des données (exigé par Meta)
- [ ] 5.10 Limiteur de débit par utilisateur pour rester dans les quotas gratuits
- [ ] 5.11 **Mesurer le temps CPU** (limite gratuite : 10 ms par appel) sur signature, chiffrement et vérification de jeton ; optimiser si besoin
- [ ] 5.12 Tests unitaires (signature, chiffrement, règles, filtre `uid`)

### Phase 6 — Logique du bot

- [ ] 6.1 Moteur de règles v1 : mots-clés, réponses modèles, horaires, liste d'exclusion
- [ ] 6.2 Réponses de secours et limite de réponses par heure (anti-spam, protège la Page)
- [ ] 6.3 Modèles de réponses prêts à l'emploi (FR / EN)
- [ ] 6.4 **Option IA** (plus tard) : brancher un service d'IA avec offre gratuite ; vérifier ses limites et ses conditions avant de s'engager

### Phase 7 — Appli Android (Kotlin, Jetpack Compose)

- [x] 7.1 Squelette (2026-12-22) : thème bleu clair/sombre, connexion Google (Credential Manager + Firebase Auth), écran « Mes Pages », carte « Mise à jour ». Le dossier est `android/` (package `com.kidas.mypage`)
- [x] 7.8 Mécanisme de mise à jour repris de MusicPro (2026-12-22) : vérification de la dernière Release GitHub au démarrage et à la demande, comparaison de version (`1.0-bN`), téléchargement avec progression dans le cache, installation via FileProvider ; voir `updater/AppUpdateManager.kt`
- [ ] 7.2 Connexion des Pages Facebook via le flux Meta du Worker (fait côté écran : bouton « Connecter une Page » ; à valider en réel)
- [ ] 7.3 Écran « Mes Pages » : activer ou couper le bot (aujourd'hui lecture seule)
- [ ] 7.4 Écran « Règles » : créer, modifier, tester une règle
- [ ] 7.5 Écran « Publications » : composer, programmer
- [ ] 7.6 Écran « Statistiques » : réponses envoyées, messages reçus (depuis `stats_daily`)
- [ ] 7.7 Écran « Réglages » : langue, thème, suppression du compte et des données

### Phase 8 — CI/CD (GitHub Actions, usage autorisé)

- [ ] 8.1 `tests.yml` : analyse + tests Worker (et tests unitaires de l'appli quand il y en aura) à chaque push
- [x] 8.2 `build-release.yml` (2026-12-22) : APK signé + somme SHA-256 + Release GitHub automatique à chaque push sur `main` (version `1.0-b<run_number>`, tag `v1.0-b<run_number>`, notes tirées du corps du commit ; secrets : `KEYSTORE_BASE64`, `STORE_PASSWORD`, `KEY_PASSWORD`, `GOOGLE_SERVICES_B64` — le mécanisme est celui de MusicPro)
- [ ] 8.3 `deploy-worker.yml` : déploiement avec Wrangler et migrations D1 (secret : jeton d'API Cloudflare)
- [ ] 8.4 `deploy-firebase.yml` : déploiement de l'hébergement
- [ ] 8.5 Protéger la branche `main` ; aucun workflow planifié qui fait tourner le bot

### Phase 9 — Conformité Meta (long, à lancer tôt)

- [ ] 9.1 Politique de confidentialité et conditions d'utilisation en ligne (Hosting)
- [ ] 9.2 URL de suppression des données fonctionnelle
- [ ] 9.3 Icône, description, catégorie de l'app
- [ ] 9.4 Vérification d'entreprise (selon les exigences actuelles de Meta ; à vérifier au moment de la demande)
- [ ] 9.5 Vidéos de démonstration pour chaque permission demandée
- [ ] 9.6 Soumission de l'App Review ; corrections selon les retours (prévoir plusieurs aller-retours)

### Phase 10 — Bêta fermée

- [ ] 10.1 Avant de connecter ta vraie Page au nouveau bot : **couper l'ancien** (`GLM_LIVE=off` dans `facebook-manager`) pour éviter deux bots qui répondent aux mêmes commentaires
- [ ] 10.2 Inviter 5 à 10 testeurs avec leurs Pages
- [ ] 10.3 Suivre les erreurs, le budget d'écritures D1 et les requêtes du Worker
- [ ] 10.4 Corriger, puis geler une version stable

### Phase 11 — Lancement

- [ ] 11.1 Passer l'app Meta en mode **Live** après validation
- [ ] 11.2 Publier l'APK (Releases ; Play Store plus tard : l'inscription développeur est payante, donc hors budget zéro pour l'instant)
- [ ] 11.3 Page de présentation et tutoriel vidéo
- [ ] 11.4 Mettre en place l'alerte quand le budget d'écritures D1 ou les requêtes du Worker atteignent 70 %

---

## 4. Risques et parades

| Risque | Parade |
|---|---|
| Refus de l'App Review | Demander le minimum de permissions, vidéos claires, politique de confidentialité complète |
| Limite d'écritures D1 atteinte (blocage total de la base jusqu'à minuit UTC) | Compteurs agrégés, peu d'index, limiteur de débit, alerte à 70 %, mesure en bêta |
| Limite de 10 ms de CPU par appel du Worker | Mesure dès la Phase 5, code léger, déléguer le travail lourd à des opérations natives (WebCrypto) |
| Fuite de jetons | Chiffrement, aucun secret dans le dépôt, révocation en un clic dans l'appli |
| Un utilisateur accède aux données d'un autre | `uid` toujours tiré du jeton vérifié, tests dédiés |
| Spam ou blocage de Pages par Meta | Plafond de réponses par heure, délais aléatoires, exclusions |
| Deux bots (ancien et nouveau) répondent à la même Page | Tests sur une Page de test ; couper l'ancien bot avant de migrer ta vraie Page |
| Conditions des services gratuits qui changent | Relire les conditions et les quotas avant chaque phase importante |

## 5. Décisions

**Prises**

- [x] Tout gratuit, sans carte bancaire
- [x] GitHub public pour le code et le CI/CD, pas comme moteur du bot
- [x] Cloudflare Workers pour le moteur, **D1 pour la base de données** (Firestore abandonné)
- [x] Firebase Spark uniquement pour la connexion et l'hébergement
- [x] Anciens dépôts (`facebook-manager`, `facebook-data`) conservés tels quels ; nouveau projet dans `my-page` recréé neuf
- [x] Application en **Kotlin (Jetpack Compose)** au lieu de Flutter, dans `android/` (décision du 2026-12-22) ; mécanisme de mise à jour repris de MusicPro : vérification des Releases GitHub au démarrage, téléchargement avec progression, installation, Release créée automatiquement par `build-release.yml`

**Ouvertes**

- [ ] Nom du projet et logo
- [ ] Langues au lancement (FR seul ou FR + EN)
- [ ] IA : oui / non dans la v1
- [ ] Distribution : APK seul au début, ou Play Store plus tard

## 6. Prochaine action

**Phase 0.2 puis Phase 1** : vérifier que `my-page` est public, choisir le nom du projet, puis créer le projet Firebase, le compte Cloudflare et la nouvelle app Meta.
