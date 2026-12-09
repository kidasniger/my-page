import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { fetchRecentComments, pollPages } from "../src/poll.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const NOW = 1_800_000_000;
const iso = (secAgo) => new Date((NOW - secAgo) * 1000).toISOString().replace(/\.\d{3}Z$/, "+0000");

async function setup({ processed = [], feed, pages } = {}) {
  const TOKEN_KEY = key();
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const rows = pages || [{ page_id: "111", token_enc: enc.token_enc, token_iv: enc.token_iv }];
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        all: async () =>
          sql.includes("FROM processed_events")
            ? { results: processed.map((id) => ({ event_id: id })) }
            : { results: rows },
      };
    },
  };
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return { ok: true, status: 200, json: async () => feed || { data: [] } };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db };
  return { env, deps: { fetchFn }, db, urls };
}

const feedWith = (comments) => ({ data: [{ id: "p1", message: "Nouveau post", comments: { data: comments } }] });

test("fetchRecentComments : filtre par date, ignore messages vides, tri du plus recent au plus ancien", async () => {
  const fetchFn = async () => ({
    ok: true,
    json: async () =>
      feedWith([
        { id: "old", message: "vieux", created_time: iso(50000), from: { id: "9" } },
        { id: "a", message: "A", created_time: iso(120), from: { id: "9" } },
        { id: "b", message: "B", created_time: iso(30), from: { id: "8" } },
        { id: "e", message: "", created_time: iso(10) },
      ]),
  });
  const r = await fetchRecentComments(fetchFn, { version: "v27.0", pageId: "111", pageToken: "T", since: NOW - 600 });
  assert.deepEqual(r.map((c) => c.id), ["b", "a"]);
  assert.equal(r[0].postId, "p1");
  assert.equal(r[0].postMessage, "Nouveau post");
  assert.equal(r[0].rootId, null);
});

test("fetchRecentComments : sous-reponses lues, commentaire deja repondu par la Page ecarte", async () => {
  const fetchFn = async () => ({
    ok: true,
    json: async () =>
      feedWith([
        {
          id: "r1", message: "Quel prix ?", created_time: iso(300), from: { id: "9", name: "Awa" },
          comments: { data: [
            { id: "x1", message: "Merci", created_time: iso(250), from: { id: "111" } },
            { id: "x2", message: "Et la livraison ?", created_time: iso(100), from: { id: "9", name: "Awa" } },
          ] },
        },
        { id: "r2", message: "Bravo", created_time: iso(60), from: { id: "8", name: "Moussa" } },
      ]),
  });
  const r = await fetchRecentComments(fetchFn, { version: "v27.0", pageId: "111", pageToken: "T", since: NOW - 600 });
  const ids = r.map((c) => c.id);
  assert.ok(!ids.includes("r1"), "le commentaire deja repondu est ecarte");
  assert.ok(ids.includes("x2") && ids.includes("r2"));
  const sub = r.find((c) => c.id === "x2");
  assert.equal(sub.rootId, "r1");
  assert.equal(sub.parentMessage, "Quel prix ?");
});

test("fetchRecentComments : l'erreur Facebook ne contient pas le jeton", async () => {
  const fetchFn = async () => ({ ok: false, json: async () => ({ error: { code: 190 } }) });
  await assert.rejects(
    () => fetchRecentComments(fetchFn, { version: "v27.0", pageId: "111", pageToken: "SECRET", since: 0 }),
    (e) => e.message === "graph feed 190" && !e.message.includes("SECRET")
  );
});

test("pollPages : transmet chaque nouveau commentaire comme un evenement feed", async () => {
  const { env, deps, urls } = await setup({
    feed: feedWith([{ id: "c1", message: "C'est quel prix ?", created_time: iso(40), from: { id: "999", name: "X" } }]),
  });
  const got = [];
  const handle = async (e, d, pageId, change, now) => { got.push({ pageId, change, now }); return "replied"; };
  const r = await pollPages(env, deps, NOW, handle);
  assert.deepEqual(r, ["replied"]);
  assert.equal(got[0].pageId, "111");
  assert.equal(got[0].change.field, "feed");
  assert.equal(got[0].change.value.comment_id, "c1");
  assert.equal(got[0].change.value.parent_id, got[0].change.value.post_id);
  assert.equal(got[0].change.value.post_message, "Nouveau post");
  assert.ok(urls[0].includes("/v27.0/111/feed?"));
});

test("pollPages : une sous-reponse est transmise avec son commentaire racine", async () => {
  const { env, deps } = await setup({
    feed: feedWith([{ id: "r1", message: "Quel prix ?", created_time: iso(300), from: { id: "9" },
      comments: { data: [{ id: "x2", message: "Et la livraison ?", created_time: iso(50), from: { id: "9", name: "Awa" } }] } }]),
  });
  const got = [];
  await pollPages(env, deps, NOW, async (e, d, p, change) => { got.push(change.value); return "replied"; });
  const nested = got.find((v) => v.comment_id === "x2");
  assert.equal(nested.parent_id, "r1");
  assert.equal(nested.root_id, "r1");
  assert.equal(nested.parent_message, "Quel prix ?");
});

test("pollPages : commentaires deja traites et commentaires de la Page ecartes", async () => {
  const { env, deps } = await setup({
    processed: ["c1"],
    feed: feedWith([
      { id: "c1", message: "deja", created_time: iso(30), from: { id: "9" } },
      { id: "c2", message: "moi", created_time: iso(20), from: { id: "111" } },
      { id: "c3", message: "nouveau", created_time: iso(10), from: { id: "9" } },
    ]),
  });
  const ids = [];
  await pollPages(env, deps, NOW, async (e, d, p, change) => { ids.push(change.value.comment_id); return "replied"; });
  assert.deepEqual(ids, ["c3"]);
});

test("pollPages : plafond de reponses par passage", async () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ id: `c${i}`, message: "prix", created_time: iso(10 + i), from: { id: "9" } }));
  const { env, deps } = await setup({ feed: feedWith(many) });
  let n = 0;
  await pollPages(env, deps, NOW, async () => { n++; return "replied"; });
  assert.equal(n, 5);
});

test("pollPages : les commentaires sans reponse ne bloquent pas les suivants (plafond d'examens)", async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, message: "x", created_time: iso(10 + i), from: { id: "9" } }));
  const { env, deps } = await setup({ feed: feedWith(many) });
  let n = 0;
  await pollPages(env, deps, NOW, async () => { n++; return "no-rule"; });
  assert.equal(n, 15);
});

test("pollPages : une erreur Facebook sur une Page n'arrete pas le passage", async () => {
  const { env, db } = await setup();
  const deps = { fetchFn: async () => ({ ok: false, json: async () => ({ error: { code: 10 } }) }) };
  const r = await pollPages(env, deps, NOW, async () => "replied");
  assert.deepEqual(r, ["error"]);
  assert.ok(db.calls.length >= 1);
});

test("pollPages : seules les Pages avec le bot actif sont lues", async () => {
  const { env, deps, db } = await setup();
  await pollPages(env, deps, NOW, async () => "replied");
  assert.ok(db.calls[0].sql.includes("bot_enabled = 1"));
});
