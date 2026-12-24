# JOURNAL ET PASSATION - My Page

Ce fichier permet de reprendre le projet avec n'importe quelle IA ou personne.
Il est mis a jour apres CHAQUE etape (voir "Regle de mise a jour" en bas).
AUCUN secret ici : jamais de jeton, cle API, mot de passe ou cle secrete (depot public).

---

## 1. Consignes pour l'assistant (IA)

- Repondre toujours en francais, simplement, UNE etape a la fois.
- Donner des commandes PowerShell (Windows) pretes a copier. Rappeler de copier seulement le contenu du bloc, sans les lignes commencant par `PS C:\`.
- Uniquement des services gratuits (pas de carte bancaire).
- Ne JAMAIS demander un secret (jeton, cle API, cle secrete) : ils sont dans les secrets Cloudflare, saisis par le proprietaire lui-meme. Methode qui marche : copier la valeur dans le presse-papiers puis `Get-Clipboard | npx wrangler secret put NOM` (la saisie interactive de `wrangler secret put` a ete annulee une fois). Toujours se placer dans `D:\Projets\my-page\worker` avant wrangler.
- Pour verifier quelque chose : demander une capture d'ecran ou le resultat d'une commande. Pour suivre le Worker en direct : `npx wrangler tail --format pretty` (la liste Observability est noyee par les lignes du Cron).
- Ne rien publier ni deployer sans le dire au proprietaire.
- Lire un fichier avant de le modifier. Pour modifier un fichier existant : sauvegarde (D:\Projets\backup-my-page-...), script Node (Python n'est PAS installe sur le PC) qui verifie que chaque texte a remplacer existe exactement 1 fois (et gere LF/CRLF) avant d'ecrire, puis `git diff --stat` et `node --test`.
- Dire clairement s'il faut commit / push / deployer. Utiliser `git pull --rebase` avant `git push` (JOURNAL.md et tools/ sont aussi modifies directement sur GitHub par l'assistant).
- AVANT tout push par l'assistant : relire `list_commits` de main ET le contenu actuel des fichiers a modifier (voir l'incident du 2026-12-11). Ne jamais pousser un fichier complet construit a partir d'une ancienne lecture.
- Message de commit : terminer par la ligne de coauteur de l'assistant utilise (`Co-Authored-By: <assistant> <noreply@anthropic.com>`).
- Sous PowerShell, filtrer la sortie de `node --test` avec `Select-String -Pattern "tests |pass |fail "` (les caracteres speciaux sont deformes).
- Exigence du proprietaire : l'utilisateur se connecte avec Google et tout est automatique. Aucune copie de jeton, aucun serveur local dans l'appli publique : l'appli Flutter recupere elle-meme le jeton Firebase a la connexion Google. Ne plus proposer de CORS ni de bouton de test dans `tools/connect.html` (decision du 2026-12-12).
- Donner les scripts Node de modification comme FICHIERS a telecharger (le proprietaire les lance avec `node "$HOME\Downloads\nom.mjs"`) : coller du code avec des accents dans PowerShell abime les caracteres. Tester le script sur une copie propre du depot (LF et CRLF) avant de le donner. Dans une commande SQL passee a wrangler : pas d'accents ; pour un texte avec accents, donner un fichier `.sql` en UTF-8 et utiliser `--file`.
- Apres un bloc commit / push / deploiement, verifier que le push a reussi (`git log origin/main --oneline -1`) : le 2026-12-17/18 un push a echoue sans que le deploiement s'arrete. `git push` peut redemander l'autorisation (Git Credential Manager) : choisir "Sign in with your browser", autoriser et ne pas fermer la fenetre avant le message de reussite.

## 2. Le projet

Appli Android (Kotlin, Jetpack Compose, dossier `android/`) + Worker Cloudflare + base D1 + Firebase (projet "my-page-facebook") qui repond automatiquement aux commentaires d'une Page Facebook.

- Depot : github.com/kidasniger/my-page (dossier `worker/`). Local : `D:\Projets\my-page\worker` (le PC a ete reinstalle le 2026-12-12 ; avant : `C:\Users\kidas\my-page`).
- Worker : https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev (nom : my-page-worker). Compte Cloudflare : celui de l'adresse en `...moussagarba8720@gmail.com` (PAS l'autre adresse sans 8720, ou le Worker n'existe pas).
- Routes : GET/POST `/webhook` (signature X-Hub-Signature-256 verifiee, 403 sinon), `GET /pages/connect` (en-tete `Authorization: Bearer <jeton Firebase>`, renvoie `{url}`), `/auth/facebook/callback`, `/pages`, `GET /a-traiter` (jeton Firebase, liste la file "a traiter" de l'utilisateur), `POST /posts` (jeton Firebase ; corps JSON `page_id`, `message`, `publish_at` en secondes Unix), `GET /posts` (liste, 100 max), `DELETE /posts/<id>` (annule un post en attente ou un brouillon), `POST /posts/<id>/approve` (jeton Firebase ; un brouillon a venir passe en pending), `/privacy`. Aucun CORS, et c'est voulu : l'appli mobile n'en a pas besoin. Appli (api.js, jeton Firebase) : `GET`/`PATCH /pages/<id>/settings`, `GET`/`POST /pages/<id>/rules`, `PATCH`/`DELETE /rules/<id>`, `POST /a-traiter/<id>/done`.
- Fichiers `worker/src/` : index.js (fetch + scheduled), api.js (routes de l'appli), bot.js (handleFeedChange, processWebhook, withName), poll.js (sondage Cron, likes), messages.js (Messenger), settings.js (mots interdits, heures de silence), queue.js (file "a traiter"), quota.js (pause selon le quota Facebook), posts.js (publications programmees), aiposts.js (posts ecrits par l'IA), ai.js (Z.ai, modele glm-4.5-flash : reponses, Messenger, posts IA), context.js (contexte de la publication et fil de discussion), facebook.js (Graph API), crypto.js (jetons de Page chiffres AES-GCM), connect.js, firebase.js, state.js, privacy.js.
- Fichiers `android/app/src/main/java/com/kidas/mypage/` : MainActivity.kt (session Firebase + boite de mise a jour au niveau de l'Activity), auth/AuthRepository.kt (connexion Google par Credential Manager + Firebase Auth), api/WorkerApi.kt (GET /pages, GET /pages/connect avec le jeton en Bearer), ui/screens/LoginScreen.kt + PagesScreen.kt (liste des Pages + carte Mise a jour), ui/components/AppUpdateDialog.kt, updater/AppUpdateManager.kt + GitHubUpdateModels.kt (systeme de mise a jour repris de MusicPro), ui/theme/Theme.kt (bleu 0A66FF, clair/sombre).
- `tools/connect.html` : page locale PROVISOIRE de connexion Firebase (Google), copie le jeton dans le presse-papiers sans l'afficher (voir procedure ci-dessous). Elle disparaitra quand l'appli Kotlin fera la connexion Google et la connexion des Pages.
- Tests : `node --test` dans `worker/` (160 tests, tous OK au 2026-12-18).
- Appli et mises a jour : compil + Release automatiques par `.github/workflows/build-release.yml` a chaque push sur main (dossier android/). Version `1.0-b<run_number>`, tag `v1.0-b<run_number>`, APK `MyPage-v....apk` + somme SHA-256 dans la Release, notes = corps du commit (lignes Co-Authored-By retirees). Secrets GitHub attendus : GOOGLE_SERVICES_B64 (google-services.json de com.kidas.mypage), KEYSTORE_BASE64 + STORE_PASSWORD + KEY_PASSWORD (alias "upload", meme keystore que MusicPro possible). Sans keystore, le workflow genere une cle TEMPORAIRE et le note dans la Release : cette version ne doit PAS servir de mise a jour (signature instable).
- D1 "my-page-db" : tables `users`, `pages` (uid, page_id, name, token_enc, token_iv, bot_enabled, ai_enabled, ai_instructions, ai_daily_cap, ai_tone, ai_max_len, banned_words, quiet_start, quiet_end, tz_offset, auto_like, ai_messages, paused_until, ai_posts, ai_posts_mode, ai_posts_slots, ai_posts_topics, ai_posts_signature, ai_posts_hashtags, ai_posts_links, ai_persona, created_at), `rules` (uid, page_id, keyword, reply, active, post_id), `stats_daily`, `processed_events` (event_id, page_id, created_at = anti-doublon), `a_traiter` (uid, page_id, kind comment|message, item_id, message, reason, done, created_at ; UNIQUE page_id+item_id), `scheduled_posts` (id, uid, page_id, message, publish_at, status draft|pending|publishing|published|error|missed|cancelled, source, post_id, error, created_at, published_at). L'ancienne table vide `scheduled_posts_old` (mauvaises colonnes) est a supprimer plus tard.
- Secrets Cloudflare (noms seulement) : VERIFY_TOKEN, META_APP_SECRET, TOKEN_KEY, STATE_KEY, META_APP_ID, ZAI_API_KEY.
- Variables `wrangler.toml` : FIREBASE_PROJECT_ID, PUBLIC_URL, FB_CONFIG_ID=1917775029603328, GRAPH_VERSION=v27.0, REPLY_ALL=on.
- Cron : deux declencheurs. `* * * * *` : sondage des commentaires et messages, puis publication des posts arrives a echeance. `*/10 * * * *` : planification des posts IA seulement (quota de requetes separe).

### Deploiement en une commande

```powershell
cd D:\Projets\my-page; git pull; cd worker; node --test; if ($?) { npx wrangler deploy }
```

Repondre Y a la difference de configuration. Les migrations D1 ont ete appliquees a la main : NE PAS utiliser `migrations apply`. Pour changer la base :
`npx wrangler d1 execute my-page-db --remote --command "..."`.

### Apres une reinstallation de Windows

Installer Git et Node ; `git config --global --add safe.directory D:/Projets/my-page` (erreur "dubious ownership") ; `npx wrangler login` avec le BON compte Cloudflare (verifier avec `npx wrangler deployments list --name my-page-worker`). Les secrets restent chez Cloudflare.

### Procedure : connecter / reconnecter une Page (provisoire, en attendant l'appli Flutter)

1. `cd D:\Projets\my-page; git pull; npx serve tools -l 5173` (repondre y a l'installation de serve).
2. Ouvrir http://localhost:5173/connect.html, "Se connecter avec Google" (TOUJOURS le meme compte Google, sinon le Worker ignore les Pages deja rattachees a un autre uid), puis "Copier mon jeton". Arreter serve avec Ctrl+C.
3. Dans PowerShell :
```powershell
$u = (Invoke-RestMethod "https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev/pages/connect" -Headers @{ Authorization = "Bearer " + (Get-Clipboard) }).url; Set-Clipboard " "; Start-Process $u
```
4. Dans la fenetre Facebook, cocher UNIQUEMENT la Page voulue. Le callback affiche "Pages connectees : X. Ignorees : Y." Les nouvelles Pages sont ajoutees avec bot_enabled=0. Abonnement aux champs `feed,messages,messaging_postbacks`.

Note (2026-12-12) : cette copie du jeton vers PowerShell a echoue plusieurs fois sur le PC reinstalle (longueur 0 puis 1, reponse 401). Raison de plus pour la remplacer par l'appli Flutter.

### Bot de reference

Depot kidasniger/facebook-manager (Python, GitHub Actions, workflow glm-live.yml, scripts/glm_boucle.py, glm_manager.py, comment_store.py). Boucle de 60 s : repond a CHAQUE commentaire avec GLM, sous le commentaire racine (prenom ajoute pour une sous-reponse), verifie que la reponse est visible, anti-doublons, ne repond jamais a la Page elle-meme, reponse de remplacement si l'IA est invalide, ton/longueur reglables, mots interdits, heures de silence, likes automatiques, file "a traiter", pause selon le quota Facebook, publications programmees et generation de posts par l'IA. My Page doit avoir le MEME fonctionnement (Messenger automatique en plus, absent du bot de reference).

## 3. Limites connues

- Le Cron ne descend pas sous 1 minute.
- Sondage : fenetre de 3 h, 15 commentaires examines et 5 reponses par passage maximum (limite de sous-requetes du forfait gratuit).
- Acces avance (Controle app) absent : les Pages de personnes SANS role dans l'app Meta ne peuvent pas etre connectees ; demande en general la verification de l'entreprise (le proprietaire n'a pas d'entreprise enregistree).
- Si une reponse n'est pas confirmee visible : "unverified", pas de nouvel essai (le commentaire reste dans processed_events).
- Le validateur des reponses IA refuse : liens, hashtags, @, numeros de telephone (6 chiffres de suite ou plus, ou 4 groupes de 2 chiffres ; les annees et les prix de 4 chiffres passent), chemins de menus (" > "), formulations laissant penser a une IA, et les mots promets, garantis, message prive, inbox, DM, MP, whatsapp, contactez, appelez ("gratuit" et "offre" sont permis depuis le 2026-12-17). Une reponse refusee n'est jamais publiee : le commentaire est repris au passage suivant (5 essais), il n'y a plus de phrase de secours.
- Ne JAMAIS connecter la meme Page a My Page ET a facebook-manager avec bot_enabled=1 (double reponse).
- IA : Z.ai peut repondre 429 (trop de requetes) ; le Worker retente une fois ; sans reponse, rien n'est publie et le commentaire est repris au passage suivant. Cause probable (non confirmee) : meme compte Z.ai utilise en parallele par facebook-manager.
- Pause quota : la pause est par Page (pages.paused_until), lue dans les en-tetes X-Business-Use-Case-Usage / X-App-Usage de la lecture du fil ; seuils 50 % (saute une passe), 75 % (5 min), 90 % (15 min) ; erreurs de limite (4, 17, 32, 613, 80000-80014) : au moins 5 min ; code 368 : 30 min. Messenger n'a pas de pause propre.
- Publications programmees : message de 1 a 5000 caracteres ; heure au plus 90 jours a l'avance ; un post en retard de plus de 6 h passe en "missed" ; 3 publications au maximum par passage du Cron ; une Page n'est publiee que si bot_enabled=1 et si elle n'est pas en pause quota.
- Posts IA : planifies seulement si bot_enabled=1 ET ai_posts=1 ; creneaux des 6 prochains jours, a plus de 20 minutes ; 2 posts max par Page et par passage ; 3 essais ; 120 a 1400 caracteres ; liens autorises seulement ; pas trop proche des 8 derniers posts. Il faut des sujets (ai_posts_topics) ou des informations (ai_instructions).
- Un creneau deja rempli (meme annule) n'est pas regenere.
- Mettre ai_posts=0 n'annule pas les posts IA deja planifies (status pending) : ils seront publies tant que bot_enabled=1.
- Un brouillon non valide a l'heure prevue passe en missed (au passage suivant, toutes les 10 minutes).
- Mode conversation (reponses IA) : la personnalite (`pages.ai_persona`, 4000 caracteres, reglable par la route de reglages) passe avant le ton par defaut ; une personnalite qui demande de poser des questions fait poser des questions. Mise en forme automatique (`tidyReply`) : question sur la nature du bot -> premiere phrase seulement ; commentaire sans "?" -> question finale retiree si la reponse a une autre phrase. Une reponse identique (80 % de mots communs) a un message precedent de la Page dans le fil est redemandee une fois, puis non publiee si elle est encore identique. Un angle de style est tire au hasard pour varier les reponses.
- Deux commentaires identiques dans deux fils differents peuvent recevoir des reponses tres proches (l'IA ne voit que le fil concerne).

---

## 4. Etat actuel (mis a jour le 2026-12-22)

Fonctionne :
- Worker deploye (version 681e6965, commit 97b7f36, 2026-12-18), branche sur l'app Meta publiee "KI DAS Manager" (META_APP_ID, META_APP_SECRET, VERIFY_TOKEN mis a jour, FB_CONFIG_ID=1917775029603328). `wrangler tail` : `sondage []` chaque minute, aucune erreur ; de vrais POST /webhook arrivent (classes "ignored").
- Mode REPLY_ALL=on : reponse a tous les commentaires et sous-reponses, prenom (sans doublon), contexte, remerciement de remplacement, verification de visibilite, "page_replied". Les regles a mots-cles restent prioritaires.
- Reglages par Page : ton, longueur, mots interdits, heures de silence, likes automatiques, Messenger (testes en reel). File "a traiter" (mot interdit, teste en reel le 2026-12-12). Pause selon le quota Facebook (testee par tests automatiques, pas encore vue en reel).
- Publications programmees : la publication par le Cron est testee en reel (2026-12-12, voir rapport). Les routes POST/GET /posts et DELETE /posts/<id> sont testees seulement par les tests automatiques (111 tests) ; le test reel se fera avec l'appli, qui enverra le jeton toute seule.
- Posts ecrits par l'IA : deployes ; testes en reel en mode draft puis auto (2026-12-13). Page de test : ai_posts=0 (les autres reglages de test ai_posts_* restent, sans effet).
- Brouillons (approve, annulation, expiration) et regle de prudence : deployes, testes par les tests automatiques seulement.
- Mode conversation (2026-12-17/18, deploye, teste en reel sur la Page de test) : prompt de conversation, personnalite par Page (pages.ai_persona), peu de garde-fous, mise en forme automatique, pas de recopie de la reponse precedente. Page de test : ai_persona = personnalite de depart v2 (exemples INVENTES, sans relance par question) ; a remplacer pour une vraie Page.
- Page de test "My Page" (page_id 1489320644265977) : bot_enabled=1, ai_enabled=1, ai_daily_cap=1000, regle "prix", banned_words contient "arnaque", ai_tone=neutre.
- Webhook "KI DAS Manager" (produit Page) : URL de rappel = `/webhook`, champ `feed` v27.0 ABONNE.
- Page reelle "Aboubacar Sidik" (page_id 1330840526788040) : DESACTIVEE sur My Page le 2026-12-17 (bot_enabled=0) ; facebook-manager est reactive (dit par le proprietaire). Reglages conserves dans D1 pour une future bascule (ai_enabled=1, auto_like=1, ai_messages=0, ai_posts=1 en mode auto, ai_instructions, sujets, signature, hashtags, liens, regle Guide). Les posts IA n°5 et n°6, encore pending, ont ete annules le 2026-12-17. Ne JAMAIS remettre bot_enabled=1 sans avoir arrete facebook-manager (GLM_LIVE=off, attention a keepalive.yml). Sa personnalite (ai_persona) est vide : a ecrire avec ses vraies reponses avant une nouvelle bascule.
- PC reinstalle le 2026-12-12 : depots sauvegardes dans D:\Projets, Git et Node installes, wrangler reconnecte.
- Squelette de l'appli Android en Kotlin (2026-12-22, remplace le squelette Flutter supprime) : connexion Google (Credential Manager + Firebase Auth), liste des Pages (GET /pages), connexion d'une Page (GET /pages/connect ouverte dans le navigateur), carte Mise a jour. Systeme de mise a jour identique a MusicPro : verification de la derniere Release GitHub au demarrage et a la demande, telechargement avec progression, installation par FileProvider. Compilation prouvee par GitHub Actions le 2026-12-22 (commit c569b43) : Release v1.0-b3 avec MyPage-v1.0-b3.apk (14 Mo) et sa somme SHA-256. Cle de signature temporaire pour l'instant (secret KEYSTORE_BASE64 absent).
- Appli au 2026-12-22 (dernier code : 7f15fee), testee sur le telephone par le proprietaire : splash, presentation en 3 pages, connexion Google, connexion Facebook puis choix de la Page dans l'appli avec sa photo (retour par com.kidas.mypage://connexion), Accueil (selecteur de Page, interrupteur du bot avec confirmation, reponses du jour, a traiter, posts a venir, prochaines publications), barre du bas. Les reponses aux commentaires fonctionnent sur la Page de test. Les Releases sont signees et l'appli se met a jour (dit par le proprietaire).
- Nouvelles routes (jeton Firebase) : GET /pages/available, POST /pages/choose, GET /pages/<id>/stats. Pas encore de tests dedies. Nouvelle migration 0003_choix.sql.
- Pas encore faits : A traiter, Publications, Reponses et regles, Reglages (hors carte Mise a jour et bouton de connexion), pages legales, erreurs.

Apps Meta :
- "KI DAS Manager" : "Publiee". Seul role : Ki Das (Admin). Configuration Facebook Login for Business "Gestion des Pages" identifiant 1917775029603328 (variante General, token d'acces utilisateur, 8 autorisations : pages_manage_engagement, pages_manage_metadata, pages_manage_posts, pages_messaging, pages_read_engagement, pages_read_user_content, pages_show_list, read_insights). URI de redirection OAuth du Worker ajoutee et validee en reel.
- "My Page" (identifiant 1136319609314042) : "Non publiee", bouton Publier grise (verification de l'entreprise). Configuration 2996441547421220. A supprimer a la fin de la migration.

A surveiller :
- Temps reel : pas encore prouve qu'un commentaire arrive par webhook avant le sondage. Pas bloquant (anti-doublon par processed_events).
- Messenger : verifier que l'identifiant de message est le meme par webhook et par sondage (risque de double reponse).
- Erreurs 429 de Z.ai.
- Qualite des conseils ecrits par l'IA : relire les premiers posts (regle de prudence pas encore verifiee en reel).
- Mode conversation : le 3e "Merci beaucoup !" du dernier test n'avait pas encore de reponse apres 3 minutes (reponse en retard ou refus par le controle de repetition, journaux non verifies) ; les reponses de remerciement rappellent encore le sujet du post ; Messenger (ai_messages) n'a pas ete reteste apres ces changements.

## 5. Plan de migration (rien n'est supprime avant la fin)

1. FAIT : configuration Facebook Login for Business creee dans "KI DAS Manager".
2. FAIT : URI de redirection OAuth, webhook (produit Page, feed abonne), secrets, FB_CONFIG_ID deploye.
3. FAIT : Page de test reconnectee via la nouvelle app, reponses IA validees.
4. FAIT : ton, longueur, mots interdits, heures de silence, likes automatiques, Messenger, file "a traiter", pause selon le quota, publications programmees (publication par le Cron testee en reel le 2026-12-12).
5. FAIT : generation de posts par l'IA (aiposts.js) et brouillons a valider (2026-12-13). Test reel en mode auto reussi.
6. FAIT le 2026-12-13, ANNULE le 2026-12-17 : la vraie Page est repassee sur facebook-manager (My Page : bot_enabled=0). A refaire quand le mode conversation sera juge assez bon : ecrire sa personnalite avec ses vraies reponses, arreter facebook-manager (GLM_LIVE=off, attention a keepalive.yml), activer bot_enabled=1, puis surveiller.
7. A FAIRE (apres une bascule definitive) : archiver (pas supprimer) facebook-manager ; supprimer l'ancienne app Meta "My Page" ; renommer "KI DAS Manager" en "My Page" ; supprimer la table vide scheduled_posts_old.
8. A FAIRE : suite de l'appli Android Kotlin (squelette et mises a jour FAIT le 2026-12-22, voir rapport). Connexion Google (Firebase Auth) avec jeton recupere automatiquement et envoye dans l'en-tete Authorization, sans copie ni serveur local ; connexion des Pages ; ecrans de reglages (bot, regles, IA, statistiques, publications programmees, file "a traiter" via GET /a-traiter) relies au Worker. Ajouter d'abord au Worker une route pour marquer un element "a traiter" comme traite (done = 1). L'ancienne appli "KI DAS Controle" pilote facebook-manager via l'API GitHub : ses appels devront etre reecrits pour le Worker. Prevoir aussi : brouillons a valider et routes de reglages des Pages (aujourd'hui modifies en SQL). La publication par l'IA reste optionnelle (interrupteur par Page, desactive par defaut).

Reglages ajoutes dans D1 :
`ALTER TABLE pages ADD COLUMN` : ai_tone TEXT NOT NULL DEFAULT 'chaleureux', ai_max_len INTEGER NOT NULL DEFAULT 200, banned_words TEXT NOT NULL DEFAULT '', quiet_start INTEGER, quiet_end INTEGER, tz_offset INTEGER NOT NULL DEFAULT 1 (2026-12-09) ; auto_like et ai_messages INTEGER NOT NULL DEFAULT 0 (2026-12-10) ; paused_until INTEGER (2026-12-12) ; colonnes ai_posts* (2026-12-13) ; ai_persona TEXT NOT NULL DEFAULT '' (2026-12-17). Table `a_traiter` creee le 2026-12-12. Table `scheduled_posts` recreee le 2026-12-12 avec les bonnes colonnes (l'ancienne, vide, renommee `scheduled_posts_old`).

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
- Constat : aucune page web de connexion retrouvee sur le PC. Le Worker n'a pas de CORS, donc une page web ordinaire ne peut pas lire /pages/connect.
- Fait : ajout de `tools/connect.html` au depot ; procedure decrite en section 2.
- Resultat : "Pages connectees : 1. Ignorees : 1." La base contient la Page de test ET la Page reelle "Aboubacar Sidik" (bot_enabled=0).
- Difficulte : les commentaires restaient traites uniquement par le sondage, sans aucun POST /webhook.

### 2026-12-09 - Diagnostic du temps reel
- Cause trouvee : le champ `feed` etait "Desabonne(e)" dans Webhooks > Page (l'enregistrement de l'URL n'abonne a aucun champ ; le bouton Test marche meme sans abonnement). Interrupteur S'abonner active ensuite.
- Resultat : commentaire de test traite en moins d'une minute ; un POST /webhook reel est arrive a 22:36:41 (ignored). Preuve complete du temps reel non obtenue.
- Observation : erreur IA 429 une fois (remerciement de remplacement publie).

---

### 2026-12-10 - Ton, longueur, mots interdits, heures de silence
- Fait : 6 colonnes ajoutees dans D1. Code : `worker/src/settings.js` (nouveau), `ai.js`, `bot.js`, `poll.js`, tests `test/settings.test.js`.
- Valeurs : ai_tone = chaleureux | neutre | direct ; ai_max_len = 80 a 450 ; banned_words = liste separee par des virgules ; quiet_start / quiet_end = heures 0 a 23 (NULL = pas de silence) ; tz_offset = 1 (Niger).
- Comportement : pendant le silence, les commentaires attendent puis sont repris par le sondage.

### 2026-12-10 - Verification en reel du ton et des mots interdits
- Deploye (commit 40e9ca5, version 37776d45), 73 tests OK.
- Page de test (ai_tone=neutre, banned_words=arnaque) : `sondage ["replied","banned"]`. Reponse en vouvoiement ; commentaire avec le mot interdit sans reponse.
- Heures de silence : testees seulement par les tests automatiques.

### 2026-12-10 - Likes automatiques
- Code : `likeComment` (facebook.js), `poll.js`, tests `test/likes.test.js`. Colonne D1 : `auto_like INTEGER NOT NULL DEFAULT 0`.
- Comportement : 3 likes max par passage, un seul essai par commentaire (processed_events "like:<id>"), continue pendant le silence.
- Verification en reel : `likes 2 echecs 0` puis `likes 1 echecs 0` ; likes visibles sur la Page de test.

### 2026-12-10 - Reponse automatique Messenger
- Constat : facebook-manager ne repond PAS automatiquement aux messages (lecture + file d'envoi). PLAN.md le prevoit : valide par le proprietaire.
- Code : `messages.js` (nouveau), `sendMessage`, webhook `entry.messaging` + sondage des conversations. Colonne D1 : `ai_messages INTEGER NOT NULL DEFAULT 0`.
- Resultat (2026-12-11, dit par le proprietaire) : messages et likes testes et fonctionnels.
- Limites : messages texte seulement, pas d'historique transmis a l'IA. A verifier : meme identifiant de message par webhook et par sondage (sinon risque de double reponse).

---

### 2026-12-11 - INCIDENT : commit d20cadf de l'assistant, annule
- Ce qui s'est passe : l'assistant (IA) a ecrit sa propre version de ton / longueur / mots interdits / file "a traiter" et l'a poussee en un seul commit (d20cadf, 20:24 UTC) SANS relire l'etat de main. Le proprietaire avait deja pousse le 2026-12-10 les commits 40e9ca5 (reglages), b98cbb1 (likes) et 5d729c3 (Messenger). Le commit d20cadf a donc ecrase `worker/src/ai.js`, `worker/src/bot.js` et `worker/test/settings.test.js` et ajoute un `worker/migrations/0003_settings.sql` inutile.
- Detection : le `git pull` du proprietaire avait echoue (reseau) alors que ses 79 tests locaux passaient ; l'assistant a compare avec `list_commits`.
- Reparation : `git pull; git revert d20cadf --no-edit; git push` (commit 4a8d089). Resultat : 79 tests OK, travail du proprietaire intact. Rien n'avait ete deploye depuis d20cadf.
- Colonnes D1 : les 6 colonnes de reglages correspondent a celles du code du proprietaire ; `auto_like` et `ai_messages` existaient deja.
- Lecon / regle : avant tout push, relire `list_commits` et les fichiers concernes sur main ; petites modifications ciblees ; ne jamais supposer l'etat du depot ni des colonnes D1.

### 2026-12-12 - Reinstallation de Windows : remise en route
- Constat : depots sauvegardes dans D:\Projets ; seuls Git et Node installes (pas Python).
- Fait : `git config --global --add safe.directory D:/Projets/my-page` (erreur "dubious ownership") ; `git pull` (a jour, a345438) ; 79 tests OK ; `npx wrangler login`.
- Difficulte : premier login sur le mauvais compte Cloudflare (adresse sans 8720) -> "This Worker does not exist on your account [10007]". `npx wrangler logout; npx wrangler login` avec l'adresse en 8720 : `deployments list` montre le Worker (derniere version avant ce jour : 5bd28a8e, correspond a 5d729c3).

### 2026-12-12 - File "a traiter" (mots interdits)
- Fait : table D1 `a_traiter` (voir section 2) ; `worker/src/queue.js` (addToReview, handleReviewList) ; bot.js et messages.js enregistrent le commentaire / message a mot interdit (une seule fois, UNIQUE page_id + item_id) ; route `GET /a-traiter` (jeton Firebase, filtree par uid, 100 elements max, done = 0). Script Node avec sauvegarde. Commit b08b1b3, version 67b843fe. 82 tests OK.
- Resultat en reel : commentaire "c'est arnaque" sur la Page de test -> ligne `comment | c'est arnaque | mot interdit` dans a_traiter, aucune reponse du bot.
- Suite : l'appli devra lire `GET /a-traiter` et marquer `done` (route de mise a jour a ajouter).

