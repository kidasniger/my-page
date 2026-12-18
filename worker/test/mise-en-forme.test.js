import test from "node:test";
import assert from "node:assert/strict";
import { tidyReply, validateReplyAll, forbiddenDetail, generateReplyAll } from "../src/ai.js";

test("mise en forme : « tu es un bot ? » -> première phrase seulement", () => {
  const r = "Oui, je suis l'assistant de la Page ! Et pour répondre à ta question sur la sécurité, qu'est-ce que tu utilises ?";
  assert.equal(tidyReply(r, "Tu es un bot ?"), "Oui, je suis l'assistant de la Page !");
  assert.equal(tidyReply(r, "t'es une IA ?"), "Oui, je suis l'assistant de la Page !");
});

test("mise en forme : commentaire sans « ? » -> question de relance finale retirée", () => {
  const r = "Merci beaucoup, ça me fait plaisir ! 🙏 Tu utilises déjà la double authentification ?";
  assert.equal(tidyReply(r, "Bravo, super contenu !"), "Merci beaucoup, ça me fait plaisir !");
  assert.equal(tidyReply("Avec plaisir ! Tu en penses quoi ? 😊", "Merci"), "Avec plaisir !");
});

test("mise en forme : question légitime ou réponse d'une seule phrase conservées", () => {
  const r = "C'est une seconde vérification à la connexion. Tu veux que je t'explique comment l'activer ?";
  assert.equal(tidyReply(r, "C'est quoi la double authentification ?"), r);
  assert.equal(tidyReply("Tu l'as déjà activée ?", "Merci"), "Tu l'as déjà activée ?");
  assert.equal(tidyReply("Merci à toi !", "Bravo"), "Merci à toi !");
});

test("chemin de menus refusé, avec le détail dans les journaux", () => {
  assert.equal(validateReplyAll("Va dans Paramètres > Compte > Sécurité pour l'activer."), "contenu interdit");
  assert.ok(forbiddenDetail("Va dans Paramètres > Compte > Sécurité").startsWith("chemin de menus"));
  assert.equal(validateReplyAll("Le principe : une seconde vérification à la connexion."), null);
});

test("generateReplyAll : la question finale est retirée avant l'envoi", async () => {
  const f = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify({ reponse: "Merci Aboubacar, ça fait plaisir ! Tu utilises déjà la double authentification ?" }) } }],
    }),
  });
  const r = await generateReplyAll(f, { ZAI_API_KEY: "Z" }, { comment: "Bravo, super contenu !" }, { angle: "" });
  assert.equal(r, "Merci Aboubacar, ça fait plaisir !");
});
