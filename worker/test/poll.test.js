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

const feedWith = (comments) => ({ data: [{ id: "p1", comments: { data: comments } }] });

test("fetchRecentComments : filtre par date, ignore messages vides, tri du plus recent au plus ancien", async () => {
  const fetchFn = async () => ({
    ok: true,
    json: async () =>
      feedWith([
        { id: "old", message: "vieux", created_time: iso(5000), from: { id: "9" } },
        { id: "a", message: "A", created_time: iso(120), from: { id: "9" } },
        { id: "b", message: "B", created_time: iso(30), from: { id: "8" } },
        { id: "e", message: "", created_time: iso(10) },
      ]),
  });
  const r = await fetchRecentComments(fetchFn, { version: "v27.0", pageId: "111", pageToken: "T", since: NOW - 600 });
  assert.deepEqual(r.map((c) => c.id), ["b", "a"]);
  assert.equal(r[0].postId, "p1");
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
  assert.equal(got[0].change.value.item, "comment");
  assert.equal(got[0].change.value.verb, "add");
  assert.equal(got[0].change.value.comment_id, "c1");
  assert.equal(got[0].change.value.parent_id, got[0].change.value.post_id);
  assert.equal(got[0].change.value.message, "C'est quel prix ?");
  assert.ok(urls[0].includes("/v27.0/111/feed?"));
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

test("pollPages : plafond de commentaires par passage", async () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ id: `c${i}`, message: "prix", created_time: iso(10 + i), from: { id: "9" } }));
  const { env, deps } = await setup({ feed: feedWith(many) });
  let n = 0;
  await pollPages(env, deps, NOW, async () => { n++; return "replied"; });
  assert.equal(n, 10);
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
