// Delai maximal de l'IA (20 s) et consignes du prompt : expliquer soi-meme, ne pas decrire une video.
import test from "node:test";
import assert from "node:assert/strict";
import { generateReplyAll } from "../src/ai.js";

const J = (rep) => JSON.stringify({ repondre: true, urgence: false, raison: "x", reponse: rep });
const okAi = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });

test("delai depasse : l'appel a l'IA est coupe et une erreur claire est levee", async () => {
  const f = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
  const t0 = Date.now();
  // AbortSignal.timeout ne retient pas la boucle d'evenements de Node : on la garde active pendant le test.
  const keepAlive = setInterval(() => {}, 100);
  try {
    await assert.rejects(
      () => generateReplyAll(f, { ZAI_API_KEY: "Z" }, { comment: "a" }, { sleep: async () => {}, timeoutMs: 1000 }),
      /ia delai depasse/
    );
  } finally {
    clearInterval(keepAlive);
  }
  assert.ok(Date.now() - t0 < 4000);
});

test("sans delai depasse : la reponse arrive normalement avec un signal d'annulation", async () => {
  let signal = null;
  const f = async (url, init) => {
    signal = init.signal;
    return okAi(J("Merci beaucoup !"));
  };
  const r = await generateReplyAll(f, { ZAI_API_KEY: "Z" }, { comment: "Bravo" }, { sleep: async () => {} });
  assert.equal(r, "Merci beaucoup !");
  assert.ok(signal && signal.aborted === false);
});

test("prompt : expliquer soi-meme, ne pas decrire la video, consignes de posts ignorees", async () => {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    return okAi(J("Voici l'explication."));
  };
  await generateReplyAll(f, { ZAI_API_KEY: "Z" }, { comment: "explique moi" }, { sleep: async () => {} });
  const sys = calls[0].messages[0].content;
  assert.ok(sys.includes("ne renvoie pas la personne vers la vidéo"));
  assert.ok(sys.includes("explique-le concrètement toi-même"));
  assert.ok(sys.includes("ne s'appliquent pas aux réponses"));
});
