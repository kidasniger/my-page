import test from "node:test";
import assert from "node:assert/strict";
import { generateReplyAll } from "../src/ai.js";

const PREV = "Avec plaisir, Aboubacar ! C'est vraiment important de protéger ses données personnelles. 😊";
const thread = [
  { own: false, name: "Aboubacar", text: "Merci beaucoup !" },
  { own: true, text: PREV },
  { own: false, name: "Aboubacar", text: "Merci beaucoup !" },
];
const env = { ZAI_API_KEY: "Z" };

const seq = (replies) => {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    const content = JSON.stringify({ urgence: false, reponse: replies[Math.min(calls.length - 1, replies.length - 1)] });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
  };
  f.calls = calls;
  return f;
};

test("répétition : même réponse que la précédente de la Page -> deuxième essai différent", async () => {
  const f = seq([PREV, "De rien, ravi que ça te serve !"]);
  const r = await generateReplyAll(f, env, { comment: "Merci beaucoup !", thread }, { angle: "" });
  assert.equal(r, "De rien, ravi que ça te serve !");
  assert.equal(f.calls.length, 2);
  const sys2 = f.calls[1].messages[0].content;
  assert.ok(sys2.includes("Ta réponse précédente") && sys2.includes("réponse DIFFÉRENTE") && sys2.includes("Avec plaisir, Aboubacar"));
  assert.ok(!f.calls[0].messages[0].content.includes("Ta réponse précédente"));
});

test("répétition : presque la même réponse (ponctuation, emoji) est reconnue", async () => {
  const f = seq(["Avec plaisir Aboubacar ! C'est vraiment important de protéger ses données personnelles 🙏", "Je t'en prie !"]);
  const r = await generateReplyAll(f, env, { comment: "Merci beaucoup !", thread }, { angle: "" });
  assert.equal(r, "Je t'en prie !");
});

test("répétition : encore la même réponse au deuxième essai -> pas de réponse, motif noté", async () => {
  const f = seq([PREV]);
  const rejects = [];
  const r = await generateReplyAll(f, env, { comment: "Merci beaucoup !", thread }, { angle: "", onReject: (a, b) => rejects.push([a, b]) });
  assert.equal(r, null);
  assert.equal(f.calls.length, 2);
  assert.equal(rejects[0][0], "reponse refusee (repetition)");
});

test("répétition : réponse nouvelle ou fil sans message de la Page -> un seul appel", async () => {
  const f1 = seq(["Avec plaisir !"]);
  assert.equal(await generateReplyAll(f1, env, { comment: "Merci", thread }, { angle: "" }), "Avec plaisir !");
  assert.equal(f1.calls.length, 1);
  const f2 = seq([PREV]);
  assert.equal(await generateReplyAll(f2, env, { comment: "Merci", thread: [{ own: false, text: "Merci" }] }, { angle: "" }), PREV);
  assert.equal(f2.calls.length, 1);
  const f3 = seq([PREV]);
  assert.equal(await generateReplyAll(f3, env, { comment: "Merci" }, { angle: "" }), PREV);
  assert.equal(f3.calls.length, 1);
});
