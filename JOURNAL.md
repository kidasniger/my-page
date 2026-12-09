# JOURNAL ET PASSATION - My Page

Ce fichier permet de reprendre le projet avec n'importe quelle IA ou personne.
Il est mis a jour apres CHAQUE etape (voir "Regle de mise a jour" en bas).
AUCUN secret ici : jamais de jeton, cle API, mot de passe ou cle secrete (depot public).

---

## 1. Consignes pour l'assistant (IA)

- Repondre toujours en francais, simplement, UNE etape a la fois.
- Donner des commandes PowerShell (Windows) pretes a copier.
- Uniquement des services gratuits (pas de carte bancaire).
- Ne JAMAIS demander un secret (jeton, cle API, cle secrete) : ils sont dans les secrets Cloudflare, saisis par le proprietaire lui-meme avec `npx wrangler secret put NOM`.
- Pour verifier quelque chose : demander une capture d'ecran ou le resultat d'une commande.
- Ne rien publier ni deployer sans le dire au proprietaire.
- Lire un fichier avant de le modifier. Pour modifier un fichier existant : sauvegarde dans le dossier personnel, remplacement verifie (le texte a remplacer doit exister exactement 1 fois), puis `git diff` et `node --test`.
- Dire clairement s'il faut commit / push / deployer.

## 2. Le projet

Appli Android (Flutter) + Worker Cloudflare + base D1 + Firebase (projet "my-page-facebook") qui repond automatiquement aux commentaires d'une Page Facebook.

- Depot : github.com/kidasniger/my-page (dossier `worker/`). Local : `C:\Users\kidas\my-page\worker`.
- Worker : https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev (nom : my-page-worker).
- Routes : GET/POST `/webhook` (signature X-Hub-Signature-256 verifiee, 403 sinon), `/pages/connect`, `/auth/facebook/callback`, `/pages`, `/privacy`.
- Fichiers `worker/src/` : index.js (fetch + scheduled), bot.js (handleFeedChange, processWebhook, withName), poll.js (sondage Cron), ai.js (Z.ai GLM-4.7-Flash), facebook.js (Graph API), crypto.js (jetons de Page chiffres AES-GCM), connect.js, firebase.js, state.js, privacy.js.
- Tests : `node --test` dans `worker/` (69 tests, tous OK au 2026-12-09).
- D1 "my-page-db" : tables `pages` (uid, page_id, name, token_enc, token_iv, bot_enabled, ai_enabled, ai_instructions, ai_daily_cap), `rules` (uid, page_id, keyword, reply, active), `stats_daily` (uid, page_id, day, replies, messages, ai_replies), `processed_events` (event_id, page_id, created_at = anti-doublon).
- Secrets Cloudflare (noms seulement) : VERIFY_TOKEN, META_APP_SECRET, TOKEN_KEY, STATE_KEY, META_APP_ID, ZAI_API_KEY.
- Variables `wrangler.toml` : FIREBASE_PROJECT_ID, PUBLIC_URL, FB_CONFIG_ID, GRAPH_VERSION=v27.0, REPLY_ALL=on.
- Cron : `* * * * *` (toutes les minutes).

### Deploiement en une commande

```powershell
cd $HOME\my-page; git pull; cd worker; node --test; if ($?) { npx wrangler deploy }
```

Repondre Y a la difference de configuration. Les migrations D1 ont ete appliquees a la main (0001 et 0002) : NE PAS utiliser `migrations apply`. Pour changer la base : SQL colle dans la console D1 de Cloudflare, ou
`npx wrangler d1 execute my-page-db --remote --command "..."`.

### Bot de reference

Depot kidasniger/facebook-manager (Python, GitHub Actions, workflow glm-live.yml, scripts/glm_boucle.py, glm_manager.py, comment_store.py). Boucle de 60 s : repond a CHAQUE commentaire avec GLM, sous le commentaire racine (prenom ajoute pour une sous-reponse), verifie que la reponse est visible, anti-doublons, ne repond jamais a la Page elle-meme, reponse de remplacement si l'IA est invalide, ton/longueur reglables, mots interdits, heures de silence, likes automatiques, Messenger, file "a traiter", pause selon le quota Facebook. My Page doit avoir le MEME fonctionnement.

## 3. Limites connues

