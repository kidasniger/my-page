import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { matchRule, handleFeedChange, processWebhook } from "../src/bot.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const NOW = 1_800_000_000; // 2027-01-15 UTC

async function setup({ botEnabled = 1, rules, claimChanges = 1 } = {}) {
  const TOKEN_KEY = key();
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = { uid: "u1", token_enc: enc.token_enc, token_iv: enc.token_iv, bot_enabled: botEnabled };
  const rows = rules || [{ id: 1, keyword: "prix", reply: "Voir le catalogue.", active: 1 }];
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) {
          c.args = a;
          return this;
        },
        first: async () => page,
        all: async () => ({ results: rows }),
        run: async () => ({ meta: { changes: sql.includes("processed_events") ? claimChanges : 1 } }),
      };
    },
  };
  const fetchCalls = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    fetchCalls.push({ path: u.pathname, body: init && init.body ? Object.fromEntries(new URLSearchParams(init.body)) : null });
    return { ok: true, json: async () => ({ id: "c2" }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db };
  return { env, deps: { fetchFn }, db, fetchCalls };
}

const comment = (over = {}) => ({
  field: "feed",
  value: {
    item: "comment",
    verb: "add",
    comment_id: "c1",
    post_id: "p1",
    parent_id: "p1",
    from: { id: "999", name: "Client" },
    message: "Quel est le PRIX ?",
    ...over,
  },
});

test("matchRule : insensible a la casse, ignore les regles inactives ou vides", () => {
  const rules = [
    { keyword: "", reply: "vide", active: 1 },
    { keyword: "livraison", reply: "inactive", active: 0 },
    { keyword: "Prix", reply: "ok", active: 1 },
  ];
  assert.equal(matchRule(rules, "quel PRIX ?").reply, "ok");
  assert.equal(matchRule(rules, "livraison svp"), null);
  assert.equal(matchRule(rules, "bonjour"), null);
});

test("commentaire correspondant : reponse envoyee avec le jeton dechiffre, statistique mise a jour", async () => {
  const { env, deps, db, fetchCalls } = await setup();
  const r = await handleFeedChange(env, deps, "111", comment(), NOW);
  assert.equal(r, "replied");
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].path, "/v27.0/c1/comments");
  assert.equal(fetchCalls[0].body.message, "Voir le catalogue.");
  assert.equal(fetchCalls[0].body.access_token, "PAGETOKEN");
  const stats = db.calls.find((c) => c.sql.includes("stats_daily"));
  assert.deepEqual(stats.args, ["u1", "111", "2027-01-15"]);
});

test("les regles sont lues avec le page_id et l'uid de la Page", async () => {
  const { env, deps, db } = await setup();
  await handleFeedChange(env, deps, "111", comment(), NOW);
  const q = db.calls.find((c) => c.sql.includes("FROM rules"));
  assert.deepEqual(q.args, ["111", "u1"]);
});

test("anti-doublon : evenement deja traite -> aucune reponse", async () => {
  const { env, deps, fetchCalls } = await setup({ claimChanges: 0 });
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "duplicate");
  assert.equal(fetchCalls.length, 0);
});

test("commentaire de la Page elle-meme ignore (pas de boucle)", async () => {
  const { env, deps, fetchCalls } = await setup();
  const r = await handleFeedChange(env, deps, "111", comment({ from: { id: "111" } }), NOW);
  assert.equal(r, "self");
  assert.equal(fetchCalls.length, 0);
});

test("reponse imbriquee ignoree", async () => {
  const { env, deps, fetchCalls } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ parent_id: "c0" }), NOW), "thread");
  assert.equal(fetchCalls.length, 0);
});

test("bot desactive : aucune reponse", async () => {
  const { env, deps, fetchCalls } = await setup({ botEnabled: 0 });
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "disabled");
  assert.equal(fetchCalls.length, 0);
});

test("aucune regle ne correspond : aucune reponse", async () => {
  const { env, deps, fetchCalls } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ message: "bonjour" }), NOW), "no-rule");
  assert.equal(fetchCalls.length, 0);
});

test("evenements autres que commentaire ajoute ignores", async () => {
  const { env, deps } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ verb: "edited" }), NOW), "ignored");
  assert.equal(await handleFeedChange(env, deps, "111", comment({ item: "post" }), NOW), "ignored");
  assert.equal(await handleFeedChange(env, deps, "111", { field: "messages", value: {} }, NOW), "ignored");
});

test("processWebhook : parcourt entry/changes et survit a une erreur Facebook", async () => {
  const { env, db } = await setup();
  const fetchFn = async () => ({ ok: false, json: async () => ({ error: { code: 190 } }) });
  const body = { object: "page", entry: [{ id: "111", changes: [comment()] }] };
  const r = await processWebhook(env, { fetchFn }, body, NOW);
  assert.deepEqual(r, ["error"]);
  assert.equal(db.calls.some((c) => c.sql.includes("stats_daily")), false);
  assert.deepEqual(await processWebhook(env, { fetchFn }, { object: "user" }, NOW), []);
  assert.deepEqual(await processWebhook(env, { fetchFn }, null, NOW), []);
});
