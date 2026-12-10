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
- Dire clairement s'il faut commit / push / deployer. Utiliser `git pull --rebase` avant `git push` (JOURNAL.md et tools/ sont aussi modifies directement sur GitHub par l'assistant).

## 2. Le projet

Appli Android (Flutter) + Worker Cloudflare + base D1 + Firebase (projet "my-page-facebook") qui repond automatiquement aux commentaires d'une Page Facebook.

- Depot : github.com/kidasniger/my-page (dossier `worker/`). Local : `C:\Users\kidas\my-page\worker`.
- Worker : https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev (nom : my-page-worker).
- Routes : GET/POST `/webhook` (signature X-Hub-Signature-256 verifiee, 403 sinon), `GET /pages/connect` (en-tete `Authorization: Bearer <jeton Firebase>`, renvoie `{url}`, PAS de CORS), `/auth/facebook/callback`, `/pages`, `/privacy`.
- Fichiers `worker/src/` : index.js (fetch + scheduled), bot.js (handleFeedChange, processWebhook, withName), poll.js (sondage Cron), ai.js (Z.ai GLM-4.7-Flash), facebook.js (Graph API), crypto.js (jetons de Page chiffres AES-GCM), connect.js, firebase.js, state.js, privacy.js.
- `tools/connect.html` : page locale de connexion Firebase (Google), copie le jeton dans le presse-papiers sans l'afficher (voir procedure ci-dessous).
- Tests : `node --test` dans `worker/` (69 tests, tous OK au 2026-12-09).
- D1 "my-page-db" : tables `users`, `pages` (uid, page_id, name, token_enc, token_iv, bot_enabled, ai_enabled, ai_instructions, ai_daily_cap, created_at), `rules` (uid, page_id, keyword, reply, active), `stats_daily`, `processed_events` (event_id, page_id, created_at = anti-doublon).
- Secrets Cloudflare (noms seulement) : VERIFY_TOKEN, META_APP_SECRET, TOKEN_KEY, STATE_KEY, META_APP_ID, ZAI_API_KEY.
- Variables `wrangler.toml` : FIREBASE_PROJECT_ID, PUBLIC_URL, FB_CONFIG_ID=1917775029603328, GRAPH_VERSION=v27.0, REPLY_ALL=on.
- Cron : `* * * * *` (toutes les minutes).

### Deploiement en une commande

```powershell
cd $HOME\my-page; git pull; cd worker; node --test; if ($?) { npx wrangler deploy }
```

Repondre Y a la difference de configuration. Les migrations D1 ont ete appliquees a la main (0001 et 0002) : NE PAS utiliser `migrations apply`. Pour changer la base : SQL colle dans la console D1 de Cloudflare, ou
`npx wrangler d1 execute my-page-db --remote --command "..."`.

### Procedure : connecter / reconnecter une Page