- Le Cron ne descend pas sous 1 minute.
- Sondage : fenetre de 3 h, 15 commentaires examines et 5 reponses par passage maximum (limite de sous-requetes du forfait gratuit).
- App Meta "My Page" non publiee : Meta n'envoie aucun webhook reel (seulement les tests du tableau de bord), d'ou le sondage Cron. Les Pages d'autres utilisateurs ne peuvent pas etre connectees tant que l'app n'a pas l'acces avance.
- Si une reponse n'est pas confirmee visible : "unverified", pas de nouvel essai (le commentaire reste dans processed_events).
- Le validateur rejette liens, hashtags, @, nombres de 4 chiffres ou plus, et des mots comme "gratuit", "offre", "whatsapp", "contactez" : la reponse devient un remerciement generique.
- Ne JAMAIS connecter la meme Page a My Page ET a facebook-manager (double reponse).

---

## 4. Etat actuel (mis a jour le 2026-12-09)

Fonctionne :
- Worker deploye, webhook verifie par Meta, signature OK.
- Mode REPLY_ALL=on : reponse a tous les commentaires et sous-reponses, prenom, contexte, remerciement de remplacement, verification de visibilite, "page_replied". Les regles a mots-cles restent prioritaires.
- Sondage Cron toutes les minutes (poll.js).
- Page de test "My Page" (page_id 1489320644265977) : bot_enabled=1, ai_enabled=1, ai_daily_cap=1000, regle "prix".
- IA validee en reel : commentaire sans mot-cle, sous-reponse publiee sous le commentaire racine avec le prenom.
- Journaux Cloudflare (Observability) : 121 requetes reussies, 0 erreur sur la periode examinee.

Apps Meta :
- "My Page" (identifiant 1136319609314042) : "Non publiee", bouton Publier grise. Page Publier : bloc "Verification de l'entreprise" (Demarrer la verification). Configuration Facebook Login for Business "Gestion des Pages", identifiant 2996441547421220 (c'est celle que le Worker utilise aujourd'hui via FB_CONFIG_ID).
- "KI DAS Manager" : deja "Publiee", memes cas d'utilisation, aucun bloc de verification affiche. Configuration "Gestion des Pages" CREEE le 2026-12-09, identifiant 1917775029603328 (identique a celle de "My Page" : variante General, token d'acces utilisateur, 8 autorisations). Pas encore branchee au Worker.

Prochaine etape : cote Meta, dans "KI DAS Manager", ajouter l'URL de retour OAuth du Worker (`/auth/facebook/callback`) puis configurer le webhook ; ensuite cote Worker, changer FB_CONFIG_ID, META_APP_ID, META_APP_SECRET et deployer.

## 5. Plan de migration envisage (rien n'est supprime avant la fin)

1. FAIT : configuration Facebook Login for Business creee dans "KI DAS Manager" avec les memes autorisations que celle de "My Page".
2. Brancher le Worker sur cette app : URL de retour OAuth et webhook (champs feed et messages) cote Meta ; secrets META_APP_ID et META_APP_SECRET (saisis par le proprietaire), FB_CONFIG_ID=1917775029603328 dans `wrangler.toml`, VERIFY_TOKEN identique cote Meta ; deploiement ; reconnecter la Page de test via /pages/connect et la tester.
3. Porter les fonctions restantes de facebook-manager dans le Worker : likes automatiques, Messenger, heures de silence, mots interdits, ton et longueur, file "a traiter", pause selon le quota Facebook (en-tetes X-Business-Use-Case-Usage), publications programmees.
4. Basculer la vraie Page : desactiver d'abord le workflow glm-live.yml, puis la connecter au Worker (jamais les deux en meme temps).
5. Archiver (pas supprimer) facebook-manager ; supprimer l'ancienne app Meta "My Page" ; renommer l'app conservee en "My Page".
6. Cote appli Flutter : ecrans de reglages (bot, regles, IA, statistiques) relies au Worker avec connexion Firebase. L'ancienne appli "KI DAS Controle" pilote facebook-manager via l'API GitHub : ses appels devront etre reecrits pour le Worker.

Note : l'acces avance (Controle app) pour lire les Pages de personnes SANS role dans l'app reste necessaire pour un usage public, et demande en general la verification de l'entreprise.

Reglages prevus dans D1 (SQL pas encore execute, en attente de la migration) :
`ALTER TABLE pages ADD COLUMN` : ai_tone TEXT DEFAULT 'chaleureux', ai_max_len INTEGER DEFAULT 200, banned_words TEXT DEFAULT '', quiet_start INTEGER, quiet_end INTEGER, tz_offset INTEGER DEFAULT 1.

---

## 6. Rapports d'etapes

Format de chaque rapport : date, etape, ce qui a ete fait (commandes), resultat, difficultes rencontrees, decision, suite.

