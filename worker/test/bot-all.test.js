import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { handleFeedChange, withName } from "../src/bot.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const NOW = 1_800_000_000;
const JSON_OK = '{"repondre":true,"urgence":false,"raison":"x","reponse":"Merci beaucoup !"}';

async function setup({ rules = [], aiText = JSON_OK, aiFail = false, verify = true, aiOn = true } = {}) {
  const TOKEN_KEY = key();
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = { uid: "u1", token_enc: enc.token_enc, token_iv: enc.token_iv, bot_enabled: 1, ai_enabled: aiOn ? 1 : 0, ai_instructions: "Boutique de pagnes.", ai_daily_cap: 50 };
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => (sql.includes("FROM stats_daily") ? { ai_replies: 0 } : page),
        all: async () => ({ results: rules }),
        run: async () => ({ meta: { changes: 1 } }),
      };
    },
  };
  const posts = [];
  const zai = [];
  let last = "";
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === "api.z.ai") {
      zai.push(JSON.parse(init.body));
      if (aiFail) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: aiText } }] }) };
    }
    if (init && init.body) {
      const body = Object.fromEntries(new URLSearchParams(init.body));
      posts.push({ path: u.pathname, body });
      last = body.message;
      return { ok: true, status: 200, json: async () => ({ id: "r1" }) };
    }
    const data = verify ? [{ id: "r1", message: last, from: { id: "111" } }] : [];
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", REPLY_ALL: "on", ZAI_API_KEY: "Z", "my-page-db": db };
  return { env, deps: { fetchFn, sleep: async () => {} }, db, posts, zai };
}

const comment = (over = {}) => ({
  field: "feed",
  value: { item: "comment", verb: "add", comment_id: "c1", post_id: "p1", parent_id: "p1", from: { id: "9", name: "Awa Diallo" }, message: "Belle collection", post_message: "Nouveaux pagnes", ...over },
});

test("withName : prenom ajoute en minuscule, pas de doublon", () => {
  assert.equal(withName("Merci beaucoup !", "Awa"), "Awa, merci beaucoup !");
  assert.equal(withName("Awa, merci", "Awa"), "Awa, merci");
  assert.equal(withName("OK merci", "Awa"), "Awa, OK merci");
  assert.equal(withName("Merci", ""), "Merci");
});

test("commentaire sans regle : l'IA repond, reponse verifiee, statistique IA", async () => {
  const { env, deps, db, posts, zai } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "replied");
  assert.equal(posts[0].path, "/v27.0/c1/comments");
  assert.equal(posts[0].body.message, "Merci beaucoup !");
  assert.ok(zai[0].messages[1].content.includes("Nouveaux pagnes"));
  assert.ok(zai[0].messages[1].content.includes("Prénom de la personne : Awa"));
  const stats = db.calls.find((c) => c.sql.includes("INTO stats_daily"));
  assert.deepEqual(stats.args, ["u1", "111", "2027-01-15", 1]);
});

test("sous-reponse : publiee sous le commentaire racine avec le prenom", async () => {
  const { env, deps, posts, zai } = await setup();
  const r = await handleFeedChange(env, deps, "111", comment({ comment_id: "c5", parent_id: "root1", root_id: "root1", parent_message: "Quel prix ?" }), NOW);
  assert.equal(r, "replied");
  assert.equal(posts[0].path, "/v27.0/root1/comments");
  assert.equal(posts[0].body.message, "Awa, merci beaucoup !");
  assert.ok(zai[0].messages[1].content.includes("Quel prix ?"));
});

test("la Page a deja repondu dans le fil : aucune reponse", async () => {
  const { env, deps, posts } = await setup();
  assert.equal(await handleFeedChange(env, deps, "111", comment({ page_replied: true }), NOW), "page-replied");
  assert.equal(posts.length, 0);
});

test("reponse IA invalide (lien) : rien n'est publie, aucune phrase de secours", async () => {
  const bad = '{"repondre":true,"reponse":"Voir https://exemple.com pour tout savoir"}';
  const { env, deps, posts } = await setup({ aiText: bad });
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "ai-fail");
  assert.equal(posts.length, 0);
});

test("IA indisponible : rien n'est publie, la reservation est retiree pour un nouvel essai", async () => {
  const { env, deps, posts, db } = await setup({ aiFail: true });
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "ai-fail");
  assert.equal(posts.length, 0);
  assert.ok(db.calls.some((c) => c.sql.includes("DELETE FROM processed_events")));
});

test("reponse non visible dans le fil : unverified, aucune statistique", async () => {
  const { env, deps, db } = await setup({ verify: false });
  assert.equal(await handleFeedChange(env, deps, "111", comment(), NOW), "unverified");
  assert.equal(db.calls.some((c) => c.sql.includes("INTO stats_daily")), false);
});

test("une regle a mots-cles reste prioritaire, prenom ajoute en sous-reponse", async () => {
  const { env, deps, posts, zai } = await setup({ rules: [{ id: 1, keyword: "prix", reply: "Voir le catalogue.", active: 1 }] });
  const r = await handleFeedChange(env, deps, "111", comment({ message: "Le prix ?", parent_id: "root1", root_id: "root1" }), NOW);
  assert.equal(r, "replied");
  assert.equal(zai.length, 0);
  assert.equal(posts[0].path, "/v27.0/root1/comments");
  assert.equal(posts[0].body.message, "Awa, voir le catalogue.");
});
