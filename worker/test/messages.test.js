import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { processWebhook } from "../src/bot.js";
import { pollMessages } from "../src/messages.js";

const NOW = 1_800_000_000;

async function setup(over = {}) {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "T", "111");
  const page = { uid: "u1", ...enc, bot_enabled: 1, ai_messages: 1, ai_daily_cap: 50, ...over };
  const claimed = new Set();
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        first: async () => (sql.includes("stats_daily") ? null : page),
        all: async () => ({
          results: sql.includes("processed_events") ? args.slice(1).filter((k) => claimed.has(k)).map((k) => ({ event_id: k })) : [],
        }),
        run: async () => {
          if (!sql.includes("processed_events")) return {};
          const fresh = !claimed.has(args[0]);
          claimed.add(args[0]);
          return { meta: { changes: fresh ? 1 : 0 } };
        },
      };
    },
  };
  const sent = [];
  const iso = new Date((NOW - 60) * 1000).toISOString().replace(/\.\d{3}Z$/, "+0000");
  const conv = (id, from) => ({ messages: { data: [{ id, message: "Bonsoir", created_time: iso, from: { id: from, name: "Awa D" } }] } });
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === "api.z.ai") {
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"reponse":"Bonsoir Awa !"}' } }] }) };
    }
    if (init) {
      sent.push({ path: u.pathname, body: Object.fromEntries(init.body) });
      return { ok: true, status: 200, json: async () => ({ message_id: "x" }) };
    }
    return { ok: true, status: 200, json: async () => ({ data: [conv("m1", "9"), conv("m2", "111")] }) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", ZAI_API_KEY: "Z", "my-page-db": db };
  return { env, deps: { fetchFn, sleep: async () => {} }, sent };
}

const hook = (message) => ({ object: "page", entry: [{ id: "111", messaging: [{ sender: { id: "9" }, message }] }] });

test("message : une reponse, puis ni le webhook ni le sondage ne la repetent", async () => {
  const { env, deps, sent } = await setup();
  assert.deepEqual(await processWebhook(env, deps, hook({ mid: "m1", text: "Bonsoir" }), NOW), ["replied"]);
  assert.deepEqual(await processWebhook(env, deps, hook({ mid: "m1", text: "Bonsoir" }), NOW), ["duplicate"]);
  assert.deepEqual(await pollMessages(env, deps, "111", "T", NOW - 3600, NOW), []);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, "/v27.0/111/messages");
  assert.equal(JSON.parse(sent[0].body.message).text, "Bonsoir Awa !");
});

test("sondage : seul le dernier message d'un visiteur recoit une reponse", async () => {
  const { env, deps, sent } = await setup();
  assert.deepEqual(await pollMessages(env, deps, "111", "T", NOW - 3600, NOW), ["replied"]);
  assert.equal(sent.length, 1);
});

test("message : desactive, echo, mot interdit", async () => {
  const off = await setup({ ai_messages: 0 });
  assert.deepEqual(await processWebhook(off.env, off.deps, hook({ mid: "a", text: "Salut" }), NOW), ["disabled"]);
  const on = await setup({ banned_words: "arnaque" });
  assert.deepEqual(await processWebhook(on.env, on.deps, hook({ mid: "b", text: "Salut", is_echo: true }), NOW), []);
  assert.deepEqual(await processWebhook(on.env, on.deps, hook({ mid: "c", text: "arnaque" }), NOW), ["banned"]);
  assert.equal(off.sent.length + on.sent.length, 0);
});
