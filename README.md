# Bot Facebook grand public

Application Android (Flutter) qui permet à n'importe quel propriétaire de Page Facebook d'activer un bot : réponses automatiques aux commentaires et à Messenger, publications programmées, statistiques.

**Statut : démarrage du projet.** Voir le plan complet dans [PLAN.md](PLAN.md).

## Architecture (100 % gratuite)

- **GitHub** : code source, tests, compilation de l'APK, Releases
- **Firebase (Spark)** : connexion des utilisateurs et pages légales
- **Cloudflare Workers + D1** : webhooks Meta, moteur du bot, base de données
- **Meta for Developers** : Facebook Login, Pages API, Messenger

## Sécurité

Aucun secret dans ce dépôt public : jetons, clés et fichiers de compte de service restent dans les secrets des services concernés.
