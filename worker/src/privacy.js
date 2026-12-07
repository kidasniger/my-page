// Page publique de confidentialite (exigee par Meta pour publier l'application).

const CONTACT = "aboubacarsidikmoussagarba8720@gmail.com";

const PAGE = `<!doctype html>
<html lang="fr">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>My Page - Politique de confidentialité</title>
<body style="font-family:sans-serif;max-width:680px;margin:auto;padding:24px;line-height:1.5">
<h1>Politique de confidentialité de My Page</h1>
<p>Dernière mise à jour : 7 décembre 2026.</p>
<p>My Page aide les propriétaires de Pages Facebook à répondre automatiquement aux commentaires et aux messages de leur Page.</p>

<h2>Données traitées</h2>
<ul>
<li>Compte : connexion avec Google via Firebase Authentication (identifiant, nom, adresse e-mail).</li>
<li>Pages Facebook connectées : identifiant, nom et jeton d'accès de la Page (chiffré).</li>
<li>Réglages : règles de réponse par mots-clés, consignes et publications programmées.</li>
<li>Commentaires et messages reçus : lus pour préparer une réponse. Leur texte n'est pas enregistré dans notre base ; seul l'identifiant du commentaire traité est conservé pour éviter les doublons.</li>
<li>Statistiques : nombre de réponses par jour et par Page.</li>
</ul>

<h2>Utilisation</h2>
<p>Ces données servent uniquement à faire fonctionner le service. Elles ne sont ni vendues ni utilisées pour de la publicité.</p>

<h2>Prestataires</h2>
<ul>
<li>Cloudflare : hébergement du service, base de données et journaux techniques.</li>
<li>Google Firebase : connexion au compte.</li>
<li>Meta (Facebook) : réception des commentaires et messages, envoi des réponses.</li>
<li>Z.ai : uniquement si le propriétaire de la Page active les réponses par IA ; le texte du commentaire et les consignes de la Page lui sont envoyés pour rédiger la réponse.</li>
</ul>

<h2>Conservation et suppression</h2>
<p>Les données sont conservées tant que la Page est connectée. Pour demander la suppression de vos données, écrivez à <a href="mailto:${CONTACT}">${CONTACT}</a> en indiquant le nom de votre Page. Vous pouvez aussi retirer l'accès de l'application dans les paramètres Facebook (Intégrations professionnelles).</p>

<h2>Contact</h2>
<p><a href="mailto:${CONTACT}">${CONTACT}</a></p>
</body>
</html>`;

export function handlePrivacy() {
  return new Response(PAGE, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
}
