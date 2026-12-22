import test from "node:test";
import assert from "node:assert/strict";
import { handleReviewList } from "../src/queue.js";
import { handleFeedChange, processWebhook } from "../src/bot.js";

const NOW = 1_800_000_000;

function fakeDb(page) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => page,
        all: async () => ({ results: sql.includes("FROM a_traiter") ? [{ id: 1, message: "x" }] : [] }),
        run: async () => ({ meta: { changes: 1 } }),
      };
    },
  };
}

test("a traiter : commentaire avec mot interdit enregistre, aucune reponse", async () => {
  const db = fakeDb({ uid: "u1", bot_enabled: 1, ai_enabled: 1, banned_words: "arnaque" });
  const env = { "my-page-db": db, REPLY_ALL: "on" };
  const change = { field: "feed", value: { item: "comment", verb: "add", comment_id: "c9", post_id: "p1", parent_id: "p1", from: { id: "9", name: "Awa D" }, message: "C'est une ARNAQUE" } };
  assert.equal(await handleFeedChange(env, {}, "111", change, NOW), "banned");
  const q = db.calls.find((c) => c.sql.includes("INTO a_traiter"));
  assert.deepEqual(q.args, ["u1", "111", "comment", "c9", "C'est une ARNAQUE", "mot interdit", NOW, "Awa D", "arnaque", ""]);
});

test("a traiter : message prive avec mot interdit enregistre", async () => {
  const db = fakeDb({ uid: "u1", bot_enabled: 1, ai_messages: 1, banned_words: "arnaque" });
  const env = { "my-page-db": db };
  const hook = { object: "page", entry: [{ id: "111", messaging: [{ sender: { id: "9" }, message: { mid: "m7", text: "arnaque" } }] }] };
  assert.deepEqual(await processWebhook(env, {}, hook, NOW), ["banned"]);
  const q = db.calls.find((c) => c.sql.includes("INTO a_traiter"));
  assert.equal(q.args[2], "message");
  assert.equal(q.args[3], "m7");
});

test("a traiter : liste 401 sans jeton, sinon filtree par l'uid du jeton", async () => {
  const db = fakeDb({});
  const env = { "my-page-db": db };
  const deps = { verifyToken: async (t) => { if (t !== "ok") throw new Error("x"); return { uid: "u1" }; } };
  const r1 = await handleReviewList(new Request("https://x/a-traiter"), env, deps);
  assert.equal(r1.status, 401);
  const r2 = await handleReviewList(new Request("https://x/a-traiter", { headers: { Authorization: "Bearer ok" } }), env, deps);
  assert.equal(r2.status, 200);
  assert.deepEqual((await r2.json()).items, [{ id: 1, message: "x" }]);
  assert.deepEqual(db.calls[0].args, ["u1"]);
});
