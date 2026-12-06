import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { matchRule, handleFeedChange, processWebhook } from "../src/bot.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const NOW = 1_800_000_000; // 2027-01-15 UTC

async function setup({ botEnabled = 1, rules, claimChanges = 1, ai = {}, zaiKey = "ZKEY" } = {}) {
  const TOKEN_KEY = key();
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = {
    uid: "u1",
    token_enc: enc.token_enc,
    token_iv: enc.token_iv,
    bot_enabled: botEnabled,
    ai_enabled: ai.enabled ? 1 : 0,
    ai_instructions: ai.instructions || null,
    ai_daily_cap: ai.cap === undefined ? 50 : ai.cap,
  };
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
        first: async () => (sql.includes("FROM stats_daily") ? { ai_replies: ai.used || 0 } : page),
        all: async () => ({ results: rows }),
        run: async () => ({ meta: { changes: sql.includes("processed_events") ? claimChanges : 1 } }),
      };
    },
  };
  const fetchCalls = [];
  const zaiCalls = [];
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === "api.z.ai") {
      zaiCalls.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: ai.text === undefined ? "Bonjour, merci !" : ai.text } }] }) };
    }
    fetchCalls.push({ path: u.pathname, body: init && init.body ? Object.fromEntries(new URLSearchParams(init.body)) : null });
    return { ok: true, status: 200, json: async () => ({ id: "c2" }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db };
  if (zaiKey) env.ZAI_API_KEY = zaiKey;
  return { env, deps: { fetchFn, sleep: async () => {} }, db, fetchCalls, zaiCalls };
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
  const stats = db.calls.find((c) => c.sql.includes("INTO stats_daily"));
  assert.deepEqual(stats.args, ["u1", "111", "2027-01-15", 0]);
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

test("aucune regle ne correspond et IA desactivee : aucune reponse", async () => {
  const { env, deps, fetchCalls, zaiCalls } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ message: "bonjour" }), NOW), "no-rule");
  assert.equal(fetchCalls.length, 0);
  assert.equal(zaiCalls.length, 0);
});

test("evenements autres que commentaire ajoute ignores", async () => {
  const { env, deps } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ verb: "edited" }), NOW), "ignored");
  assert.equal(await handleFeedChange(env, deps, "111", comment({ item: "post" }), NOW), "ignored");
  assert.equal(await handleFeedChange(env, deps, "111", { field: "messages", value: {} }, NOW), "ignored");
});

test("processWebhook : parcourt entry/changes et survit a une erreur Facebook", async () => {
  const { env, db } = await setup();
  const fetchFn = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 190 } }) });
  const body = { object: "page", entry: [{ id: "111", changes: [comment()] }] };
  const r = await processWebhook(env, { fetchFn }, body, NOW);
  assert.deepEqual(r, ["error"]);
  assert.equal(db.calls.some((c) => c.sql.includes("INTO stats_daily")), false);
  assert.deepEqual(await processWebhook(env, { fetchFn }, { object: "user" }, NOW), []);
  assert.deepEqual(await processWebhook(env, { fetchFn }, null, NOW), []);
});

test("IA : repond quand aucune regle ne correspond, statistique IA incrementee", async () => {
  const { env, deps, db, fetchCalls, zaiCalls } = await setup({
    ai: { enabled: true, instructions: "Livraison à Niamey.", text: "Oui, nous livrons à Niamey." },
  });
  const r = await handleFeedChange(env, deps, "111", comment({ message: "Vous livrez ?" }), NOW);
  assert.equal(r, "replied");
  assert.equal(zaiCalls.length, 1);
  assert.ok(zaiCalls[0].messages[0].content.includes("Livraison à Niamey."));
  assert.equal(fetchCalls[0].body.message, "Oui, nous livrons à Niamey.");
  const stats = db.calls.find((c) => c.sql.includes("INTO stats_daily"));
  assert.deepEqual(stats.args, ["u1", "111", "2027-01-15", 1]);
});

test("IA : une regle par mots-cles a toujours la priorite", async () => {
  const { env, deps, fetchCalls, zaiCalls } = await setup({ ai: { enabled: true } });
  const r = await handleFeedChange(env, deps, "111", comment(), NOW);
  assert.equal(r, "replied");
  assert.equal(zaiCalls.length, 0);
  assert.equal(fetchCalls[0].body.message, "Voir le catalogue.");
});

test("IA : plafond journalier atteint -> aucun appel IA ni reponse", async () => {
  const { env, deps, fetchCalls, zaiCalls } = await setup({ ai: { enabled: true, cap: 2, used: 2 } });
  assert.equal(await handleFeedChange(env, deps, "111", comment({ message: "Vous livrez ?" }), NOW), "ai-cap");
  assert.equal(zaiCalls.length, 0);
  assert.equal(fetchCalls.length, 0);
});

test("IA : NO_REPLY -> aucune reponse publiee, aucune statistique", async () => {
  const { env, deps, db, fetchCalls } = await setup({ ai: { enabled: true, text: "NO_REPLY" } });
  assert.equal(await handleFeedChange(env, deps, "111", comment({ message: "achetez mon produit" }), NOW), "ai-skip");
  assert.equal(fetchCalls.length, 0);
  assert.equal(db.calls.some((c) => c.sql.includes("INTO stats_daily")), false);
});

test("IA : sans cle ZAI_API_KEY, pas d'appel IA", async () => {
  const { env, deps, zaiCalls } = await setup({ ai: { enabled: true }, zaiKey: null });
  assert.equal(await handleFeedChange(env, deps, "111", comment({ message: "Vous livrez ?" }), NOW), "no-rule");
  assert.equal(zaiCalls.length, 0);
});
