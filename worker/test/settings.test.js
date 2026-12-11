import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { handleFeedChange, bannedWord, withName } from "../src/bot.js";
import { generateReplyAll, validateReplyAll, systemAll, lengthKey, replyMaxLen, toneKey, TONS } from "../src/ai.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const NOW = 1_800_000_000;
const env0 = { ZAI_API_KEY: "ZKEY" };
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const mk = (r) => { const calls = []; const f = async (u, i) => { calls.push(JSON.parse(i.body)); return r; }; f.calls = calls; return f; };
const J = (rep) => JSON.stringify({ repondre: true, urgence: false, raison: "x", reponse: rep });

test("bannedWord : sans accents ni majuscules, une expression par ligne, mots d'un caractere ignores", () => {
  assert.equal(bannedWord("Quel est le PRIX ?", "prix"), "prix");
  assert.equal(bannedWord("Très ÉNERVÉ ici", "enerve"), "enerve");
  assert.equal(bannedWord("achetez vite maintenant", "foo\nachetez vite"), "achetez vite");
  assert.equal(bannedWord("achetez vite", "foo;achetez vite"), "achetez vite");
  assert.equal(bannedWord("bonjour", "a"), null);
  assert.equal(bannedWord("bonjour", ""), null);
  assert.equal(bannedWord("bonjour", null), null);
  assert.equal(bannedWord("bonjour", undefined), null);
});

test("ton et longueur : valeurs inconnues ou absentes = comportement historique", () => {
  assert.equal(toneKey(undefined), "chaleureux");
  assert.equal(toneKey("nimporte"), "chaleureux");
  assert.equal(toneKey("direct"), "direct");
  assert.equal(lengthKey(undefined), "normale");
  assert.equal(lengthKey(null), "normale");
  assert.equal(lengthKey(200), "normale");
  assert.equal(lengthKey(140), "courte");
  assert.equal(lengthKey(450), "detaillee");
  assert.equal(replyMaxLen(200), 280);
  const def = systemAll(undefined, undefined);
  assert.ok(def.includes("1 à 2 phrases, 280 caractères maximum, même langue que le commentaire, chaleureuse et naturelle (tutoie sauf si la personne vouvoie), sans lien"));
  assert.ok(!def.includes("{{"));
});

test("ton et longueur : injectes dans le prompt", () => {
  const s = systemAll("neutre", 100);
  assert.ok(s.includes("1 phrase, 140 caractères maximum"));
  assert.ok(s.includes(TONS.neutre));
  assert.ok(systemAll("direct", 400).includes("2 à 3 phrases, 450 caractères maximum"));
});

test("generateReplyAll : la longueur maximale suit le reglage", async () => {
  const long = "a".repeat(200) + " merci beaucoup";
  assert.equal(await generateReplyAll(mk(ok(J(long))), env0, { comment: "x", maxLen: 100 }), null);
  assert.equal(await generateReplyAll(mk(ok(J(long))), env0, { comment: "x", maxLen: 450 }), long);
  assert.equal(await generateReplyAll(mk(ok(J(long))), env0, { comment: "x" }), long.length > 280 ? null : long);
  assert.equal(validateReplyAll("a".repeat(141), 140), "longueur");
  const f = mk(ok(J("Merci beaucoup !")));
  await generateReplyAll(f, env0, { comment: "x", tone: "neutre", maxLen: 100 });
  const sys = f.calls[0].messages[0].content;
  assert.ok(sys.includes("1 phrase, 140 caractères maximum") && sys.includes(TONS.neutre));
});

async function setup(pageOver = {}) {
  const TOKEN_KEY = key();
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = { uid: "u1", token_enc: enc.token_enc, token_iv: enc.token_iv, bot_enabled: 1, ai_enabled: 1, ai_instructions: "Boutique.", ai_daily_cap: 50, ...pageOver };
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => (sql.includes("FROM stats_daily") ? { ai_replies: 0 } : page),
        all: async () => ({ results: [] }),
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
      return ok(J("Merci beaucoup !"));
    }
    if (init && init.body) {
      const body = Object.fromEntries(new URLSearchParams(init.body));
      posts.push({ path: u.pathname, body });
      last = body.message;
      return { ok: true, status: 200, json: async () => ({ id: "r1" }) };
    }
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "r1", message: last, from: { id: "111" } }] }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", REPLY_ALL: "on", ZAI_API_KEY: "Z", "my-page-db": db };
  return { env, deps: { fetchFn, sleep: async () => {} }, db, posts, zai };
}

const comment = (over = {}) => ({
  field: "feed",
  value: { item: "comment", verb: "add", comment_id: "c1", post_id: "p1", parent_id: "p1", from: { id: "9", name: "Awa Diallo" }, message: "Belle collection", post_message: "Nouveaux pagnes", ...over },
});

test("mot interdit : aucune reponse, commentaire range dans a_traiter et marque traite", async () => {
  const { env, deps, db, posts, zai } = await setup({ banned_words: "arnaque\nescroc" });
  const r = await handleFeedChange(env, deps, "111", comment({ message: "C'est une ARNAQUE !" }), NOW);
  assert.equal(r, "blocked");
  assert.equal(posts.length, 0);
  assert.equal(zai.length, 0);
  const q = db.calls.find((c) => c.sql.includes("INTO a_traiter"));
  assert.deepEqual(q.args, ["u1", "111", "c1", "C'est une ARNAQUE !", "mot interdit : arnaque", NOW]);
  assert.ok(db.calls.some((c) => c.sql.includes("INTO processed_events")));
  assert.equal(db.calls.some((c) => c.sql.includes("INTO stats_daily")), false);
});

test("sans mot interdit (ou colonne absente) : reponse normale", async () => {
  const a = await setup({ banned_words: "arnaque" });
  assert.equal(await handleFeedChange(a.env, a.deps, "111", comment(), NOW), "replied");
  const b = await setup({});
  assert.equal(await handleFeedChange(b.env, b.deps, "111", comment(), NOW), "replied");
  assert.equal(b.posts[0].body.message, "Merci beaucoup !");
});

test("ton et longueur de la Page transmis a l'IA ; prenom ajoute selon la longueur", async () => {
  const { env, deps, zai, posts } = await setup({ ai_tone: "direct", ai_max_len: 450 });
  const r = await handleFeedChange(env, deps, "111", comment({ comment_id: "c7", parent_id: "root1", root_id: "root1" }), NOW);
  assert.equal(r, "replied");
  assert.ok(zai[0].messages[0].content.includes(TONS.direct));
  assert.ok(zai[0].messages[0].content.includes("450 caractères"));
  assert.equal(posts[0].path, "/v27.0/root1/comments");
  assert.equal(posts[0].body.message, "Awa, merci beaucoup !");
  assert.equal(withName("Merci", "Awa", 300), "Awa, merci");
});
