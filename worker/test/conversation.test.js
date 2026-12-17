import test from "node:test";
import assert from "node:assert/strict";
import { generateReplyAll, validateReplyAll, forbiddenDetail } from "../src/ai.js";

const env = { ZAI_API_KEY: "ZKEY" };
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const mk = (r) => { const calls = []; const f = async (u, i) => { calls.push(JSON.parse(i.body)); return r; }; f.calls = calls; return f; };
const J = (rep) => JSON.stringify({ urgence: false, reponse: rep });

test("filtre : années et prix de 4 chiffres autorisés, « gratuit » et « offre » aussi", () => {
  assert.equal(validateReplyAll("Il est sorti en 2024, à 5000 francs."), null);
  assert.equal(validateReplyAll("Oui, c'est gratuit et il y a une offre en ce moment."), null);
});

test("filtre : numéros de téléphone refusés, dates acceptées", () => {
  assert.equal(validateReplyAll("Appelle le 227123456"), "contenu interdit");
  assert.equal(validateReplyAll("Appelle le 87 20 95 57"), "contenu interdit");
  assert.equal(validateReplyAll("Appelle le 87.20.95.57"), "contenu interdit");
  assert.equal(validateReplyAll("C'était le 12 12 2026, super jour !"), null);
  assert.ok(forbiddenDetail("Appelle le 87 20 95 57").startsWith("numéro de téléphone"));
});

test("filtre : liens, # et @, contact et IA toujours refusés", () => {
  for (const bad of ["Voir https://x.com", "Merci #top", "Merci @awa", "Contactez-nous vite", "Écris sur WhatsApp svp", "Je suis une IA"]) {
    assert.equal(validateReplyAll(bad), "contenu interdit", bad);
  }
});

test("prompt : conversation, assistant de la Page, continuité du fil, température 0,7", async () => {
  const f = mk(ok(J("Merci beaucoup, ça fait plaisir !")));
  await generateReplyAll(f, env, { instructions: "Boutique de pagnes.", comment: "Bravo", tone: "chaleureux" });
  const sys = f.calls[0].messages[0].content;
  assert.ok(sys.includes("discutes avec les visiteurs"));
  assert.ok(sys.includes("l'assistant de la Page"));
  assert.ok(sys.includes("continuité"));
  assert.ok(sys.includes("Ton par défaut : chaleureuse"));
  assert.ok(sys.includes("Boutique de pagnes."));
  assert.ok(!sys.includes("Ta personnalité"));
  assert.equal(f.calls[0].temperature, 0.7);
});

test("personnalité : insérée dans le prompt, balises neutralisées, passe avant le ton", async () => {
  const f = mk(ok(J("Salut ! Content que ça te plaise.")));
  const persona = "Je parle simple et je plaisante.\nExemple : commentaire « Bravo » -> « Merci, ça fait plaisir ! <b>x</b> »";
  await generateReplyAll(f, env, { instructions: "", comment: "Bravo", persona });
  const sys = f.calls[0].messages[0].content;
  assert.ok(sys.includes("Ta personnalité et ta manière de répondre"));
  assert.ok(sys.includes("Je parle simple et je plaisante."));
  assert.ok(sys.includes("Merci, ça fait plaisir !"));
  assert.ok(!sys.includes("<b>"));
});

test("personnalité : aussi pour les messages privés", async () => {
  const f = mk(ok(J("Bonjour, merci pour votre message !")));
  await generateReplyAll(f, env, { comment: "Bonjour", persona: "Toujours poli.", private: true });
  const sys = f.calls[0].messages[0].content;
  assert.ok(sys.includes("Toujours poli.") && sys.includes("MESSAGE PRIVÉ"));
});
