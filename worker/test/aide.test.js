import test from "node:test";
import assert from "node:assert/strict";
import { handlePostAide } from "../src/aide.js";

const LONG =
  "Astuce du jour : pensez à vérifier régulièrement les autorisations de vos applications. " +
  "Un réflexe simple, cinq minutes par mois, et votre téléphone reste plus sûr. Et vous, quelle appli avez-vous nettoyée en dernier ? 😊";

const PAGE = { name: "Test", ai_instructions: "Page de test", ai_posts_signature: "— Test" };

function setup(page = PAGE, reply = JSON.stringify({ texte: LONG, hashtags: ["#Astuce"] })) {
  const writes = [];
  const sent = [];
  const db = {
    prepare(sql) {
      if (!sql.startsWith("SELECT")) writes.push(sql);
      return { bind() { return this; }, first: async () => page, all: async () => ({ results: [] }) };
    },
  };
  const deps = {
    verifyToken: async (t) => { if (t !== "ok") throw new Error("x"); return { uid: "u1" }; },
    fetchFn: async (url, init) => {
      sent.push(JSON.parse(init.body));
      if (reply instanceof Error) throw reply;
      return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    },
    sleep: async () => {},
  };
  return { env: { "my-page-db": db, ZAI_API_KEY: "k" }, deps, sent, writes };
}
const req = (body, auth = "Bearer ok") =>
  new Request("https://x/posts/aide", { method: "POST", headers: { Authorization: auth }, body: JSON.stringify(body) });

test("aide : jeton, Page et contexte controles", async () => {
  const s = setup();
  assert.equal((await handlePostAide(req({ page_id: "111" }, "Bearer non"), s.env, s.deps)).status, 401);
  const none = setup(null);
  assert.equal((await handlePostAide(req({ page_id: "111" }), none.env, none.deps)).status, 404);
  const vide = setup({ name: "Test" });
  const r = await handlePostAide(req({ page_id: "111" }), vide.env, vide.deps);
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, "no_context");
  assert.equal(s.sent.length + none.sent.length + vide.sent.length, 0);
});

test("aide : propose un texte avec signature et hashtags, sans rien ecrire", async () => {
  const s = setup();
  const r = await handlePostAide(req({ page_id: "111", texte: "ouverture samedi" }), s.env, s.deps);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).texte, LONG + "\n\n— Test\n\n#Astuce");
  assert.match(s.sent[0].messages[1].content, /ouverture samedi/);
  assert.equal(s.writes.length, 0);
});

test("aide : IA injoignable ou reponse refusee", async () => {
  const down = setup(PAGE, new Error("reseau"));
  assert.equal((await handlePostAide(req({ page_id: "111" }), down.env, down.deps)).status, 503);
  const bad = setup(PAGE, "pas de json");
  assert.equal((await handlePostAide(req({ page_id: "111" }), bad.env, bad.deps)).status, 422);
});
