import test from "node:test";
import assert from "node:assert/strict";
import { handlePostApprove, handlePostCancel } from "../src/posts.js";
import { planPosts } from "../src/aiposts.js";

const NOW = 1_800_000_000;
const deps0 = { now: () => NOW, verifyToken: async (t) => { if (t !== "ok") throw new Error("x"); return { uid: "u1" }; } };
const req = (method, auth = "Bearer ok") =>
  new Request("https://x/posts/7/approve", { method, headers: auth ? { Authorization: auth } : {} });

function fakeDb({ changes = 1, pages = [] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => ({ n: 0 }),
        all: async () => ({ results: sql.includes("FROM pages") ? pages : [] }),
        run: async () => ({ meta: { changes, last_row_id: 5 } }),
      };
    },
  };
}

test("brouillon : validation réservée au propriétaire, seulement un brouillon à venir", async () => {
  const db = fakeDb();
  const env = { "my-page-db": db };
  assert.equal((await handlePostApprove(req("POST", null), env, deps0, "7")).status, 401);
  assert.equal((await handlePostApprove(req("POST"), env, deps0, "abc")).status, 400);
  const ok = await handlePostApprove(req("POST"), env, deps0, "7");
  assert.equal(ok.status, 200);
  const upd = db.calls.find((c) => c.sql.includes("SET status = 'pending'"));
  assert.deepEqual(upd.args, [7, "u1", NOW]);
  assert.ok(upd.sql.includes("status = 'draft'") && upd.sql.includes("publish_at > ?3"));
  assert.equal((await handlePostApprove(req("POST"), { "my-page-db": fakeDb({ changes: 0 }) }, deps0, "7")).status, 404);
});

test("brouillon : annulation possible aussi pour un brouillon", async () => {
  const db = fakeDb();
  const r = await handlePostCancel(req("DELETE"), { "my-page-db": db }, deps0, "7");
  assert.equal(r.status, 200);
  const upd = db.calls.find((c) => c.sql.includes("SET status = 'cancelled'"));
  assert.ok(upd.sql.includes("'pending'") && upd.sql.includes("'draft'"));
  assert.deepEqual(upd.args, [7, "u1"]);
});

test("brouillon : non validé à l'heure prévue -> missed (même sans Page en génération)", async () => {
  const db = fakeDb();
  await planPosts({ "my-page-db": db }, { fetchFn: async () => { throw new Error("non"); } }, NOW);
  const upd = db.calls[0];
  assert.ok(upd.sql.includes("status = 'missed'") && upd.sql.includes("status = 'draft'") && upd.sql.includes("publish_at < ?1"));
  assert.deepEqual(upd.args, [NOW]);
});

test("prompt : règle de prudence présente dans les instructions données à l'IA", async () => {
  const page = {
    page_id: "111", uid: "u1", name: "Ma Page", ai_instructions: "Sécurité numérique.", tz_offset: 1,
    ai_posts_mode: "draft", ai_posts_slots: "sam 09:00", ai_posts_topics: "", ai_posts_signature: "",
    ai_posts_hashtags: "", ai_posts_links: "",
  };
  const texte =
    "Astuce du jour : pensez à vérifier régulièrement les autorisations de vos applications. " +
    "Un réflexe simple, cinq minutes par mois, et votre téléphone reste plus sûr. Et vous, quelle appli avez-vous nettoyée en dernier ? 😊";
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ texte, hashtags: [] }) } }] }) };
  };
  const out = await planPosts({ "my-page-db": fakeDb({ pages: [page] }) }, { fetchFn }, NOW);
  assert.deepEqual(out, ["draft"]);
  const system = sent[0].messages[0].content;
  assert.ok(system.includes("affirmation absolue") && system.includes("en cas de doute, reste général"));
});
