// IA indisponible ou reponse invalide : aucune phrase de secours, nouvel essai au passage suivant.
import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { generateReplyAll } from "../src/ai.js";
import { handleFeedChange } from "../src/bot.js";
import { handleMessage } from "../src/messages.js";

const NOW = 1_800_000_000;
const ZENV = { ZAI_API_KEY: "ZKEY" };
const NOSLEEP = { sleep: async () => {} };
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const http = (status) => ({ ok: false, status, json: async () => ({}) });
const J = (rep) => JSON.stringify({ repondre: true, urgence: false, raison: "x", reponse: rep });
const mk = (...responses) => {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    return responses.length > 1 ? responses.shift() : responses[0];
  };
  f.calls = calls;
  return f;
};

test("le modele utilise est glm-4.5-flash", async () => {
  const f = mk(ok(J("Merci beaucoup !")));
  await generateReplyAll(f, ZENV, { comment: "Bravo" }, NOSLEEP);
  assert.equal(f.calls[0].model, "glm-4.5-flash");
});

test("onReject donne la raison du refus", async () => {
  const why = async (resp) => {
    let r = null;
    const out = await generateReplyAll(mk(resp), ZENV, { comment: "a" }, { ...NOSLEEP, onReject: (x) => { r = x; } });
    assert.equal(out, null);
    return r;
  };
  assert.equal(await why(ok(undefined)), "reponse vide");
  assert.equal(await why(ok("pas du json")), "pas de JSON");
  assert.equal(await why(ok("{pas json}")), "JSON illisible");
  assert.equal(await why(ok('{"x":1}')), "champ reponse absent");
  assert.equal(await why(ok(J("Voir https://a.b"))), "reponse refusee (contenu interdit)");
  assert.equal(await why(ok(J("ok"))), "reponse refusee (longueur)");
});

test("HTTP 400 : le champ thinking est retire et la requete refaite", async () => {
  const f = mk(http(400), ok(J("Merci beaucoup !")));
  const r = await generateReplyAll(f, ZENV, { comment: "Bravo" }, NOSLEEP);
  assert.equal(r, "Merci beaucoup !");
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0].thinking, { type: "disabled" });
  assert.equal(f.calls[1].thinking, undefined);
});

test("HTTP 429 : une seule nouvelle tentative, puis erreur", async () => {
  const f = mk(http(429), http(429));
  await assert.rejects(() => generateReplyAll(f, ZENV, { comment: "a" }, NOSLEEP), /ia 429/);
  assert.equal(f.calls.length, 2);
});

async function harness({ aiFail }) {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = {
    uid: "u1", token_enc: enc.token_enc, token_iv: enc.token_iv, bot_enabled: 1, ai_enabled: 1, ai_messages: 1,
    ai_instructions: "Boutique de pagnes.", ai_daily_cap: 50,
  };
  const events = new Set();
  const db = {
    prepare(sql) {
      let args = [];
      const q = {
        bind(...a) { args = a; return q; },
        first: async () => (sql.includes("FROM stats_daily") ? { ai_replies: 0 } : page),
        all: async () => {
          if (sql.includes("FROM processed_events")) {
            return { results: args.slice(1).filter((k) => events.has(k)).map((event_id) => ({ event_id })) };
          }
          return { results: [] };
        },
        run: async () => {
          if (sql.startsWith("INSERT OR IGNORE INTO processed_events")) {
            if (events.has(args[0])) return { meta: { changes: 0 } };
            events.add(args[0]);
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("DELETE FROM processed_events")) {
            events.delete(args[0]);
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 1 } };
        },
      };
      return q;
    },
  };
  const st = { aiFail, zai: 0, posts: [] };
  let last = "";
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === "api.z.ai") {
      st.zai++;
      if (st.aiFail) return http(500);
      return ok(J("Merci beaucoup !"));
    }
    if (init && init.body) {
      const body = Object.fromEntries(new URLSearchParams(init.body));
      st.posts.push({ path: u.pathname, body });
      last = body.message;
      return { ok: true, status: 200, json: async () => ({ id: "r1" }) };
    }
    return { ok: true, status: 200, json: async () => ({ data: [{ id: "r1", message: last, from: { id: "111" } }] }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", REPLY_ALL: "on", ZAI_API_KEY: "Z", "my-page-db": db };
  return { env, deps: { fetchFn, sleep: async () => {} }, events, st };
}

const comment = () => ({
  field: "feed",
  value: {
    item: "comment", verb: "add", comment_id: "c1", post_id: "p1", parent_id: "p1",
    from: { id: "9", name: "Awa Diallo" }, message: "Belle collection", post_message: "Nouveaux pagnes",
  },
});

test("IA en echec : rien n'est publie, 5 essais, puis le commentaire reste sans reponse", async () => {
  const h = await harness({ aiFail: true });
  for (let i = 1; i <= 5; i++) {
    assert.equal(await handleFeedChange(h.env, h.deps, "111", comment(), NOW), "ai-fail");
    assert.equal(h.events.has("c1"), i === 5, "essai " + i);
  }
  assert.equal(await handleFeedChange(h.env, h.deps, "111", comment(), NOW), "duplicate");
  assert.equal(h.st.zai, 5);
  assert.equal(h.st.posts.length, 0);
});

test("IA en echec puis revenue : le commentaire est repris et recoit une vraie reponse", async () => {
  const h = await harness({ aiFail: true });
  assert.equal(await handleFeedChange(h.env, h.deps, "111", comment(), NOW), "ai-fail");
  assert.equal(h.st.posts.length, 0);
  h.st.aiFail = false;
  assert.equal(await handleFeedChange(h.env, h.deps, "111", comment(), NOW), "replied");
  assert.equal(h.st.posts[0].body.message, "Merci beaucoup !");
});

test("Messenger : IA en echec -> aucun message envoye, reservation retiree", async () => {
  const h = await harness({ aiFail: true });
  const r = await handleMessage(h.env, h.deps, "111", { id: "m1", senderId: "9", text: "Bonjour", firstName: "Awa" }, NOW);
  assert.equal(r, "ai-fail");
  assert.equal(h.st.posts.length, 0);
  assert.equal(h.events.has("msg:m1"), false);
});