### 2026-12-09 - Activation de l'IA sur la Page de test
- Fait : `UPDATE pages SET ai_enabled = 1, ai_daily_cap = 1000 WHERE page_id = '1489320644265977'` via `npx wrangler d1 execute my-page-db --remote --command ...`, puis verification par SELECT.
- Resultat : ai_enabled=1, ai_daily_cap=1000, bot_enabled=1.
- Difficulte : la commande SQL avait d'abord ete collee par erreur directement dans PowerShell (SQL a passer dans `--command`).

### 2026-12-09 - Test (a) : commentaire sans mot-cle
- Fait : commentaire "Bonjour, super initiative, bonne continuation !" sur la Page de test.
- Resultat : reponse personnalisee de l'IA avec le prenom, environ 1 minute apres.

### 2026-12-09 - Test (b) : sous-reponse
- Fait : sous-reponse "Vous publiez a quelle frequence ?" sous un commentaire.
- Resultat : reponse publiee sous le commentaire racine avec le prenom, contexte pris en compte.
- Difficulte : doublon de prenom, "Aboubacar, salut Aboubacar !" (le Worker ajoutait le prenom alors que l'IA l'avait deja ecrit au milieu de la phrase).

### 2026-12-09 - Correctif withName (doublon de prenom)
- Cause : `withName` (worker/src/bot.js) ne verifiait que `startsWith(prenom)`.
- Fait : remplacement par un test de mot entier, insensible a la casse, n'importe ou dans la reponse (regex Unicode `\p{L}`). Sauvegarde, remplacement verifie (1 occurrence), `git diff`, `node --test` : 69 tests OK. Commit, push et `npx wrangler deploy`.
- Resultat : nouvelle reponse "Merci beaucoup, Aboubacar ! C'est un plaisir de te lire." (prenom une seule fois).
- Piste ouverte : ajouter un test automatique pour ce cas (prenom au milieu de la reponse).

### 2026-12-09 - Test (c) : journaux Cloudflare
- Fait : lecture de Workers > my-page-worker > Observability.
- Resultat : 121 reussites, 0 erreur ; lignes `sondage []` chaque minute (rien de nouveau a traiter). Les pics correspondent aux commentaires de test. La recherche "reponse non confirmee" n'a pas ete faite explicitement.

### 2026-12-09 - Verification de l'entreprise Meta (analyse)
- Constat : l'app "My Page" affiche "Verification de l'entreprise - Demarrer la verification" ; la fenetre propose seulement le portfolio "Humble Man 2.0" (non verifie) ou d'en creer un. Le texte parle d'une verification "en tant qu'entite professionnelle, organisation ou en tant que personne".
- Le proprietaire n'a pas d'entreprise enregistree (RCCM, NIF ou equivalent). Rien n'a ete envoye a Meta.
- Observation : l'autre app, "KI DAS Manager", est deja publiee et n'affiche pas ce bloc. La raison n'est pas determinee.
- Decision : ne pas poursuivre la verification pour l'instant ; reutiliser l'app publiee.

### 2026-12-09 - Releve de la configuration de "My Page"
- Constat : "KI DAS Manager" n'avait aucune configuration Facebook Login for Business. "My Page" a une configuration "Gestion des Pages" : variante General, token d'acces utilisateur, autorisations pages_manage_engagement, pages_manage_metadata, pages_manage_posts, pages_messaging, pages_read_engagement, pages_read_user_content, pages_show_list, read_insights.
- Note Meta : au niveau d'acces standard, ces autorisations ne sont requises que des personnes ayant un role dans l'application.

### 2026-12-09 - Creation de la configuration dans "KI DAS Manager"
- Fait : Facebook Login for Business > Configurations > Creer la configuration, avec les memes valeurs que "My Page". A l'ecran "Products", la case "API Conversions avec Meta" a ete laissee decochee (publicite, inutile ici).
- Resultat : configuration "Gestion des Pages" creee, identifiant 1917775029603328, 8 autorisations identiques (verifie sur capture).
- Difficultes : aucune.
- Suite : etape 2 du plan (URL de retour OAuth, webhook, puis secrets et FB_CONFIG_ID cote Worker).

---

## 7. Regle de mise a jour (pour toute IA qui reprend)

Apres CHAQUE etape ou modification :
1. Ajouter un rapport a la section 6 (date, ce qui a ete fait, resultat, difficultes, decision, suite).
2. Mettre a jour la section 4 (etat actuel) et la section 5 (plan) si elles changent.
3. Ne jamais ecrire de secret. Les identifiants publics (page_id, id d'app, id de configuration, nom de projet) sont acceptables.
4. Commit et push de ce fichier avec le reste, puis le dire au proprietaire.