1. `cd $HOME\my-page; git pull; npx serve tools -l 5173` (repondre y a l'installation de serve).
2. Ouvrir http://localhost:5173/connect.html, "Se connecter avec Google" (TOUJOURS le meme compte Google, sinon le Worker ignore les Pages deja rattachees a un autre uid), puis "Copier mon jeton". Arreter serve avec Ctrl+C.
3. Dans PowerShell :
```powershell
$u = (Invoke-RestMethod "https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev/pages/connect" -Headers @{ Authorization = "Bearer " + (Get-Clipboard) }).url; Set-Clipboard " "; Start-Process $u
```
4. Dans la fenetre Facebook, cocher UNIQUEMENT la Page voulue. Le callback affiche "Pages connectees : X. Ignorees : Y." Les nouvelles Pages sont ajoutees avec bot_enabled=0. Abonnement aux champs `feed,messages,messaging_postbacks`.

### Bot de reference

Depot kidasniger/facebook-manager (Python, GitHub Actions, workflow glm-live.yml, scripts/glm_boucle.py, glm_manager.py, comment_store.py). Boucle de 60 s : repond a CHAQUE commentaire avec GLM, sous le commentaire racine (prenom ajoute pour une sous-reponse), verifie que la reponse est visible, anti-doublons, ne repond jamais a la Page elle-meme, reponse de remplacement si l'IA est invalide, ton/longueur reglables, mots interdits, heures de silence, likes automatiques, Messenger, file "a traiter", pause selon le quota Facebook. My Page doit avoir le MEME fonctionnement.

## 3. Limites connues

- Le Cron ne descend pas sous 1 minute.
- Sondage : fenetre de 3 h, 15 commentaires examines et 5 reponses par passage maximum (limite de sous-requetes du forfait gratuit).
- Acces avance (Controle app) absent : les Pages de personnes SANS role dans l'app Meta ne peuvent pas etre connectees ; demande en general la verification de l'entreprise (le proprietaire n'a pas d'entreprise enregistree).
- Si une reponse n'est pas confirmee visible : "unverified", pas de nouvel essai (le commentaire reste dans processed_events).
- Le validateur rejette liens, hashtags, @, nombres de 4 chiffres ou plus, et des mots comme "gratuit", "offre", "whatsapp", "contactez" : la reponse devient un remerciement generique.
- Ne JAMAIS connecter la meme Page a My Page ET a facebook-manager avec bot_enabled=1 (double reponse).
- IA : Z.ai peut repondre 429 (trop de requetes) ; le Worker retente une fois puis publie un remerciement de remplacement. Cause probable (non confirmee) : meme compte Z.ai utilise en parallele par facebook-manager.

---

## 4. Etat actuel (mis a jour le 2026-12-09, 22h40)

Fonctionne :
- Worker deploye (version 77956930), branche sur l'app Meta publiee "KI DAS Manager" (META_APP_ID, META_APP_SECRET, VERIFY_TOKEN mis a jour, FB_CONFIG_ID=1917775029603328).
- Mode REPLY_ALL=on : reponse a tous les commentaires et sous-reponses, prenom (sans doublon), contexte, remerciement de remplacement, verification de visibilite, "page_replied". Les regles a mots-cles restent prioritaires.
- Page de test "My Page" (page_id 1489320644265977) : bot_enabled=1, ai_enabled=1, ai_daily_cap=1000, regle "prix". Reconnectee via "KI DAS Manager" le 2026-12-09 22:20 (jeton remis a jour). Plusieurs commentaires de test de Ki Das ont recu une reponse en moins d'une minute (traites par le sondage Cron).
- Webhook "KI DAS Manager" (produit Page) : URL de rappel = `/webhook`, champ `feed` v27.0 ABONNE (il etait reste "Desabonne" apres l'enregistrement de l'URL : il faut activer l'interrupteur S'abonner et le verifier). Un premier vrai POST /webhook est arrive a 22:36:41 (classe "ignored", normal pour un evenement qui n'est pas un nouveau commentaire).
- Page reelle "Aboubacar Sidik" (page_id 1330840526788040) : AJOUTEE dans D1 le 2026-12-09 21:05 par erreur (cochee dans la fenetre Facebook), bot_enabled=0, ai_enabled=0. Elle reste gerer par facebook-manager. NE PAS l'activer avant d'avoir arrete facebook-manager.

Apps Meta :
- "KI DAS Manager" : "Publiee". Seul role : Ki Das (Admin). Configuration Facebook Login for Business "Gestion des Pages" identifiant 1917775029603328 (variante General, token d'acces utilisateur, 8 autorisations : pages_manage_engagement, pages_manage_metadata, pages_manage_posts, pages_messaging, pages_read_engagement, pages_read_user_content, pages_show_list, read_insights). URI de redirection OAuth du Worker ajoutee et validee en reel (la connexion a abouti).
- "My Page" (identifiant 1136319609314042) : "Non publiee", bouton Publier grise (verification de l'entreprise). Configuration 2996441547421220. A supprimer a la fin de la migration.

A surveiller :
- Temps reel : on n'a pas encore prouve qu'un commentaire arrive par webhook avant le sondage (le sondage traite le commentaire en moins d'une minute dans tous les cas). Pas bloquant : les deux se completent (anti-doublon par processed_events).
- Erreurs 429 de Z.ai.

## 5. Plan de migration (rien n'est supprime avant la fin)

1. FAIT : configuration Facebook Login for Business creee dans "KI DAS Manager".
2. FAIT : URI de redirection OAuth, webhook (produit Page, feed abonne), secrets, FB_CONFIG_ID deploye.
3. FAIT : Page de test reconnectee via la nouvelle app, reponses IA validees.
4. A FAIRE : porter les fonctions restantes de facebook-manager dans le Worker : likes automatiques, Messenger (s'abonner aussi au champ messages cote Meta), heures de silence, mots interdits, ton et longueur, file "a traiter", pause selon le quota Facebook (en-tetes X-Business-Use-Case-Usage), publications programmees. Commencer par les colonnes D1 (SQL ci-dessous).
5. Basculer la vraie Page : desactiver d'abord le workflow glm-live.yml, puis mettre bot_enabled=1 sur la ligne de la Page reelle (jamais les deux bots en meme temps).
6. Archiver (pas supprimer) facebook-manager ; supprimer l'ancienne app Meta "My Page" ; renommer "KI DAS Manager" en "My Page".
7. Cote appli Flutter : ecrans de reglages (bot, regles, IA, statistiques) relies au Worker avec connexion Firebase. L'ancienne appli "KI DAS Controle" pilote facebook-manager via l'API GitHub : ses appels devront etre reecrits pour le Worker.

Reglages ajoutes dans D1 (SQL execute le 2026-12-09) :
`ALTER TABLE pages ADD COLUMN` : ai_tone TEXT NOT NULL DEFAULT 'chaleureux', ai_max_len INTEGER NOT NULL DEFAULT 200, banned_words TEXT NOT NULL DEFAULT '', quiet_start INTEGER, quiet_end INTEGER, tz_offset INTEGER NOT NULL DEFAULT 1.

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
- Difficulte : doublon de prenom "Aboubacar, salut Aboubacar !".

### 2026-12-09 - Correctif withName (doublon de prenom)
- Cause : `withName` (worker/src/bot.js) ne verifiait que `startsWith(prenom)`.
- Fait : test de mot entier, insensible a la casse, n'importe ou dans la reponse (regex Unicode `\p{L}`). Sauvegarde, remplacement verifie, `git diff`, `node --test` : 69 OK. Commit, push, deploy.
- Resultat : prenom une seule fois.
- Piste ouverte : ajouter un test automatique pour ce cas.

### 2026-12-09 - Test (c) : journaux Cloudflare
- Resultat : 121 reussites, 0 erreur ; `sondage []` chaque minute.

### 2026-12-09 - Verification de l'entreprise Meta (analyse)
- Constat : l'app "My Page" demande la verification (portfolio "Humble Man 2.0" non verifie). Le proprietaire n'a pas d'entreprise enregistree. Rien n'a ete envoye a Meta.
- Observation : "KI DAS Manager" est deja publiee sans ce bloc ; raison non determinee.
- Decision : ne pas poursuivre la verification ; reutiliser l'app publiee.

### 2026-12-09 - Configuration de connexion dans "KI DAS Manager"
- Fait : releve de la configuration de "My Page" ; creation de la meme dans "KI DAS Manager" (case "API Conversions avec Meta" laissee decochee).
- Resultat : identifiant 1917775029603328.

### 2026-12-09 - URI de redirection, webhook et secrets
- Fait : URI de redirection OAuth ajoutee (mode strict) ; URL de rappel du webhook (produit Page) ; nouveau VERIFY_TOKEN (`$t | npx wrangler secret put VERIFY_TOKEN`, valeur aussi collee dans Meta) ; META_APP_ID et META_APP_SECRET via `Get-Clipboard | npx wrangler secret put ...` puis `Set-Clipboard " "`.
- Difficultes : saisie interactive de `wrangler secret put` annulee ; erreur "Required Worker name missing" (mauvais dossier, il faut etre dans `my-page\worker`) ; capture sur le produit "User" au lieu de "Page" ; un ancien token visible dans une capture (remplace).

### 2026-12-09 - FB_CONFIG_ID et deploiement (version 77956930)
- Fait : remplacement verifie (1 occurrence) de FB_CONFIG_ID 2996441547421220 -> 1917775029603328 ; commit, `git pull --rebase`, push, `npx wrangler deploy`.
- Difficulte : le proprietaire a colle par erreur le resultat d'un `git diff` dans PowerShell (sans consequence).

### 2026-12-09 - Test du webhook (bouton Test de Meta)
- Resultat : `POST /webhook - Ok`, `webhook traite ["ignored"]` : signature validee avec la nouvelle cle secrete.

### 2026-12-09 - Reconnexion de la Page de test via la nouvelle app
- Constat : aucune page web de connexion retrouvee sur le PC (recherche dans Desktop, Downloads, Documents, my-page). Le Worker n'a pas de CORS, donc une page web ordinaire ne peut pas lire /pages/connect.
- Fait : ajout de `tools/connect.html` au depot (config web Firebase publique, connexion Google, copie du jeton sans l'afficher) ; procedure decrite en section 2.
- Resultat 1 : "Pages connectees : 1. Ignorees : 1." La base contient la Page de test ET la Page reelle "Aboubacar Sidik" (ajoutee avec bot_enabled=0 car aussi cochee dans la fenetre Facebook).
- Resultat 2 (deuxieme connexion avec `wrangler tail` ouvert) : aucune ligne "abonnement webhook refuse".
- Difficulte : les commentaires restaient traites uniquement par le sondage, sans aucun POST /webhook.

### 2026-12-09 - Diagnostic du temps reel
- Hypothese ecartee : manque de role. "KI DAS Manager" a un seul role, Ki Das (Admin), et c'est le compte qui commente.
- Cause trouvee : le champ `feed` etait "Desabonne(e)" dans Webhooks > Page (l'enregistrement de l'URL n'abonne a aucun champ ; le bouton Test marche meme sans abonnement). Interrupteur S'abonner active ensuite.
- Resultat : commentaire de test n.4 traite en moins d'une minute ; un POST /webhook reel est arrive a 22:36:41 (ignored). Preuve complete du temps reel non obtenue.
- Observation : erreur IA 429 une fois (remerciement de remplacement publie).

---

### 2026-12-10 - Ton, longueur, mots interdits, heures de silence
- Fait : 6 colonnes ajoutees dans D1 (SQL ci-dessus). Code : `worker/src/settings.js` (nouveau), `ai.js`, `bot.js`, `poll.js`, tests `test/settings.test.js`.
- Valeurs : ai_tone = chaleureux | neutre | direct ; ai_max_len = 80 a 450 ; banned_words = liste separee par des virgules ; quiet_start / quiet_end = heures 0 a 23 (NULL = pas de silence) ; tz_offset = 1 (Niger).
- Comportement : pendant le silence, les commentaires attendent puis sont repris par le sondage. Un commentaire avec mot interdit n'a pas de reponse automatique (la file "a traiter" reste a porter).
- Suite : verifier en reel, puis likes automatiques.

---

### 2026-12-10 - Verification en reel du ton et des mots interdits
- Deploye (commit 40e9ca5, version 37776d45), 73 tests OK.
- Page de test (ai_tone=neutre, banned_words=arnaque) : `sondage ["replied","banned"]`. Reponse en vouvoiement ; commentaire avec le mot interdit sans reponse.
- Heures de silence : testees seulement par les tests automatiques.

### 2026-12-10 - Likes automatiques
- Code : `likeComment` (facebook.js), `poll.js`, tests `test/likes.test.js`. Colonne D1 : `auto_like INTEGER NOT NULL DEFAULT 0`.
- Comportement : 3 likes max par passage, un seul essai par commentaire (processed_events "like:<id>"), continue pendant le silence.
- Suite : verifier en reel, puis Messenger.

---

### 2026-12-10 - Verification en reel des likes
- `likes 2 echecs 0` puis `likes 1 echecs 0` ; likes visibles sur la Page de test.

### 2026-12-10 - Reponse automatique Messenger
- Constat : facebook-manager ne repond PAS automatiquement aux messages (lecture + file d'envoi). PLAN.md le prevoit : valide par le proprietaire.
- Code : `messages.js` (nouveau), `sendMessage`, webhook `entry.messaging` + sondage des conversations. Colonne D1 : `ai_messages INTEGER NOT NULL DEFAULT 0`.
- A verifier en reel : envoi, reception du webhook `messages`, et que l'identifiant du message est le meme par webhook et par sondage (sinon risque de double reponse).
- Limites : messages texte seulement, pas d'historique transmis a l'IA.

---

## 7. Regle de mise a jour (pour toute IA qui reprend)

Apres CHAQUE etape ou modification :
1. Ajouter un rapport a la section 6 (date, ce qui a ete fait, resultat, difficultes, decision, suite).
2. Mettre a jour la section 4 (etat actuel) et la section 5 (plan) si elles changent.
3. Ne jamais ecrire de secret. Les identifiants publics (page_id, id d'app, id de configuration, nom de projet) sont acceptables.
4. Commit et push de ce fichier avec le reste, puis le dire au proprietaire.
