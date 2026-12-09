# JOURNAL ET PASSATION - My Page

Ce fichier permet de reprendre le projet avec n'importe quelle IA ou personne.
Il est mis a jour apres CHAQUE etape (voir "Regle de mise a jour" en bas).
AUCUN secret ici : jamais de jeton, cle API, mot de passe ou cle secrete (depot public).

---

## 1. Consignes pour l'assistant (IA)

- Repondre toujours en francais, simplement, UNE etape a la fois.
- Donner des commandes PowerShell (Windows) pretes a copier. Rappeler de copier seulement le contenu du bloc, sans les lignes commencant par `PS C:\`.
- Uniquement des services gratuits (pas de carte bancaire).
- Ne JAMAIS demander un secret (jeton, cle API, cle secrete) : ils sont dans les secrets Cloudflare, saisis par le proprietaire lui-meme. Methode qui marche : copier la valeur dans le presse-papiers puis `Get-Clipboard | npx wrangler secret put NOM` (la saisie interactive de `wrangler secret put` a ete annulee une fois). Toujours se placer dans `$HOME\my-page\worker` avant wrangler.
- Pour verifier quelque chose : demander une capture d'ecran ou le resultat d'une commande. Pour suivre le Worker en direct : `npx wrangler tail --format pretty` (la liste Observability est noyee par les lignes du Cron).
- Ne rien publier ni deployer sans le dire au proprietaire.
- Lire un fichier avant de le modifier. Pour modifier un fichier existant : sauvegarde dans le dossier personnel, remplacement verifie (le texte a remplacer doit exister exactement 1 fois), puis `git diff` et `node --test`.
- Dire clairement s'il faut commit / push / deployer. Utiliser `git pull --rebase` avant `git push` (JOURNAL.md est aussi modifie directement sur GitHub par l'assistant).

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
- Acces avance (Controle app) absent : les Pages de personnes SANS role dans l'app Meta ne peuvent pas etre connectees ; demande en general la verification de l'entreprise (le proprietaire n'a pas d'entreprise enregistree).
- Si une reponse n'est pas confirmee visible : "unverified", pas de nouvel essai (le commentaire reste dans processed_events).
- Le validateur rejette liens, hashtags, @, nombres de 4 chiffres ou plus, et des mots comme "gratuit", "offre", "whatsapp", "contactez" : la reponse devient un remerciement generique.
- Ne JAMAIS connecter la meme Page a My Page ET a facebook-manager (double reponse).

---

## 4. Etat actuel (mis a jour le 2026-12-09, 21h50)

Fonctionne :
- Worker deploye (version 77956930 apres le changement d'app), sondage Cron OK (`sondage []` chaque minute, sans erreur).
- Mode REPLY_ALL=on : reponse a tous les commentaires et sous-reponses, prenom (sans doublon), contexte, remerciement de remplacement, verification de visibilite, "page_replied". Les regles a mots-cles restent prioritaires.
- Page de test "My Page" (page_id 1489320644265977) : bot_enabled=1, ai_enabled=1, ai_daily_cap=1000, regle "prix". Son jeton chiffre vient encore de l'ANCIENNE app Meta "My Page" et fonctionne toujours pour le sondage.
- Le Worker est maintenant branche sur l'app Meta publiee "KI DAS Manager" : META_APP_ID, META_APP_SECRET et VERIFY_TOKEN (nouveau) mis a jour, FB_CONFIG_ID=1917775029603328.
- Webhook de "KI DAS Manager" (produit Page) : URL de rappel = `/webhook` du Worker, verification acceptee, abonne au champ `feed` ; un test Meta envoye depuis le tableau de bord a recu une reponse OK (journal : `webhook traite ["ignored"]`, normal pour un test). La signature avec la nouvelle cle secrete est donc validee.

Apps Meta :
- "KI DAS Manager" : deja "Publiee". Configuration Facebook Login for Business "Gestion des Pages" identifiant 1917775029603328 (variante General, token d'acces utilisateur, 8 autorisations : pages_manage_engagement, pages_manage_metadata, pages_manage_posts, pages_messaging, pages_read_engagement, pages_read_user_content, pages_show_list, read_insights). URI de redirection OAuth du Worker ajoutee (`/auth/facebook/callback`), enregistree (fin de l'adresse non verifiee visuellement : a valider au premier test de connexion).
- "My Page" (identifiant 1136319609314042) : "Non publiee", bouton Publier grise (verification de l'entreprise demandee). Configuration 2996441547421220. A supprimer a la fin de la migration.

Prochaine etape : reconnecter la Page de test via l'app "KI DAS Manager" (flux /pages/connect) pour que la Page soit abonnee aux webhooks de cette app ; puis tester un vrai commentaire et suivre avec `npx wrangler tail`.

## 5. Plan de migration (rien n'est supprime avant la fin)

1. FAIT : configuration Facebook Login for Business creee dans "KI DAS Manager".
2. FAIT : URI de redirection OAuth ajoutee, webhook enregistre (produit Page, champ feed), secrets META_APP_ID / META_APP_SECRET / VERIFY_TOKEN mis a jour, FB_CONFIG_ID change et deploye, test webhook OK.
3. A FAIRE : reconnecter la Page de test via la nouvelle app, tester en reel (vrai commentaire, webhook temps reel). S'abonner ensuite au champ `messages` (Messenger) quand le code le gerera.
4. Porter les fonctions restantes de facebook-manager dans le Worker : likes automatiques, Messenger, heures de silence, mots interdits, ton et longueur, file "a traiter", pause selon le quota Facebook (en-tetes X-Business-Use-Case-Usage), publications programmees.
5. Basculer la vraie Page : desactiver d'abord le workflow glm-live.yml, puis la connecter au Worker (jamais les deux en meme temps).
6. Archiver (pas supprimer) facebook-manager ; supprimer l'ancienne app Meta "My Page" ; renommer "KI DAS Manager" en "My Page".
7. Cote appli Flutter : ecrans de reglages (bot, regles, IA, statistiques) relies au Worker avec connexion Firebase. L'ancienne appli "KI DAS Controle" pilote facebook-manager via l'API GitHub : ses appels devront etre reecrits pour le Worker.

Reglages prevus dans D1 (SQL pas encore execute) :
`ALTER TABLE pages ADD COLUMN` : ai_tone TEXT DEFAULT 'chaleureux', ai_max_len INTEGER DEFAULT 200, banned_words TEXT DEFAULT '', quiet_start INTEGER, quiet_end INTEGER, tz_offset INTEGER DEFAULT 1.

---

## 6. Rapports d'etapes

Format de chaque rapport : date, etape, ce qui a ete fait (commandes), resultat, difficultes rencontrees, decision, suite.

### 2026-12-09 - Activation de l'IA sur la Page de test
- Fait : `UPDATE pages SET ai_enabled = 1, ai_daily_cap = 1000 WHERE page_id = '1489320644265977'` via `npx wrangler d1 execute my-page-db --remote --command ...`, puis verification par SELECT.
- Resultat : ai_enabled=1, ai_daily_cap=1000, bot_enabled=1.
- Difficulte : la commande SQL avait d'abord ete collee par erreur directement dans PowerShell (SQL a passer dans `--command`).

### 2026-12-09 - Tests (a) et (b) de l'IA
- (a) commentaire sans mot-cle : reponse personnalisee de l'IA avec le prenom, environ 1 minute apres.
- (b) sous-reponse : publiee sous le commentaire racine avec le prenom, contexte pris en compte.
- Difficulte : doublon de prenom "Aboubacar, salut Aboubacar !" (le Worker ajoutait le prenom alors que l'IA l'avait deja ecrit au milieu de la phrase).

### 2026-12-09 - Correctif withName (doublon de prenom)
- Cause : `withName` (worker/src/bot.js) ne verifiait que `startsWith(prenom)`.
- Fait : test de mot entier, insensible a la casse, n'importe ou dans la reponse (regex Unicode `\p{L}`). Sauvegarde, remplacement verifie (1 occurrence), `git diff`, `node --test` : 69 OK. Commit, push, `npx wrangler deploy`.
- Resultat : "Merci beaucoup, Aboubacar ! C'est un plaisir de te lire." (prenom une seule fois).
- Piste ouverte : ajouter un test automatique pour ce cas.

### 2026-12-09 - Test (c) : journaux Cloudflare
- Resultat : 121 reussites, 0 erreur ; `sondage []` chaque minute. Les pics correspondent aux commentaires de test.

### 2026-12-09 - Verification de l'entreprise Meta (analyse)
- Constat : l'app "My Page" demande la verification (portfolio "Humble Man 2.0" non verifie ; le texte parle d'entite professionnelle, organisation ou personne). Le proprietaire n'a pas d'entreprise enregistree. Rien n'a ete envoye a Meta.
- Observation : "KI DAS Manager" est deja publiee sans ce bloc ; raison non determinee.
- Decision : ne pas poursuivre la verification ; reutiliser l'app publiee.

### 2026-12-09 - Configuration de connexion dans "KI DAS Manager"
- Fait : releve de la configuration de "My Page" (General, token utilisateur, 8 autorisations) ; creation de la meme dans "KI DAS Manager" (la case "API Conversions avec Meta" laissee decochee).
- Resultat : identifiant 1917775029603328.

### 2026-12-09 - URI de redirection et webhook cote Meta
- Fait : ajout de `https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev/auth/facebook/callback` aux URI de redirection OAuth valides (mode strict) et enregistrement. Webhook : URL de rappel `.../webhook` sur le produit Page.
- Difficultes : (1) le proprietaire n'avait plus le VERIFY_TOKEN ; nouveau token genere par PowerShell, envoye au Worker et colle dans Meta. (2) Premier essai de `wrangler secret put` : saisie interactive annulee. (3) Deuxieme essai depuis le mauvais dossier (`C:\Users\kidas`) : erreur "Required Worker name missing" ; il faut etre dans `my-page\worker`. (4) La capture montrait le produit "User" au lieu de "Page" ; l'ancien token apparaissait dans une capture (obsolete, remplace). Methode retenue : `$t | npx wrangler secret put VERIFY_TOKEN`.
- Resultat : le champ affiche les liens "Test" actifs, donc l'adresse a ete acceptee.

### 2026-12-09 - Secrets META_APP_ID et META_APP_SECRET
- Fait : valeur copiee depuis Meta (Parametres de l'app > General), puis `Get-Clipboard | npx wrangler secret put META_APP_ID` et `... META_APP_SECRET` (presse-papiers vide ensuite avec `Set-Clipboard " "`).
- Resultat : `Success! Uploaded secret` pour les deux.

### 2026-12-09 - FB_CONFIG_ID et deploiement
- Fait : script PowerShell avec sauvegarde (`$HOME\wrangler.toml.bak`) et remplacement verifie (1 occurrence) de FB_CONFIG_ID 2996441547421220 -> 1917775029603328 dans worker/wrangler.toml ; commit, `git pull --rebase`, push, `npx wrangler deploy`.
- Difficulte : le proprietaire a colle par erreur le resultat du `git diff` dans PowerShell (erreurs sans consequence). Rappel : ne copier que le contenu du bloc de commandes.
- Resultat : version 77956930 deployee.

### 2026-12-09 - Test du webhook de la nouvelle app
- Fait : abonnement au champ `feed` (v27.0) puis Test > Envoyer au serveur ; suivi avec `npx wrangler tail --format pretty`.
- Resultat : `POST /webhook - Ok`, `webhook traite ["ignored"]` (evenement de test, ignore normalement) : signature validee avec la nouvelle cle secrete.
- Difficulte : la liste Observability est noyee par les lignes du Cron ; utiliser `wrangler tail`.
- Suite : reconnecter la Page de test via la nouvelle app.

---

## 7. Regle de mise a jour (pour toute IA qui reprend)

Apres CHAQUE etape ou modification :
1. Ajouter un rapport a la section 6 (date, ce qui a ete fait, resultat, difficultes, decision, suite).
2. Mettre a jour la section 4 (etat actuel) et la section 5 (plan) si elles changent.
3. Ne jamais ecrire de secret. Les identifiants publics (page_id, id d'app, id de configuration, nom de projet) sont acceptables.
4. Commit et push de ce fichier avec le reste, puis le dire au proprietaire.