### 2026-12-12 - Pause selon le quota Facebook
- Reference : glm_boucle.py (pause_selon_quota, pause_apres_erreur) et glm_manager.py (_lire_usage).
- Fait : colonne `pages.paused_until` ; `worker/src/quota.js` (readUsage, pauseAfterUsage, pauseAfterError, setPause) ; poll.js saute une Page en pause, lit les en-tetes apres la lecture du fil et enregistre la pause, et pause aussi sur une erreur de limite (lecture du fil ou publication d'une reponse). 87 tests OK. Commit fca52b5, version 16abffcf.
- Resultat : `wrangler tail` 5 minutes : `sondage []` chaque minute, aucune erreur ; pas de ligne "pause quota" (quota Facebook bas, normal).
- Suite : publications programmees, puis bascule de la vraie Page.

### 2026-12-12 - Publications programmees (code)
- Fait : `worker/src/posts.js` ; routes `POST /posts`, `GET /posts`, `DELETE /posts/<id>` (jeton Firebase, uid toujours pris du jeton verifie) ; publication par le Cron (`publishDue`, appelee dans `scheduled` apres le sondage). Statuts : pending, publishing (reservation avant l'appel Facebook, anti-doublon), published, error, missed, cancelled. Sur une erreur de limite Facebook, le post repasse en pending et la Page est mise en pause quota. Table `scheduled_posts` recreee avec les bonnes colonnes (l'ancienne, vide, renommee `scheduled_posts_old`). Commit 0fa16a1, deploye (version 5b9807fa). 94 tests OK.
- Limites : voir section 3.

### 2026-12-12 - Test reel des publications programmees
- Difficulte : la copie du jeton vers PowerShell echoue (longueur 0 puis 1, reponse 401), donc impossible d'appeler `POST /posts` a la main.
- Decision du proprietaire : pas de serveur local ni de copie de jeton ; l'appli recuperera le jeton toute seule apres la connexion Google, et ce sera pareil quand l'appli sera publique. Un CORS pour `tools/connect.html` a ete propose par l'assistant puis abandonne (rien n'a ete commite) ; le bouton de test dans `connect.html` n'est pas fait.
- Fait : test du Cron sans jeton, par insertion directe dans D1 (`INSERT INTO scheduled_posts ... SELECT ... FROM pages WHERE page_id = '1489320644265977'`, `publish_at` = maintenant + 120 s, source `manual`), sur la Page de test seulement.
- Resultat : `wrangler tail` : `publications ["published"]` environ 2 minutes plus tard ; le post "Test de publication programmee My Page" est visible sur la Page de test (capture d'ecran du proprietaire).
- Reste a prouver en reel : les routes `POST /posts`, `GET /posts` et `DELETE /posts/<id>` avec un vrai jeton (depuis l'appli Flutter).
- Suite : generation de posts par l'IA (lire glm_manager.py, decider des reglages avec le proprietaire avant de coder).

### 2026-12-13 - Posts ecrits par l'IA
- Fait : `worker/src/aiposts.js` (planification des creneaux, controles du texte, signature et hashtags) ; 2e Cron `*/10 * * * *` ; insertion dans scheduled_posts avec source='ai' (pending en mode auto, draft en mode draft). Commit 2177460, version 06f4efa8.
- Colonnes D1 ajoutees a pages : ai_posts (0 par defaut), ai_posts_mode (auto | draft, auto par defaut), ai_posts_slots (defaut 'mar 09:00,jeu 09:00,sam 09:00', heure locale de la Page), ai_posts_topics (un sujet par ligne), ai_posts_signature, ai_posts_hashtags, ai_posts_links (prefixes de liens autorises). Contexte donne a l'IA : ai_instructions.
- Test reel (Page de test, mode draft) : `posts IA ["draft"]` a 11:40 ; brouillon correct (environ 480 caracteres, signature, 7 hashtags).
- Difficulte : conseil de securite trop affirmatif dans le brouillon.
- Suite : Page de test remise a ai_posts=0, brouillon supprime.

### 2026-12-13 - Brouillons a valider et regle de prudence
- Fait : regle de prudence dans le prompt (pas d'affirmation absolue ni denigrante, pas de conseil technique, medical, financier ou juridique non justifiable) ; route `POST /posts/<id>/approve` ; `DELETE /posts/<id>` annule aussi un brouillon ; brouillon non valide a l'heure -> missed ; tests `test/brouillons.test.js`. Script Node avec sauvegarde (D:\Projets\backup-my-page-brouillons).
- Resultat : 111 tests OK. Commit 0307fdf, deploye (version 22a93d21), les deux Cron sont affiches.
- Reste a prouver en reel : approve et annulation avec un vrai jeton (appli), expiration d'un brouillon, effet de la regle de prudence.
- Suite : test reel en mode auto sur la Page de test, puis bascule de la vraie Page.

### 2026-12-13 - Test reel des posts IA en mode auto
- Page de test : creneau `dim 13:22`, post planifie puis publie a 13:22 sans erreur ; texte prudent, signature, 6 hashtags, aucun emoji. Page remise a ai_posts=0.

### 2026-12-13 - Regles par publication
- Besoin : facebook-manager envoie un guide quand on commente un mot sous UNE publication (automatisations_publications).
- Fait : `rules.post_id` (vide = toute la Page) ; la regle d'une publication passe avant les regles de la Page ; Messenger ignore les regles liees a une publication. Tests `test/regles-publication.test.js`.
- Migration D1 a appliquer AVANT le deploiement : `ALTER TABLE rules ADD COLUMN post_id TEXT`.
- A savoir avant la bascule : keepalive.yml reactive glm-live.yml (utiliser la variable GLM_LIVE=off) ; les posts deja programmes chez Facebook par facebook-manager sortiront quand meme ; ses creneaux sont en UTC (+1 h pour le Niger).

### 2026-12-13 - Bascule de la vraie Page (faite)
- Regles par publication deployees (commit aed4666, version cd26c07b, colonne rules.post_id ajoutee).
- Reglages repris de facebook-data : 7 sujets, signature, hashtags #KIDAS #AboubacarSidik, liens RENDRAX et portfolio, faits et ligne editoriale dans ai_instructions, ton chaleureux, 450 caracteres, likes, regle Guide sur la publication 1330840526788040_122114679063525771.
- Arret de facebook-manager : GLM_LIVE=off puis annulation de l'execution en cours (vers 14:15). Ne pas compter sur la desactivation du workflow : keepalive.yml le reactive.
- Posts deja programmes chez Facebook (verifies dans Meta Business Suite) : 2 photos le 13/12, hors des creneaux ; 1 en echec du 11/12. Rien supprime.
- Activation vers 14:40. Aucune reponse en double observee. Posts IA planifies pour le 15/12 et le 17/12 (un `ia_error` a 14:50, passe au passage suivant).
- Test reel : commentaire `Guide` sous la publication -> guide recu (capture du proprietaire).
- A surveiller : premier post du 15/12 a 19:00 ; premieres reponses IA sur la vraie Page ; le post de samedi 19/12 ; My Page ne connait pas les anciens posts de la Page (risque de sujet repete) ; erreurs ia_error.
- Suite : nettoyage (archiver facebook-manager et facebook-data apres quelques semaines, sans supprimer), puis appli Flutter.

### 2026-12-13 - Routes pour l'appli Flutter
- Fait : `worker/src/api.js` (reglages d'une Page, regles, `done` de la file a traiter), filtre par l'uid du jeton, valeurs controlees, jetons de Page jamais renvoyes. Tests `test/api.test.js`.
- Passer ai_posts a 0 par cette route supprime les posts IA pas encore publies (en SQL direct, ils restent).
- Reste a prouver en reel : ces routes avec un vrai jeton (depuis l'appli).
- Suite : appli Flutter (connexion Google, puis ecrans).

### 2026-12-13 - Modele glm-4.5-flash et fin des phrases de secours
- Constat (captures du proprietaire) : des reponses generiques (`Merci, ca fait plaisir de te lire !`, `Content que ca te parle, merci !`) etaient les phrases de secours codees en dur, publiees quand l'IA echouait ou renvoyait une reponse refusee par le filtre. La raison n'etait pas notee et le commentaire n'etait jamais repris. facebook-manager, lui, ne publie rien en cas d'echec et reessaie au cycle suivant.
- Decision du proprietaire : meme modele que facebook-manager (glm-4.5-flash) et AUCUNE phrase de secours : si l'IA est indisponible, le bot ne fait rien.
- Fait : modele glm-4.5-flash partout (reponses, Messenger, posts IA) ; retrait de FALLBACKS, pickFallback et de la phrase de secours Messenger ; IA en echec ou reponse refusee -> rien n'est publie, la reservation est retiree et le commentaire est repris au passage suivant (5 essais, marqueurs `ia-echec:<id>:<n>` dans processed_events), la raison est dans les journaux (`ia sans reponse`) ; si le modele refuse le champ thinking (HTTP 400), il est retire et la requete refaite, comme dans facebook-manager. Tests `test/ia-echec.test.js`.
- Limites connues (non corrigees) : pour une sous-reponse, l'IA ne recoit que le commentaire racine (pas les reponses de la Page ni le reste du fil) ; le texte de la publication est tronque a 600 caracteres et une video n'est pas visible par l'IA.
- Resultat : 127 tests OK. Commit 382b84b, deploye (version a9f2aa29), les deux Cron sont affiches.
- A prouver en reel : premiere reponse avec glm-4.5-flash ; journaux `ia sans reponse` si l'IA echoue ; reprise d'un commentaire apres un echec ; premier post IA de la vraie Page (15/12 a 19:00) ecrit avec le nouveau modele.
- Suite : envoyer le fil complet et le type de publication a l'IA, verifier ai_instructions de la vraie Page.

### 2026-12-13 - Contexte complet pour l'IA et raison des refus
- Test reel de glm-4.5-flash (apres 382b84b) : question claire au premier niveau -> bonne reponse en moins d'une minute ; reponse refusee par le filtre -> rien n'est publie, reprise une minute plus tard (essai 1/5) : le comportement sans phrase de secours est prouve. Defaut restant : « explique moi en details » sous la reponse de la Page recevait la meme reponse que la question de depart (l'IA ne voyait que le commentaire racine).
- Constat : les webhooks reels (`webhook traite ["replied"]`) n'apportent ni le texte de la publication ni le fil : par cette voie l'IA repondait sans contexte ; seul le sondage les fournissait.
- Fait : nouveau `worker/src/context.js` (type de publication video/photo/lien et titre du media via `attachments`, texte de la publication, fil complet : commentaire racine puis reponses, Page comprise, du plus ancien au plus recent). Le sondage fournit le fil ; pour un webhook, le Worker le lit sur Facebook (1 a 2 appels de plus). Une erreur Facebook sur ce contexte n'empeche jamais la reponse. Consigne ajoutee au prompt : continuer le fil, developper au lieu de repeter, ne pas inventer le contenu d'une video. Les journaux `ia sans reponse` indiquent maintenant le mot ou la regle refuse et le debut du texte. Tests `test/contexte.test.js`.
- A prouver en reel : « Salut » puis « explique moi » dans un fil ; une publication video ; que les appels Facebook de contexte ne declenchent pas de pause quota ; le champ `attachments` accepte par Facebook avec le jeton de Page.
- A faire apres validation : commit, push, deploiement.

### 2026-12-13 - Delai maximal de l'IA et consignes du prompt
- Test reel apres c6f8908 : le fil complet fonctionne (« explique moi en details » comprend qu'on parle du raccourci pour copier ; aucune erreur `contexte publication indisponible`, donc Facebook accepte `attachments`). Attention : sur le web Facebook affiche les reponses dans un autre ordre que sur mobile ; se fier a l'horodatage mobile.
- Defauts restants : la reponse detaillee decrivait ce que « montre la video » (invente : l'IA ne voit pas la video) au lieu d'expliquer ; un avertissement `waitUntil() tasks did not complete` (limite de 30 s apres la reponse du webhook) est apparu a 21:14.
- Constat : les instructions de la vraie Page (ai_instructions) sont courtes et neutres (identite, RENDRAX, portfolio, ton, langue) ; elles ne poussent pas a la promotion. Elles contiennent « Longueur des posts variable... quelques emojis », qui ne concerne que les posts.
- Fait : l'appel a l'IA est coupe apres 20 s (`ia delai depasse`, le commentaire est libere et repris au passage suivant, 5 essais) ; prompt : ne jamais decrire ce que contient une video ou une photo au-dela du texte du post, ne pas renvoyer vers la video, expliquer soi-meme quand on demande d'expliquer, les consignes de posts ne valent pas pour les reponses. Tests `test/delai.test.js`.
- A prouver en reel : « explique moi » donne une vraie explication ; plus d'avertissement waitUntil ; version deployee de c6f8908 a noter (`npx wrangler deployments list`).
- A faire apres validation : commit, push, deploiement.

### 2026-12-17 - Retour a facebook-manager pour la vraie Page
- Decision du proprietaire : desactiver sa Page sur My Page et reactiver facebook-manager (la qualite des reponses IA doit d'abord etre amelioree).
- Verification D1 : vraie Page bot_enabled=0, Page de test bot_enabled=1. Les posts IA n°5 et n°6 (encore pending) ont ete annules (`UPDATE scheduled_posts SET status = 'cancelled' ...`) ; le n°4 (publie) est reste. Reglages ai_posts_* et ai_instructions conserves.
- Suite : mode conversation, teste d'abord sur la Page de test.

### 2026-12-17 - Mode conversation pour les reponses de l'IA
- Constat : l'IA repondait parfois a cote (par exemple l'histoire de la souris sous une video de raccourcis) ; prompt rigide en 7 cas ; filtre de sortie lourd.
- Decision du proprietaire : mode conversation en 3 couches (personnalite modifiable avec exemples de vraies reponses ; contexte automatique ; peu de garde-fous).
- Fait : colonne `pages.ai_persona` (`ALTER TABLE pages ADD COLUMN ai_persona TEXT NOT NULL DEFAULT ''`, appliquee avant le deploiement) ; route de reglages `ai_persona` (api.js) ; nouveau prompt (discuter comme le proprietaire, rester dans le sujet de la publication, expliquer soi-meme, ne rien inventer, repondre "oui, je suis l'assistant de la Page" si on demande si c'est un bot) ; temperature 0,7 ; filtre des nombres de 4 chiffres remplace par un filtre de numeros de telephone ; "gratuit" et "offre" permis. Commit 5cf4197, version 00ee7404, 147 tests OK.
- Test reel (Page de test, personnalite de depart avec exemples inventes) : bon (explication, pas de date inventee) ; defauts : "non" a "tu es un bot ?", question de relance sur le sujet du post a presque chaque reponse, chemin de menus invente. Cause en partie la personnalite de test elle-meme (elle demandait de poser des questions).

### 2026-12-17/18 - Corrections du prompt, mise en forme automatique et anti-repetition
- Prompt : "tu es un bot ?" -> oui (jamais non) ; pas de question apres un remerciement, un compliment ou une question sur le bot ; pas de chemin de menus ; tutoiement ou vouvoiement coherent ; angle de style tire au hasard (6 angles). Commit 016ae86 (deploye, version 2e415740) puis b2a837f.
- Le modele ignorant parfois ces consignes : mise en forme dans le code (`tidyReply`) : question sur le bot -> premiere phrase seulement ; commentaire sans "?" -> question finale retiree si la reponse a une autre phrase ; chemin de menus (" > ") -> reponse refusee, commentaire repris au passage suivant. Personnalite de test v2 (sans relance par question).
- Anti-repetition : deux "Merci beaucoup !" dans un meme fil recevaient exactement la meme phrase (l'IA recopiait sa reponse precedente). Si la reponse ressemble a 80 % a un message precedent de la Page dans le fil, une 2e demande est faite avec rappel de la phrase a ne pas reprendre ; si c'est encore la meme, rien n'est publie. Commit 97b7f36, version 681e6965, 160 tests OK.
- Test reel final : bot -> "Oui, je suis l'assistant de la Page." ; compliment -> simple remerciement ; explication sans chemin de menus ; deux merci -> deux reponses differentes. Le 3e merci n'avait pas de reponse apres 3 minutes (a verifier dans les journaux : `repetition` ou `refusee`).
- Difficulte : un test de la serie a tourne sur l'ancienne version (commit non deploye) ; GitHub est reste en retard jusqu'au push de 97b7f36 (le push avait echoue : fenetre d'autorisation Git fermee). Verifier `git log origin/main` apres chaque bloc commit / push / deploiement.
- Reste a faire : ecrire la personnalite de la vraie Page avec 10 a 15 de ses vraies reponses (commentaire + reponse) ; retester ; puis seulement alors rebasculer la vraie Page.

### 2026-12-22 - Appli en Kotlin et systeme de mise a jour comme MusicPro
- Decision du proprietaire : l'appli ne sera pas en Flutter mais en Kotlin, avec le meme systeme de mise a jour que MusicPro (depot kidasniger/MusicPro, analyse le 2026-12-22 : updater/AppUpdateManager.kt, AppUpdateDialog.kt, workflow build-release.yml).
- Fait : le squelette Flutter (dossier `app/`, workflow `apk.yml`) est supprime du depot. Nouveau dossier `android/` : Gradle 9.3.1, AGP 9.1.1, Kotlin 2.2.10, Jetpack Compose, minSdk 26, targetSdk 35, package `com.kidas.mypage` (applicationId identique au projet Flutter, pour reutiliser le meme google-services.json via GOOGLE_SERVICES_B64). Le wrapper Gradle n'est pas engage : `gradlew` telecharge le jar officiel au premier lancement (mecanisme copie de MusicPro).
- Contenu du squelette : connexion Google (Credential Manager + googleid + Firebase Auth, le jeton Firebase part en Bearer au Worker), liste des Pages (GET /pages), ouverture du flux de connexion d'une Page (GET /pages/connect dans le navigateur), carte Mise a jour avec verification manuelle, icone generee depuis l'ancienne assets/icon.png.
- Systeme de mise a jour (portage de MusicPro) : `updater/AppUpdateManager.kt` interroge `releases/latest` de kidasniger/my-page via l'API GitHub (OkHttp + Moshi reflexif), compare les versions (`1.0-b<N>`), telecharge `MyPage_update.apk` dans le cache avec progression, reprend un APK deja telecharge, nettoie les APK de plus de 24 h, puis installe par FileProvider (permission REQUEST_INSTALL_PACKAGES, renvoi vers les sources inconnues si besoin). `ui/components/AppUpdateDialog.kt` : boite non fermable pendant le telechargement, notes de version nettoiees (emojis et noms techniques retires), boutons Plus tard / Mettre a jour / Installer maintenant / Reessayer. Verification automatique au demarrage apres 900 ms ; une verification manuelle reaffiche la boite meme si elle avait ete fermee.
- CI : `.github/workflows/build-release.yml` remplace `apk.yml`. A chaque push sur main touchant `android/` : decode de google-services.json si le secret existe, keystore depuis KEYSTORE_BASE64 (ou cle temporaire genere si absent, signalee dans la Release), version `1.0-b<run_number>`, `assembleRelease`, APK renomme `MyPage-v...apk`, somme SHA-256 calculee et ajoutee a la Release, Release GitHub creee par softprops/action-gh-release avec les notes du corps du commit. C'est cette Release que l'appli propose a l'installation.
- Secrets GitHub necessaires : GOOGLE_SERVICES_B64 (deja prevu par l'ancien workflow), KEYSTORE_BASE64, STORE_PASSWORD, KEY_PASSWORD (meme keystore et meme alias "upload" que MusicPro possibles ; PLAN.md 8.2 mis a jour).
- Tests worker : 160 tests OK (le dossier worker/ n'est pas modifie).
- Difficulte : la compilation Android ne peut pas etre verifiee sur le poste (pas d'Android Studio ni de SDK) ; c'est GitHub Actions qui la prouve. Trois runs pour y arriver : 13fdef1 (le grep du workflow attrapait un commentaire au lieu du code, argument -PversionName casse), c569b43 (FontWeight.W800/W700 et non w800/w700, FirebaseApp.getApps au lieu de Firebase.getApps, import Button manquant, appel suspend a mettre dans une coroutine), puis succes. Si KEYSTORE_BASE64 n'est pas cree, les Releases successives auront des signatures differentes : les installer comme applications separees, pas comme mises a jour.
- Resultat : Release v1.0-b3 creee automatiquement (tag v1.0-b3, APK MyPage-v1.0-b3.apk de 14 Mo, somme SHA-256 dans la Release, avertissement cle temporaire). Le build passe aussi sans google-services.json (plugin google-services en mode WARN, comme MusicPro) : tant que GOOGLE_SERVICES_B64 n'est pas defini, l'appli s'ouvre sur "La connexion n'est pas encore configuree dans cette version".
- Suite : creer les secrets GitHub (GOOGLE_SERVICES_B64, KEYSTORE_BASE64, STORE_PASSWORD, KEY_PASSWORD), installer l'APK de test et verifier l'affichage, puis ecrans reglages / regles / publications / statistiques dans l'appli Kotlin.

### 2026-12-22 - Premiers ecrans selon la maquette
- Fait : ecran Accueil avec interrupteur du bot (a94ce93) ; splash et presentation (63729ca) ; fond du theme (9f155a1) ; ecran de connexion (749090c) ; choix de la Page dans l'appli, serveur puis appli avec photo (938c838, 626f649) ; barre du bas et statistiques (7f15fee).
- Resultat : teste sur le telephone du proprietaire.
- Ecarts avec la maquette : ecrans "Connecter ta Page" et "Choisis ta Page" plus simples ; pas de cloche ni de bandeau d'alerte sur l'Accueil ; couleurs des cartes et de la barre differentes.
- A noter : /pages/<id>/stats compte le jour en UTC (decalage d'1 h avec le Niger).
- Suite : ecran A traiter (s7, s11), puis Publications (s8, s12, s13), Reponses (s9, s14, s15), Reglages (s10, s16 a s18), pages legales et erreurs (s19 a s22).

### 2026-12-22 - Base visuelle et Accueil complet
- Fait : couleurs, cartes et barre du bas (9f2123f) ; Accueil selon l'ecran 6 ; /pages/<id>/stats renvoie paused_until (test stats.test.js). Pas de migration.
- Provisoire : la cloche affiche un message (pas de notifications) ; "Nouvelle publication" et "Ajouter une regle" ouvrent les onglets ; deconnexion deplacee dans Reglages.

### 2026-12-22 - A traiter (ecrans 7 et 11)
- Fait : liste, glisser pour traiter, detail (445592a) ; auteur, mot interdit et titre de la publication enregistres (migration 0004_a_traiter.sql).
- Limites : les anciens elements n'ont pas ces informations ; message recu par webhook sans nom d'auteur ; message par sondage avec le prenom seul.
- A tester en reel avec un nouveau commentaire, apres la decision de Facebook sur le compte.

### 2026-12-23 - Publications (ecran 8)
- Fait : onglets Programmees, Brouillons, Publiees, etats vides, bouton +.
- Ajout hors maquette : les posts en echec ou manques sont affiches dans Programmees avec une etiquette rouge.
- Manque : nombre de "J'aime" des posts publies (non enregistre par le serveur) ; ecrans 12 et 13 a faire.

### 2026-12-23 - Route "aide de l'IA" pour la nouvelle publication (serveur)
- Fait : `worker/src/aide.js`, route `POST /posts/aide` (jeton Firebase ; `page_id`, `texte` facultatif) qui renvoie `{texte}` sans rien enregistrer ni publier. Memes controles que les posts IA, signature et hashtags de la Page ajoutes. Erreurs : no_context (400), page (404), refus (422), ia (503). Tests `test/aide.test.js`.
- A savoir pour l'ecran 12 : jusqu'a 3 essais de 20 s, l'appli doit attendre au moins 70 s. Pas de limite du nombre de demandes par utilisateur.
- A prouver en reel : la route avec un vrai jeton (depuis l'appli).
- Suite : ecran 12 dans l'appli.

### 2026-12-23 - Nouvelle publication (ecran 12)
- Fait : `NouvellePublicationScreen.kt`, ouverte par le bouton + et par le raccourci de l'Accueil ; publier maintenant ou programmer (heure du Niger), aide de l'IA, apercu, alertes bot en pause et Page ralentie.
- Ecarts avec la maquette : texte "Le post part environ une minute apres" ; apres "Publier" on arrive dans Programmees ; choix de date et heure Android ; apercu en attente sans animation.
- Non compile avant le push (pas de SDK) : GitHub Actions le prouve. A prouver sur le telephone.
- Suite : ecran 13 (detail d'un brouillon, route de modification a ajouter).

### 2026-12-23 - Modifier un post programme (serveur)
- Rectificatif ecran 12 : l'APK a ensuite ete compilee et testee sur le telephone (aide IA et "Programmer" OK ; "Publier" reel non teste).
- Fait : route `PATCH /posts/<id>` (jeton Firebase ; `message`, `publish_at`) pour un post en attente ou un brouillon. Post IA deplace : une ligne annulee garde l'ancien creneau. Tests `test/modifier.test.js`. Pas de migration.
- Demande du proprietaire : dans "Programmees", glisser un post pour Annuler ou Modifier (hors maquette).
- Suite : ce glissement dans l'appli.

### 2026-12-23 - Glisser pour modifier ou annuler (Programmees)
- Route de modification deployee (commit f22c217, version f2c77f91).
- Fait : dans "Programmees", glisser un post en attente vers la gauche : "Modifier" (ecran de publication pre-rempli) et "Annuler" (confirmation). Demande du proprietaire, hors maquette.
- Non compile avant le push (pas de SDK) : GitHub Actions le prouve. A tester sur le telephone.
- Suite : ecran 13 (detail d'un brouillon).

### 2026-12-23 - Detail d'un brouillon (ecran 13)
- Glisser pour modifier ou annuler (commit 3a2e42b) : teste sur le telephone, fonctionne.
- Fait : `BrouillonScreen.kt` (Valider, Modifier, Annuler le brouillon). Pas de changement serveur.
- Ecart avec la maquette, accepte par le proprietaire : texte complet dans la carte, sans pastilles de hashtags ni signature a part. Message different si le bot est en pause.
- Non compile avant le push (pas de SDK) : GitHub Actions le prouve. A tester sur le telephone.
- Suite : ecrans 9, 14 et 15.

### 2026-12-24 - Reponses et Regle (ecrans 9 et 14)
- Ecran Brouillon (ecran 13) : teste sur le telephone, fonctionne.
- Fait : `ReponsesScreens.kt` : liste des regles, ajout, modification, activation, suppression. Pas de changement serveur.
- Ecarts provisoires acceptes : "Une publication" affiche "bientot" (ecran 15) ; les cartes de l'IA affichent "bientot" (ecrans 16 et 17).
- Non compile avant le push (pas de SDK) : GitHub Actions le prouve. A tester sur le telephone.
- Suite : ecran 15 (choix d'une publication).

### 2026-12-24 - Publications de la Page (ecran 15, serveur)
- Ecrans 9 et 14 (commit 49faab0) : testes sur le telephone, fonctionnent.
- Fait : route `GET /fb-posts?page_id=` (10 dernieres publications, une lecture Facebook par appel, pause quota respectee) ; `PATCH /rules/<id>` accepte `post_id`. Tests `test/fbposts.test.js`. Pas de migration. Non teste sur le vrai Facebook.
- Suite : la feuille "Choisir une publication" dans l'appli.

### 2026-12-24 - Choisir une publication (ecran 15, appli)
- Route serveur deployee (commit ef09a9e, version fcc44f21), 174 tests.
- Fait : dans "Regle", "Une publication" ouvre la liste des 10 dernieres publications ; la portee d'une regle existante peut etre changee.
- Ecart : une regle deja liee affiche "Publication deja choisie" tant que la liste n'a pas ete ouverte (pas de lecture Facebook en plus).
- Non compile avant le push (pas de SDK). Lecture reelle de Facebook a tester.
- Suite : ecran 10.

### 2026-12-24 - Reglages (ecran 10)
- Ecran 15 (commit 809f227) : teste sur le telephone, fonctionne.
- Fait : `ReglagesScreen.kt` (compte, Page active, Mes Pages, mode sombre memorise, deconnexion avec confirmation). Carte "Mise a jour" conservee en dessous (hors maquette). Pas de changement serveur.
- Ecarts : Notifications grisee "Bientot" ; Confidentialite, Aide, Supprimer "bientot" ; "Mes Pages" ouvre la connexion (ecran 18 a faire) ; "Page active" ouvre la feuille "Changer de Page".
- Non compile avant le push (pas de SDK). A tester sur le telephone.
- Suite : ecran 16.

### 2026-12-24 - Bouton Retour
- Ecran Reglages (commit 9b389f5) : teste sur le telephone, fonctionne.
- Demande du proprietaire : le Retour ne doit pas ramener a l'Accueil.
- Fait : Retour revient a l'onglet precedent ; apres "Mes Pages" ou "Connecter une Page", on reste sur l'onglet d'origine. Depuis l'Accueil, Retour quitte l'appli.
- Non compile avant le push (pas de SDK). A tester sur le telephone.
- Suite : ecran 16.

---

## 7. Regle de mise a jour (pour toute IA qui reprend)

Apres CHAQUE etape ou modification :
1. Ajouter un rapport a la section 6 (date, ce qui a ete fait, resultat, difficultes, decision, suite).
2. Mettre a jour la section 4 (etat actuel) et la section 5 (plan) si elles changent.
3. Ne jamais ecrire de secret. Les identifiants publics (page_id, id d'app, id de configuration, nom de projet) sont acceptables.
4. Commit et push de ce fichier avec le reste, puis le dire au proprietaire.
